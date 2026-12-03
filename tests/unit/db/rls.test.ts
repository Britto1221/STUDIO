/**
 * Applies the real migrations to an in-process Postgres (PGlite) with minimal stand-ins
 * for Supabase's auth/storage schemas and roles, then checks ownership isolation as the
 * `authenticated` role. This exercises the actual RLS policies, composite FKs and triggers.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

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
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(dir, f), "utf8"));
  }
  await db.exec(GRANTS);
  await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@example.test'), ('${B}', 'b@example.test');`);
}, 60_000);

describe("schema + RLS", () => {
  it("creates a profile for each new auth user", async () => {
    const r = await q("select id, display_name from public.profiles order by id");
    expect(r.rows.map((x) => x.display_name)).toEqual(["a", "b"]);
  });

  it("isolates projects between users", async () => {
    const pa = await as(A, () => q("insert into public.projects (name) values ('Library') returning id, user_id"));
    expect(pa.rows[0].user_id).toBe(A);
    const seenByB = await as(B, () => q("select id from public.projects"));
    expect(seenByB.rows).toHaveLength(0);
    const upd = await as(B, () => q("update public.projects set name = 'hijack' where id = $1 returning id", [pa.rows[0].id]));
    expect(upd.rows).toHaveLength(0);
    const del = await as(B, () => q("delete from public.projects where id = $1 returning id", [pa.rows[0].id]));
    expect(del.rows).toHaveLength(0);
  });

  it("rejects inserting rows owned by someone else", async () => {
    await expect(as(B, () => q(`insert into public.projects (user_id, name) values ('${A}', 'spoof')`))).rejects.toThrow();
  });

  it("prevents attaching a child row to another user's project", async () => {
    const pa = await as(A, () => q("insert into public.projects (name) values ('Museum') returning id"));
    const pid = pa.rows[0].id;
    await expect(as(B, () => q("insert into public.project_tasks (project_id, title) values ($1, 'x')", [pid]))).rejects.toThrow();
    await expect(as(B, () => q("insert into public.calculator_entries (calculator, inputs, result, summary, project_id) values ('ramp', '{}', '{}', 's', $1)", [pid]))).rejects.toThrow();
    await expect(as(B, () => q("insert into public.vision_sessions (project_id) values ($1)", [pid]))).rejects.toThrow();
    // Owner can.
    const t = await as(A, () => q("insert into public.project_tasks (project_id, title) values ($1, 'Site analysis') returning id", [pid]));
    expect(t.rows).toHaveLength(1);
  });

  it("never lets a confirmed specification be downgraded", async () => {
    const pa = await as(A, () => q("insert into public.projects (name) values ('Studio') returning id"));
    const pid = pa.rows[0].id;
    await as(A, () => q(`insert into public.project_specs (project_id, key, label, value, provenance) values ($1, 'floor.height', 'Floor height', '"3.2"', 'confirmed')`, [pid]));
    await expect(as(A, () => q(`update public.project_specs set provenance = 'inferred' where project_id = $1`, [pid]))).rejects.toThrow(/cannot be downgraded/);
  });

  it("keeps storage objects private to their owner folder", async () => {
    await as(A, () => q(`insert into storage.objects (bucket_id, name, metadata) values ('studio', '${A}/projects/p/file.png', '{"size": 10}')`));
    await expect(as(B, () => q(`insert into storage.objects (bucket_id, name) values ('studio', '${A}/projects/p/evil.png')`))).rejects.toThrow();
    const seen = await as(B, () => q("select name from storage.objects"));
    expect(seen.rows).toHaveLength(0);
    const own = await as(A, () => q("select name from storage.objects"));
    expect(own.rows).toHaveLength(1);
  });

  it("storage_bytes can only change through refresh_storage_usage()", async () => {
    await as(A, () => q("update public.profiles set storage_bytes = 999999, display_name = 'Zuhaira' where id = auth.uid()"));
    let p = await q(`select storage_bytes, display_name from public.profiles where id = '${A}'`);
    expect(p.rows[0]).toMatchObject({ storage_bytes: 0, display_name: "Zuhaira" });
    await as(A, () => q("select public.refresh_storage_usage()"));
    p = await q(`select storage_bytes from public.profiles where id = '${A}'`);
    expect(Number(p.rows[0].storage_bytes)).toBe(10);
  });

  it("AI ledger: own rows only, no deletes, identity fields immutable", async () => {
    const hash = "a".repeat(64);
    const r = await as(A, () => q(`insert into public.ai_requests (kind, request_hash, status) values ('analyze', '${hash}', 'pending') returning id, created_at`));
    const id = r.rows[0].id;
    await as(A, () => q(`update public.ai_requests set status = 'ok', created_at = '2000-01-01' where id = $1`, [id]));
    const after = await q("select status, created_at from public.ai_requests where id = $1", [id]);
    expect(after.rows[0].status).toBe("ok");
    expect(String(after.rows[0].created_at)).toBe(String(r.rows[0].created_at));
    const del = await as(A, () => q("delete from public.ai_requests where id = $1 returning id", [id]));
    expect(del.rows).toHaveLength(0);
    const seenByB = await as(B, () => q("select id from public.ai_requests"));
    expect(seenByB.rows).toHaveLength(0);
  });

  it("anonymous visitors see nothing", async () => {
    await expect(as(null, () => q("select id from public.projects"))).rejects.toThrow(/permission denied/);
  });

  it("deleting a session keeps the AI ledger consistent (session_id set null)", async () => {
    const s = await as(A, () => q("insert into public.vision_sessions (title) values ('Classroom') returning id"));
    const sid = s.rows[0].id;
    await as(A, () => q(`insert into public.ai_requests (kind, request_hash, status, session_id) values ('analyze', '${"b".repeat(64)}', 'ok', $1)`, [sid]));
    await as(A, () => q("delete from public.vision_sessions where id = $1", [sid]));
    const left = await q(`select session_id from public.ai_requests where request_hash = '${"b".repeat(64)}'`);
    expect(left.rows[0].session_id).toBeNull();
  });
});
