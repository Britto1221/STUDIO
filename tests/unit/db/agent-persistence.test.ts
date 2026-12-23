/**
 * Phase 4A database tests: applies the real migrations to in-process Postgres (PGlite)
 * and checks owner-scoped DesignRecord persistence, immutable version history, RLHF-only
 * write paths, and the authoritative $3.00 atomic budget ledger.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createDesignRecord, updateDesignRecord, type DesignRecord } from "@/lib/agent/design-record";
import { computeDesignRecordHmac } from "@/lib/agent/design-record-store";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const HMAC_KEY = "phase4-test-hmac-key-that-is-at-least-32-chars";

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

function hmacFor(record: DesignRecord) {
  return computeDesignRecordHmac(record, HMAC_KEY);
}

async function saveRecord(uid: string, record: DesignRecord, expected: number | null = null, hmac?: string) {
  const result = await as(uid, () => q(
    "select public.save_design_record($1::jsonb, $2, $3) as result",
    [JSON.stringify(record), hmac ?? hmacFor(record), expected],
  ));
  return result.rows[0].result as Record<string, unknown>;
}

async function reserve(uid: string, input: {
  recordId: string; reservationId: string; idempotencyKey?: string; stage?: string; provider?: string;
  model?: string; reservedUsd?: number; billable?: boolean;
}) {
  const result = await as(uid, () => q(
    `select public.reserve_agent_budget($1, $2, $3, $4, $5, $6, $7::numeric, 1000, 500, 0, 0, 0, $8) as result`,
    [
      input.recordId, input.reservationId, input.idempotencyKey ?? `idem-${input.reservationId}`, input.stage ?? "design",
      input.provider ?? "gemini", input.model ?? "gemini-4-hydrogen", input.reservedUsd ?? 1.0, input.billable ?? true,
    ],
  ));
  return result.rows[0].result as Record<string, unknown>;
}

async function settle(uid: string, reservationId: string, outcome: string, spentUsd: number, tokensIn: number | null = 100, tokensOut: number | null = 50) {
  const result = await as(uid, () => q(
    "select public.settle_agent_budget($1, $2, $3::numeric, $4, $5, 0, 0, 0, 25, 1, 1, 0, null) as result",
    [reservationId, outcome, spentUsd, tokensIn, tokensOut],
  ));
  return result.rows[0].result as Record<string, unknown>;
}

async function authorize(uid: string, recordId: string, maxUsd = 3.0) {
  const result = await as(uid, () => q(
    "select public.authorize_agent_budget_session($1, $2::numeric) as result", [recordId, maxUsd],
  ));
  return result.rows[0].result as Record<string, unknown>;
}

function recordFor(uid: string, recordId: string, projectId: string | null, conversationId = "vision-session-1", brief = "Two-bedroom courtyard house on a known 12 m × 9 m plot.") {
  return createDesignRecord({ userId: uid, projectId, conversationId, brief, recordId, maxBudgetUsd: 3.0, maxCritiqueCycles: 2 });
}

let projectA = "";
let projectB = "";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUBS);
  const dir = join(process.cwd(), "supabase", "migrations");
  for (const file of readdirSync(dir).filter((n) => n.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(dir, file), "utf8"));
  }
  await db.exec(GRANTS);
  await q("insert into auth.users (id, email) values ($1, 'a@example.test'), ($2, 'b@example.test')", [A, B]);
  projectA = String((await as(A, () => q("insert into public.projects (name) values ('Agent project A') returning id"))).rows[0].id);
  projectB = String((await as(B, () => q("insert into public.projects (name) values ('Agent project B') returning id"))).rows[0].id);
}, 60_000);

describe("DesignRecord persistence, ownership and integrity (Phase 4A)", () => {
  it("stores versioned records for the owner and keeps previous versions immutable", async () => {
    const v1 = recordFor(A, "vision-record-1", projectA);
    const r1 = await saveRecord(A, v1);
    expect(r1).toMatchObject({ ok: true, recordId: "vision-record-1", version: 1, stage: "understand", status: "active" });

    const v2 = updateDesignRecord(v1, (draft) => {
      draft.stage = "design";
      draft.sceneRevision = 1;
      draft.decisions.push({
        id: "dec-1", stage: "design", actor: "ai", title: "Courtyard organisation",
        explanation: "Bedrooms face the courtyard for privacy.", source: "coordinator:stage_design", status: "accepted",
        affectedElementIds: [], sceneRevision: 1, recordedAt: new Date().toISOString(),
        evidence: [{ kind: "rationale", refId: "brief", summary: "Brief asks for privacy." }],
      });
      return draft;
    });
    // Wrong optimistic version is rejected without overwriting.
    const conflict = await saveRecord(A, v2, 99);
    expect(conflict).toMatchObject({ ok: false, code: "version_conflict", version: 1 });
    // Correct optimistic version appends version 2.
    const r2 = await saveRecord(A, v2, 1);
    expect(r2).toMatchObject({ ok: true, version: 2, stage: "design" });
    // Scene revision cannot move backwards relative to the stored record.
    const stale = updateDesignRecord(v2, (draft) => { draft.sceneRevision = 0; return draft; });
    expect(await saveRecord(A, stale, 2)).toMatchObject({ ok: false, code: "stale_revision" });

    const versions = await as(A, () => q(
      "select version, stage, record->>'stage' as record_stage, record->>'integrityDigest' as digest from public.design_record_versions where record_id = 'vision-record-1' order by version",
    ));
    expect(versions.rows.map((row) => row.version)).toEqual([1, 2]);
    expect(versions.rows[0].record_stage).toBe("understand");
    expect(versions.rows[1].record_stage).toBe("design");
    expect(versions.rows[0].digest).not.toBe(versions.rows[1].digest);
  });

  it("prevents cross-user access, cross-user writes and project/session reassignment", async () => {
    const record = recordFor(A, "vision-record-2", projectA, "vision-session-2");
    expect(await saveRecord(A, record)).toMatchObject({ ok: true, version: 1 });

    // RLS: user B cannot see A's record, versions, or budget rows.
    expect((await as(B, () => q("select record_id from public.design_records where record_id = 'vision-record-2'"))).rows).toHaveLength(0);
    expect((await as(B, () => q("select version from public.design_record_versions where record_id = 'vision-record-2'"))).rows).toHaveLength(0);
    expect((await as(A, () => q("select record_id from public.design_records where record_id = 'vision-record-2'"))).rows).toHaveLength(1);

    // User B cannot save over A's record id, even with a record claiming to belong to B.
    const bAttempt = recordFor(B, "vision-record-2", projectB, "vision-session-2");
    expect(await saveRecord(B, bAttempt)).toMatchObject({ ok: false, code: "forbidden" });

    // User B cannot attach a record to A's project.
    const crossProject = recordFor(B, "vision-record-b-cross", projectA, "vision-session-b");
    expect(await saveRecord(B, crossProject)).toMatchObject({ ok: false, code: "forbidden" });

    // A's record cannot change project or conversation after creation.
    const movedProject = recordFor(A, "vision-record-2", projectB, "vision-session-2");
    expect(await saveRecord(A, movedProject, 1)).toMatchObject({ ok: false, code: "forbidden" });
    const movedSession = recordFor(A, "vision-record-2", projectA, "vision-session-other");
    expect(await saveRecord(A, movedSession, 1)).toMatchObject({ ok: false, code: "conversation_mismatch" });

    // Direct writes are blocked: the migrations revoke DML privileges and RLS allows SELECT only.
    // (The test harness re-grants table privileges after migrations, so insert is stopped by RLS
    // and update/delete affect zero rows rather than bypassing the save RPC.)
    await expect(as(A, () => q(
      "insert into public.design_records (record_id, user_id, conversation_id, stage, status, record, integrity_digest, integrity_hmac) values ('direct-1', $1, 'c', 'understand', 'active', '{}'::jsonb, $2, $2)",
      [A, "a".repeat(64)],
    ))).rejects.toThrow(/row-level security/);
    expect((await as(A, () => q("update public.design_records set status = 'complete' where record_id = 'vision-record-2' returning record_id"))).rows).toHaveLength(0);
    expect((await as(A, () => q("delete from public.design_records where record_id = 'vision-record-2' returning record_id"))).rows).toHaveLength(0);
    await expect(as(A, () => q(
      "insert into public.design_record_versions (record_id, user_id, version, stage, status, record, integrity_digest, integrity_hmac) values ('vision-record-2', $1, 9, 'paused', 'paused', '{}'::jsonb, $2, $2)",
      [A, "a".repeat(64)],
    ))).rejects.toThrow(/row-level security/);
  });

  it("validates payload owner and digest fields server-side before accepting a record", async () => {
    const record = recordFor(A, "vision-record-3", null, "vision-session-3");
    const wrongUser = { ...record, userId: B };
    expect(await saveRecord(A, wrongUser)).toMatchObject({ ok: false, code: "bad_request" });
    const badDigest = { ...record, integrityDigest: "not-a-digest" };
    expect(await saveRecord(A, badDigest)).toMatchObject({ ok: false, code: "bad_request" });
    const badId = { ...record, recordId: "bad id with spaces" };
    expect(await saveRecord(A, badId)).toMatchObject({ ok: false, code: "bad_request" });
    const badHmac = await saveRecord(A, record, null, "plain-text-not-hex");
    expect(badHmac).toMatchObject({ ok: false, code: "bad_request" });
    const saved = await saveRecord(A, record);
    expect(saved).toMatchObject({ ok: true, version: 1 });
    const stored = await as(A, () => q("select integrity_digest, integrity_hmac, record->>'brief' as brief from public.design_records where record_id = 'vision-record-3'"));
    expect(stored.rows[0].integrity_digest).toBe(record.integrityDigest);
    expect(stored.rows[0].integrity_hmac).toBe(hmacFor(record));
    expect(stored.rows[0].brief).toContain("courtyard house");
  });
});

describe("Atomic $3.00 agent budget ledger (Phase 4A)", () => {
  it("requires explicit per-session authorisation and enforces the three-session ($9.00) limit per user", async () => {
    for (let i = 1; i <= 4; i += 1) {
      expect(await saveRecord(A, recordFor(A, `vision-budget-${i}`, projectA, `budget-session-${i}`))).toMatchObject({ ok: true });
    }
    expect(await saveRecord(B, recordFor(B, "vision-budget-b1", projectB, "budget-session-b1"))).toMatchObject({ ok: true });

    // Unauthorised session: a paid reservation is refused before any provider call.
    const unauthorised = await reserve(A, { recordId: "vision-budget-1", reservationId: "res-unauth-01", reservedUsd: 0.5 });
    expect(unauthorised).toMatchObject({ ok: false, code: "live_not_authorized" });

    expect(await authorize(A, "vision-budget-1")).toMatchObject({ ok: true, duplicate: false, liveAuthorizedSessions: 1 });
    expect(await authorize(A, "vision-budget-1")).toMatchObject({ ok: true, duplicate: true, liveAuthorizedSessions: 1 });
    expect(await authorize(A, "vision-budget-2")).toMatchObject({ ok: true, liveAuthorizedSessions: 2 });
    expect(await authorize(A, "vision-budget-3")).toMatchObject({ ok: true, liveAuthorizedSessions: 3 });
    expect(await authorize(A, "vision-budget-4")).toMatchObject({ ok: false, code: "session_limit" });
    expect(await authorize(A, "vision-budget-4", 3.01)).toMatchObject({ ok: false, code: "invalid_budget" });
    // Authorisation is per user: B still has their own single session.
    expect(await authorize(B, "vision-budget-b1")).toMatchObject({ ok: true, liveAuthorizedSessions: 1 });
    expect(await authorize(B, "vision-budget-1")).toMatchObject({ ok: false, code: "not_found" });
    expect((await as(B, () => q("select record_id from public.agent_budget_sessions where record_id = 'vision-budget-1'"))).rows).toHaveLength(0);
  });

  it("atomically holds budget, is idempotent, and hard-rejects reservations that would exceed $3.00", async () => {
    expect(await authorize(A, "vision-budget-1")).toMatchObject({ ok: true, duplicate: true });
    const first = await reserve(A, { recordId: "vision-budget-1", reservationId: "res-hold-0001", idempotencyKey: "key-0001", reservedUsd: 1.5 });
    expect(first).toMatchObject({ ok: true, duplicate: false, status: "reserved", reservedUsd: 1.5, heldUsd: 1.5, remainingUsd: 1.5, maxBudgetUsd: 3 });

    // Replaying the same reservation or idempotency key never holds budget twice.
    const replay = await reserve(A, { recordId: "vision-budget-1", reservationId: "res-hold-0001", idempotencyKey: "key-0001", reservedUsd: 1.5 });
    expect(replay).toMatchObject({ ok: true, duplicate: true, heldUsd: 1.5, remainingUsd: 1.5 });
    const replayKey = await reserve(A, { recordId: "vision-budget-1", reservationId: "res-hold-0002", idempotencyKey: "key-0001", reservedUsd: 1.5 });
    expect(replayKey).toMatchObject({ ok: true, duplicate: true, reservationId: "res-hold-0001" });
    const conflict = await reserve(A, { recordId: "vision-budget-1", reservationId: "res-hold-0003", idempotencyKey: "key-0001", reservedUsd: 1.4 });
    expect(conflict).toMatchObject({ ok: false, code: "idempotency_conflict" });

    // A second hold that would exceed the cap is rejected, even from another tab/request.
    expect(await reserve(A, { recordId: "vision-budget-1", reservationId: "res-hold-0004", reservedUsd: 1.6 }))
      .toMatchObject({ ok: false, code: "budget_exhausted", remainingUsd: 1.5, requiredUsd: 1.6 });
    expect(await reserve(A, { recordId: "vision-budget-1", reservationId: "res-hold-0005", reservedUsd: 1.5 }))
      .toMatchObject({ ok: true, heldUsd: 3, remainingUsd: 0 });
    expect(await reserve(A, { recordId: "vision-budget-1", reservationId: "res-hold-0006", reservedUsd: 0.01 }))
      .toMatchObject({ ok: false, code: "budget_exhausted", remainingUsd: 0 });

    // Budget is scoped per session: another authorised session still has its own $3.00.
    expect(await reserve(A, { recordId: "vision-budget-2", reservationId: "res-hold-0007", reservedUsd: 3.0 }))
      .toMatchObject({ ok: true, remainingUsd: 0 });
  });

  it("settles actual usage, blocks overspend, keeps failed-call accounting and releases unused holds", async () => {
    // Settle the first hold with actual usage below the reservation.
    const done = await settle(A, "res-hold-0001", "completed", 1.2, 1200, 300);
    expect(done).toMatchObject({ ok: true, duplicate: false, status: "settled", spentUsd: 1.2, heldUsd: 1.5, remainingUsd: 0.3 });
    // Idempotent replay; different amount/outcome is rejected.
    expect(await settle(A, "res-hold-0001", "completed", 1.2, 1200, 300)).toMatchObject({ ok: true, duplicate: true });
    expect(await settle(A, "res-hold-0001", "completed", 1.25)).toMatchObject({ ok: false, code: "already_settled" });
    // Consumption can never exceed the reservation.
    expect(await settle(A, "res-hold-0005", "completed", 1.6)).toMatchObject({ ok: false, code: "invalid_budget" });
    // Failed calls retain their worst-case reservation charge unless usage was settled.
    expect(await settle(A, "res-hold-0005", "failed", 1.5, null, null)).toMatchObject({ ok: true, spentUsd: 2.7, heldUsd: 0, remainingUsd: 0.3 });
    expect(await reserve(A, { recordId: "vision-budget-1", reservationId: "res-hold-0008", reservedUsd: 0.31 }))
      .toMatchObject({ ok: false, code: "budget_exhausted", remainingUsd: 0.3 });
    expect(await reserve(A, { recordId: "vision-budget-1", reservationId: "res-hold-0009", reservedUsd: 0.3 }))
      .toMatchObject({ ok: true, remainingUsd: 0 });
    // Release only allows zero spend.
    expect(await settle(A, "res-hold-0009", "released", 0.1)).toMatchObject({ ok: false, code: "invalid_budget" });
    expect(await settle(A, "res-hold-0009", "released", 0)).toMatchObject({ ok: true, spentUsd: 2.7, heldUsd: 0, remainingUsd: 0.3 });

    // Release an unused hold on session 2.
    expect(await settle(A, "res-hold-0007", "released", 0)).toMatchObject({ ok: true, spentUsd: 0, heldUsd: 0, remainingUsd: 3 });

    // Mock calls may never hold or spend paid budget.
    expect(await reserve(A, { recordId: "vision-budget-1", reservationId: "res-mock-0001", provider: "mock", model: "mock-coordinator-v1", reservedUsd: 0, billable: true }))
      .toMatchObject({ ok: false, code: "invalid_budget" });
    expect(await reserve(A, { recordId: "vision-budget-1", reservationId: "res-mock-0002", provider: "mock", model: "mock-coordinator-v1", reservedUsd: 0, billable: false }))
      .toMatchObject({ ok: true, reservedUsd: 0 });
    expect(await settle(A, "res-mock-0002", "completed", 0)).toMatchObject({ ok: true, spentUsd: 2.7, heldUsd: 0 });
  });

  it("enforces ownership on settlements and hides ledger rows from other users via RLS", async () => {
    expect(await reserve(A, { recordId: "vision-budget-3", reservationId: "res-owner-0001", reservedUsd: 0.4 })).toMatchObject({ ok: true });
    expect(await settle(B, "res-owner-0001", "completed", 0.1)).toMatchObject({ ok: false, code: "not_found" });
    expect(await authorize(B, "vision-budget-3")).toMatchObject({ ok: false, code: "not_found" });
    expect(await reserve(B, { recordId: "vision-budget-3", reservationId: "res-owner-b002", reservedUsd: 0.1 })).toMatchObject({ ok: false, code: "not_found" });

    const bRows = await as(B, () => q("select reservation_id from public.agent_budget_ledger where reservation_id = 'res-owner-0001'"));
    expect(bRows.rows).toHaveLength(0);
    const aRows = await as(A, () => q("select reservation_id from public.agent_budget_ledger where reservation_id = 'res-owner-0001'"));
    expect(aRows.rows).toHaveLength(1);

    await expect(as(A, () => q(
      "insert into public.agent_budget_ledger (reservation_id, user_id, record_id, stage, provider, model, status, billable, reserved_usd) values ('direct-res-1', $1, 'vision-budget-1', 'design', 'gemini', 'gemini-4-hydrogen', 'reserved', true, 1)",
      [A],
    ))).rejects.toThrow(/row-level security/);
    expect((await as(A, () => q("update public.agent_budget_ledger set spent_usd = 0 where reservation_id = 'res-owner-0001' returning reservation_id"))).rows).toHaveLength(0);
    await expect(as(A, () => q("insert into public.agent_budget_sessions (record_id, user_id, max_budget_usd) values ('vision-budget-1', $1, 3)", [A])))
      .rejects.toThrow(/row-level security/);
  });
});
