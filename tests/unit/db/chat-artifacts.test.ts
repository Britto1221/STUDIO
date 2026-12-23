import { readFileSync, readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const C = "00000000-0000-4000-8000-00000000000c";

const SUPABASE_STUBS = `
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, metadata jsonb, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
`;

const GRANTS = `
grant usage on schema public, auth, storage to authenticated, anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select, insert, update, delete on storage.objects to authenticated;
grant execute on all functions in schema auth to authenticated;
`;

let db: PGlite;

async function as<T>(uid: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
  await db.exec(uid ? "set role authenticated" : "set role anon");
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}

const q = (sql: string, params: unknown[] = []) => db.query<Record<string, unknown>>(sql, params);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUBS);
  const dir = join(process.cwd(), "supabase", "migrations");
  for (const file of readdirSync(dir).filter((n) => n.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(dir, file), "utf8"));
  }
  await db.exec(GRANTS);
  await db.query("insert into auth.users (id, email) values ($1, 'a@test'), ($2, 'b@test'), ($3, 'c@test')", [A, B, C]);
}, 60_000);

describe("conversations, chat_messages, and artifacts RLS & FKs", () => {
  it("commits the model revision, saved card, and conversation pointer together", async () => {
    const project = (await as(A, () => q("insert into public.projects (name) values ('Chat architecture') returning id"))).rows[0].id;
    const conversation = (await as(A, () => q("insert into public.conversations (project_id) values ($1) returning id", [project]))).rows[0].id;
    const firstId = randomUUID();
    const secondId = randomUUID();
    const save = (uid: string, id: string, parentId?: string) => as(uid, () => q(
      "select public.save_chat_artifact_reply($1, $2::jsonb, $3::jsonb) as reply",
      [conversation, JSON.stringify({ content: "Created", blocks: [{ type: "artifact_3d", artifactId: id }], tool_calls: [] }),
        JSON.stringify({ id, kind: "3d_model", title: "Library", summary: "Model", parent_id: parentId, payload: { geometry: {} } })],
    ));

    expect((await save(B, firstId)).rows[0].reply).toBeNull();
    expect((await save(A, firstId)).rows[0].reply).toMatchObject({ role: "assistant" });
    expect((await save(A, secondId, firstId)).rows[0].reply).toMatchObject({
      blocks: [{ type: "artifact_3d", artifactId: secondId }],
    });
    expect((await as(A, () => q(`select a.version, a.parent_id, a.project_id,
      m.blocks -> 0 ->> 'artifactId' as card_id, c.model_id
      from public.artifacts a join public.chat_messages m on m.id = a.message_id
      join public.conversations c on c.id = a.conversation_id where a.id = $1`, [secondId]))).rows[0])
      .toMatchObject({ version: 2, parent_id: firstId, project_id: project, card_id: secondId, model_id: secondId });
  });

  it("rolls back the assistant reply if the artifact violates a constraint", async () => {
    const conversation = (await as(A, () => q("insert into public.conversations default values returning id"))).rows[0].id;
    await expect(as(A, () => q("select public.save_chat_artifact_reply($1, $2::jsonb, $3::jsonb)", [
      conversation, JSON.stringify({ content: "Created", blocks: [], tool_calls: [] }),
      JSON.stringify({ id: randomUUID(), kind: "3d_model", title: "", summary: "", payload: {} }),
    ]))).rejects.toThrow(/artifacts_title_check/);
    expect((await as(A, () => q("select id from public.chat_messages where conversation_id = $1", [conversation]))).rows).toHaveLength(0);
    expect((await as(A, () => q("select model_id from public.conversations where id = $1", [conversation]))).rows[0].model_id).toBeNull();
  });

  it("reserves chat provider calls only for a consenting conversation owner and keeps metering above the former quota", async () => {
    const conversation = (await as(C, () => q("insert into public.conversations (title) values ('Quota') returning id"))).rows[0].id;
    const token = "00000000-0000-4000-8000-000000000001";
    const reserve = async (uid: string, hash: string) =>
      (await as(uid, () => q(`select public.reserve_chat_request($1, $2, 'test-model',
        encode(sha256(convert_to($3, 'UTF8')), 'hex')) as claim`, [conversation, hash, token]))).rows[0].claim;
    expect(await reserve(C, "a".repeat(64))).toEqual({ action: "ai_disabled" });
    await q("update public.profiles set ai_enabled = true where id in ($1, $2)", [B, C]);
    expect(await reserve(C, "a".repeat(64))).toEqual({ action: "consent_required" });
    await q("update public.profiles set ai_consent_at = now() where id in ($1, $2)", [B, C]);
    expect(await reserve(B, "a".repeat(64))).toEqual({ action: "bad_request" });
    const claim = await reserve(C, "a".repeat(64));
    expect(claim).toMatchObject({ action: "call" });
    for (let i = 0; i < 41; i++) {
      expect(await reserve(C, (i + 1).toString(16).padStart(64, "0"))).toMatchObject({ action: "call" });
    }
    expect((await as(C, () => q("select count(*)::int as count from public.ai_requests where conversation_id = $1", [conversation]))).rows[0].count).toBe(42);
    const id = (claim as { requestId: string }).requestId;
    expect((await as(B, () => q("select public.finish_vision_request($1, $2, '{}'::jsonb, null, 2, 1, 7) as done", [id, token]))).rows[0].done).toBe(false);
    expect((await as(C, () => q("select public.finish_vision_request($1, $2, '{}'::jsonb, null, 2, 1, -1) as done", [id, token]))).rows[0].done).toBe(false);
    expect((await as(C, () => q("select public.finish_vision_request($1, $2, '{}'::jsonb, null, 2, 1, 7) as done", [id, token]))).rows[0].done).toBe(true);
    expect((await as(C, () => q("select tokens_in, tokens_out, thinking_tokens from public.ai_requests where id = $1", [id]))).rows[0]).toMatchObject({ tokens_in: 2, tokens_out: 1, thinking_tokens: 7 });
    expect(await reserve(C, "c".repeat(64))).toMatchObject({ action: "call" });
    const vision = (await as(C, () => q("insert into public.vision_sessions (title) values ('Quota check') returning id"))).rows[0].id;
    const visionClaim = await as(C, () => q(`select public.reserve_vision_request($1, 'analyze', $2, 'test-model', 60,
      encode(sha256(convert_to($3, 'UTF8')), 'hex')) as claim`, [vision, "d".repeat(64), token]));
    expect(visionClaim.rows[0].claim).toMatchObject({ action: "call" });
    await as(C, () => q("delete from public.conversations where id = $1", [conversation]));
    expect((await q("select conversation_id from public.ai_requests where id = $1", [id])).rows[0].conversation_id).toBeNull();
  });

  it("isolates conversations, messages, and artifacts to their owner", async () => {
    const convA = (await as(A, () =>
      q("insert into public.conversations (title) values ('Pavilion sketch') returning id"),
    )).rows[0].id as string;
    const convB = (await as(B, () =>
      q("insert into public.conversations (title) values ('Private house') returning id"),
    )).rows[0].id as string;

    const msgA = (await as(A, () =>
      q("insert into public.chat_messages (conversation_id, role, content) values ($1, 'user', 'Build a courtyard pavilion') returning id", [convA]),
    )).rows[0].id as string;

    const artA = (await as(A, () =>
      q(
        "insert into public.artifacts (conversation_id, message_id, kind, title, summary, payload) values ($1, $2, '3d_model', 'Courtyard Pavilion', 'Single-storey pavilion', '{\"forms\":[]}') returning id",
        [convA, msgA],
      ),
    )).rows[0].id as string;

    expect((await as(B, () => q("select id from public.conversations where id = $1", [convA]))).rows).toHaveLength(0);
    expect((await as(B, () => q("select id from public.chat_messages where conversation_id = $1", [convA]))).rows).toHaveLength(0);
    expect((await as(B, () => q("select id from public.artifacts where id = $1", [artA]))).rows).toHaveLength(0);
    expect((await as(A, () => q("select id from public.conversations where id = $1", [convB]))).rows).toHaveLength(0);
  });

  it("blocks cross-user parent links, project links, and message links via composite FKs", async () => {
    const projectA = (await as(A, () =>
      q("insert into public.projects (name) values ('Library') returning id"),
    )).rows[0].id as string;
    const convA = (await as(A, () =>
      q("insert into public.conversations (title, project_id) values ('Library chat', $1) returning id", [projectA]),
    )).rows[0].id as string;
    const msgA = (await as(A, () =>
      q("insert into public.chat_messages (conversation_id, role, content) values ($1, 'assistant', 'Done') returning id", [convA]),
    )).rows[0].id as string;
    const artA = (await as(A, () =>
      q("insert into public.artifacts (conversation_id, kind, title, payload) values ($1, 'palette', 'Stone Palette', '{}') returning id", [convA]),
    )).rows[0].id as string;

    await expect(as(B, () => q("insert into public.conversations (title, project_id) values ('Hijack', $1)", [projectA]))).rejects.toThrow();
    await expect(as(B, () => q("insert into public.chat_messages (conversation_id, role, content) values ($1, 'user', 'Hijack')", [convA]))).rejects.toThrow();
    await expect(as(B, () => q("insert into public.artifacts (conversation_id, kind, title, payload) values ($1, 'palette', 'Hijack', '{}')", [convA]))).rejects.toThrow();
    await expect(as(B, () => q("insert into public.artifacts (message_id, kind, title, payload) values ($1, 'palette', 'Hijack', '{}')", [msgA]))).rejects.toThrow();
    await expect(as(B, () => q("insert into public.artifacts (parent_id, kind, title, payload) values ($1, 'palette', 'Hijack', '{}')", [artA]))).rejects.toThrow();
  });

  it("supports version chains, cascades messages on conversation delete, and logs chat requests", async () => {
    const conv = (await as(A, () =>
      q("insert into public.conversations (title) values ('Museum wing') returning id"),
    )).rows[0].id as string;
    await as(A, () =>
      q("insert into public.chat_messages (conversation_id, role, content) values ($1, 'user', 'Create model')", [conv]),
    );
    const v1 = (await as(A, () =>
      q("insert into public.artifacts (conversation_id, kind, title, version, payload) values ($1, '3d_model', 'Museum v1', 1, '{}') returning id", [conv]),
    )).rows[0].id as string;
    const v2 = (await as(A, () =>
      q("insert into public.artifacts (conversation_id, kind, title, version, parent_id, payload) values ($1, '3d_model', 'Museum v2', 2, $2, '{}') returning version", [conv, v1]),
    )).rows[0];
    expect(v2.version).toBe(2);

    await as(A, () => q("delete from public.conversations where id = $1", [conv]));
    expect((await as(A, () => q("select id from public.chat_messages where conversation_id = $1", [conv]))).rows).toHaveLength(0);
    // Artifact outlives deleted conversation (conversation_id becomes null).
    const orphan = (await as(A, () => q("select conversation_id from public.artifacts where id = $1", [v1]))).rows[0];
    expect(orphan.conversation_id).toBeNull();

    // Direct user inserts into ai_requests remain blocked by RLS; superuser/RPC check allows 'chat' kind.
    await expect(
      as(A, () => q("insert into public.ai_requests (kind, request_hash, status) values ('chat', $1, 'pending')", ["b".repeat(64)])),
    ).rejects.toThrow();
    await expect(
      q("insert into public.ai_requests (user_id, kind, request_hash, status) values ($1, 'chat', $2, 'pending') returning id", [A, "b".repeat(64)]),
    ).resolves.toBeDefined();
  });

  it("suppresses concurrent duplicate pending chat requests, meters spend above former ceilings, and deletes chat/artifact data on delete_my_data", async () => {
    const conv = (await as(A, () => q("insert into public.conversations (title) values ('Dedup & Spend') returning id"))).rows[0].id as string;
    const msg = (await as(A, () => q("insert into public.chat_messages (conversation_id, role, content) values ($1, 'user', 'Design a pavilion') returning id", [conv]))).rows[0].id as string;
    await as(A, () => q("insert into public.artifacts (conversation_id, message_id, kind, title, payload) values ($1, $2, '3d_model', 'Pavilion', '{}')", [conv, msg]));
    await q("update public.profiles set ai_enabled = true, ai_consent_at = now() where id = $1", [A]);

    const tok = "00000000-0000-4000-8000-000000000099";
    const first = (await as(A, () => q(
      `select public.reserve_chat_request($1, $2, 'gemini-2.5-flash', encode(sha256(convert_to($3, 'UTF8')), 'hex'), 45) as claim`,
      [conv, "e".repeat(64), tok],
    ))).rows[0].claim as { action: string; requestId: string };
    expect(first.action).toBe("call");

    // Duplicate concurrent in-flight request with same hash is rate_limited.
    const dup = (await as(A, () => q(
      `select public.reserve_chat_request($1, $2, 'gemini-2.5-flash', encode(sha256(convert_to($3, 'UTF8')), 'hex'), 45) as claim`,
      [conv, "e".repeat(64), tok],
    ))).rows[0].claim as { action: string; retryAfter?: number };
    expect(dup.action).toBe("rate_limited");
    expect(dup.retryAfter).toBeGreaterThan(0);

    // Completing request records cost_usd and subsequent request continues metering above the former 0.20 session ceiling.
    const done = (await as(A, () => q(
      `select public.finish_vision_request($1, $2, '{}'::jsonb, null, 1000, 500, 200, 0.25) as ok`,
      [first.requestId, tok],
    ))).rows[0].ok;
    expect(done).toBe(true);
    const afterRecordedSpend = (await as(A, () => q(
      `select public.reserve_chat_request($1, $2, 'gemini-2.5-flash', encode(sha256(convert_to($3, 'UTF8')), 'hex'), 45) as claim`,
      [conv, "f".repeat(64), tok],
    ))).rows[0].claim as { action: string };
    expect(afterRecordedSpend.action).toBe("call");

    // delete_my_data removes user conversations, chat_messages, artifacts, and ai_requests.
    await as(A, () => q("select public.delete_my_data()"));
    expect((await as(A, () => q("select id from public.conversations"))).rows).toHaveLength(0);
    expect((await as(A, () => q("select id from public.chat_messages"))).rows).toHaveLength(0);
    expect((await as(A, () => q("select id from public.artifacts"))).rows).toHaveLength(0);
    expect((await q("select id from public.ai_requests where user_id = $1", [A])).rows).toHaveLength(0);
  });

  it("recovers idempotently across lost-response RPC retries without duplicate reservations, charges, or artifact rows", async () => {
    const conv = (await as(A, () => q("insert into public.conversations (title) values ('Idempotency') returning id"))).rows[0].id as string;
    const vision = (await as(A, () => q("insert into public.vision_sessions (title) values ('Vision Idempotency') returning id"))).rows[0].id as string;
    await q("update public.profiles set ai_enabled = true, ai_consent_at = now() where id = $1", [A]);

    const token = "00000000-0000-4000-8000-000000000111";
    const attemptA = randomUUID();
    const attemptB = randomUUID();
    const hash = "7".repeat(64);
    const reserveChat = (att: string) => as(A, () => q(
      `select public.reserve_chat_request($1, $2, 'gemini-2.5-flash', encode(sha256(convert_to($3, 'UTF8')), 'hex'), 45, $4) as claim`,
      [conv, hash, token, att],
    ));

    // Initial reservation + lost-response retry with identical attemptId return the same requestId without rate limiting.
    const first = (await reserveChat(attemptA)).rows[0].claim as { action: string; requestId: string };
    const retried = (await reserveChat(attemptA)).rows[0].claim as { action: string; requestId: string };
    expect(first.action).toBe("call");
    expect(retried).toEqual(first);
    expect((await q("select count(*)::int as c from public.ai_requests where conversation_id = $1", [conv])).rows[0].c).toBe(1);

    // Distinct concurrent attempt with the same request hash is still suppressed as rate_limited.
    const concurrent = (await reserveChat(attemptB)).rows[0].claim as { action: string };
    expect(concurrent.action).toBe("rate_limited");

    // Vision reserve idempotency with attemptId.
    const vHash = "8".repeat(64);
    const vAttempt = randomUUID();
    const reserveVis = () => as(A, () => q(
      `select public.reserve_vision_request($1, 'analyze', $2, 'test-model', 60, encode(sha256(convert_to($3, 'UTF8')), 'hex'), $4) as claim`,
      [vision, vHash, token, vAttempt],
    ));
    const vFirst = (await reserveVis()).rows[0].claim as { action: string; requestId: string };
    const vRetried = (await reserveVis()).rows[0].claim as { action: string; requestId: string };
    expect(vFirst.action).toBe("call");
    expect(vRetried.requestId).toBe(vFirst.requestId);
    expect((await q("select count(*)::int as c from public.ai_requests where session_id = $1", [vision])).rows[0].c).toBe(1);

    // finish_vision_request idempotent retry recovers true without overwriting tokens; non-idempotent replay or mismatch returns false.
    const f1 = (await as(A, () => q("select public.finish_vision_request($1, $2, '{}'::jsonb, null, 12, 6, 3, 0.05) as ok", [first.requestId, token]))).rows[0].ok;
    const fNonIdempotent = (await as(A, () => q("select public.finish_vision_request($1, $2, '{}'::jsonb, null, 12, 6, 3, 0.05, false) as ok", [first.requestId, token]))).rows[0].ok;
    const f2 = (await as(A, () => q("select public.finish_vision_request($1, $2, '{}'::jsonb, null, 99, 99, 99, 9.99, true) as ok", [first.requestId, token]))).rows[0].ok;
    const wrongTok = (await as(A, () => q("select public.finish_vision_request($1, $2, '{}'::jsonb, null, 12, 6, 3, 0.05, true) as ok", [first.requestId, randomUUID()]))).rows[0].ok;
    const wrongOutcome = (await as(A, () => q("select public.finish_vision_request($1, $2, null, 'provider_error', 0, 0, null, null, true) as ok", [first.requestId, token]))).rows[0].ok;
    expect(f1).toBe(true);
    expect(fNonIdempotent).toBe(false);
    expect(f2).toBe(true);
    expect(wrongTok).toBe(false);
    expect(wrongOutcome).toBe(false);
    expect((await q("select tokens_in, cost_usd::float as cost from public.ai_requests where id = $1", [first.requestId])).rows[0]).toMatchObject({ tokens_in: 12, cost: 0.05 });

    // save_chat_artifact_reply retry recovers the original reply without creating duplicate rows or failing PK.
    const artId = randomUUID();
    const saveOnce = () => as(A, () => q(
      "select public.save_chat_artifact_reply($1, $2::jsonb, $3::jsonb) as reply",
      [conv, JSON.stringify({ content: "Saved model", blocks: [{ type: "artifact_3d", artifactId: artId }], tool_calls: [] }),
        JSON.stringify({ id: artId, kind: "3d_model", title: "Retry test", summary: "Model", payload: { geometry: {} } })],
    ));
    const r1 = (await saveOnce()).rows[0].reply as { id: string };
    const r2 = (await saveOnce()).rows[0].reply as { id: string };
    expect(r1.id).toBeTruthy();
    expect(r2.id).toBe(r1.id);
    expect((await as(A, () => q("select count(*)::int as c from public.artifacts where id = $1", [artId]))).rows[0].c).toBe(1);
  });
});
