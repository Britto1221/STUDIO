import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createDesignRecord, updateDesignRecord, type DesignRecord } from "@/lib/agent/design-record";
import {
  computeDesignRecordHmac,
  designRecordHmacKey,
  loadDesignRecord,
  loadDesignRecordVersion,
  saveDesignRecord,
  verifyDesignRecordHmac,
  verifyStoredRow,
} from "@/lib/agent/design-record-store";
import { authorizeAgentBudgetSession, createDatabaseBudgetLedger } from "@/lib/agent/budget-ledger";

const KEY = "unit-test-hmac-key-that-is-longer-than-32-chars";
const owner = { userId: "user-1", projectId: null as string | null, conversationId: "session-1" };

function baseRecord(): DesignRecord {
  return createDesignRecord({
    userId: "user-1", projectId: null, conversationId: "session-1", brief: "10 m × 8 m house with courtyard.", recordId: "vision-session-1",
  });
}

function rowFor(record: DesignRecord, version = 1) {
  return {
    record_id: record.recordId,
    user_id: record.userId,
    project_id: record.projectId,
    conversation_id: record.conversationId,
    version,
    record,
    integrity_digest: record.integrityDigest,
    integrity_hmac: computeDesignRecordHmac(record, KEY),
    updated_at: "2026-12-22T00:00:00.000Z",
  };
}

function fakeReader(row: unknown, error: unknown = null) {
  const chain = {
    select: () => chain,
    eq: () => chain,
    maybeSingle: async () => ({ data: row, error }),
  };
  return { from: () => chain } as unknown as Pick<SupabaseClient, "from">;
}

describe("server-side DesignRecord integrity store (HMAC + SHA-256)", () => {
  it("fails closed when the HMAC key is missing or too short", () => {
    expect(() => designRecordHmacKey("short")).toThrow(/at least 32 characters/);
    expect(() => designRecordHmacKey("")).toThrow(/STUDIO_DESIGN_RECORD_HMAC_KEY/);
    expect(designRecordHmacKey(KEY)).toBe(KEY);
  });

  it("computes and verifies keyed HMAC tags and rejects tampering or wrong keys", () => {
    const record = baseRecord();
    const hmac = computeDesignRecordHmac(record, KEY);
    expect(hmac).toMatch(/^[a-f0-9]{64}$/);
    expect(computeDesignRecordHmac(record, KEY)).toBe(hmac);
    expect(verifyDesignRecordHmac(record, hmac, KEY)).toBe(true);
    expect(verifyDesignRecordHmac(record, hmac, `${KEY}-other`)).toBe(false);
    expect(verifyDesignRecordHmac(record, "zz", KEY)).toBe(false);
    const tampered = updateDesignRecord(record, (draft) => { draft.brief = "Injected brief"; return draft; });
    expect(verifyDesignRecordHmac(tampered, hmac, KEY)).toBe(false);
  });

  it("verifies stored rows against owner scope, separate columns, digest and HMAC", () => {
    const record = baseRecord();
    const row = rowFor(record);
    expect(verifyStoredRow(row, owner, KEY)).toMatchObject({ ok: true, version: 1 });
    // Editing the JSON body alone breaks the SHA digest and HMAC.
    const tamperedBody = { ...row, record: { ...record, brief: "Injected" } };
    expect(verifyStoredRow(tamperedBody, owner, KEY)).toMatchObject({ ok: false, code: "integrity_failed" });
    // Recomputing the digest but not the server HMAC still fails.
    const digestOnly = { ...tamperedBody, integrity_digest: record.integrityDigest };
    expect(verifyStoredRow(digestOnly, owner, KEY)).toMatchObject({ ok: false, code: "integrity_failed" });
    // A valid HMAC for another record cannot be transplanted.
    const other = baseRecord();
    const transplanted = { ...row, integrity_hmac: computeDesignRecordHmac(other, KEY) };
    expect(verifyStoredRow(transplanted, owner, KEY)).toMatchObject({ ok: false, code: "integrity_failed" });
    // Identity/scope columns must agree with the signed body.
    expect(verifyStoredRow({ ...row, user_id: "user-2" }, owner, KEY)).toMatchObject({ ok: false, code: "integrity_failed" });
    expect(verifyStoredRow({ ...row, record_id: "other-record" }, owner, KEY)).toMatchObject({ ok: false, code: "integrity_failed" });
    expect(verifyStoredRow({ ...row, conversation_id: "other-session" }, owner, KEY)).toMatchObject({ ok: false, code: "integrity_failed" });
    expect(verifyStoredRow({ ...row, project_id: "00000000-0000-4000-8000-0000000000ff" }, owner, KEY)).toMatchObject({ ok: false, code: "integrity_failed" });
    // Owner scoping is enforced before trust.
    expect(verifyStoredRow(row, { ...owner, userId: "user-2" }, KEY)).toMatchObject({ ok: false, code: "integrity_failed" });
    expect(verifyStoredRow({ ...row, version: 0 }, owner, KEY)).toMatchObject({ ok: false, code: "integrity_failed" });
    expect(verifyStoredRow(row, owner, KEY, 2)).toMatchObject({ ok: false, code: "integrity_failed" });
  });

  it("seals and signs records before the owner-checked RPC and reports server failures safely", async () => {
    const record = baseRecord();
    const rpc = vi.fn(async () => ({ data: { ok: true, version: 1, updatedAt: "2026-12-22T00:00:00.000Z" }, error: null }));
    const saved = await saveDesignRecord({ rpc } as unknown as Pick<SupabaseClient, "rpc">, record, { key: KEY });
    expect(saved).toMatchObject({ ok: true, version: 1, record: { recordId: "vision-session-1" } });
    const callPayload = (rpc.mock.calls[0] as unknown[])[1] as { p_record: DesignRecord; p_hmac: string; p_expected_version: unknown };
    expect(callPayload.p_expected_version).toBeNull();
    expect(callPayload.p_hmac).toBe(computeDesignRecordHmac(callPayload.p_record, KEY));
    expect(verifyDesignRecordHmac(callPayload.p_record, callPayload.p_hmac, KEY)).toBe(true);
    expect(callPayload.p_record.integrityDigest).toBe(saved.ok ? saved.record.integrityDigest : "");
    expect(callPayload.p_record.brief).toBe(record.brief);

    const missingKey = await saveDesignRecord({ rpc } as unknown as Pick<SupabaseClient, "rpc">, record, { key: "too-short" });
    expect(missingKey).toMatchObject({ ok: false, code: "integrity_key_missing" });
    expect(rpc).toHaveBeenCalledTimes(1);

    const conflict = await saveDesignRecord({ rpc: vi.fn(async () => ({ data: { ok: false, code: "version_conflict", reason: "Changed in another tab.", version: 3 }, error: null })) } as unknown as Pick<SupabaseClient, "rpc">, record, { key: KEY, expectedVersion: 1 });
    expect(conflict).toMatchObject({ ok: false, code: "version_conflict", version: 3 });
    const unavailable = await saveDesignRecord({ rpc: vi.fn(async () => ({ data: null, error: { message: "down" } })) } as unknown as Pick<SupabaseClient, "rpc">, record, { key: KEY });
    expect(unavailable).toMatchObject({ ok: false, code: "storage_unavailable" });
  });

  it("loads only HMAC-verified rows for the owner and supports verified historical versions", async () => {
    const record = baseRecord();
    const row = rowFor(record);
    const db = fakeReader(row);
    expect(await loadDesignRecord(db, record.recordId, owner, KEY)).toMatchObject({ ok: true, version: 1, record: { brief: record.brief } });
    expect(await loadDesignRecord(db, record.recordId, owner, "another-key-that-is-at-least-32-chars-long")).toMatchObject({ ok: false, code: "integrity_failed" });
    expect(await loadDesignRecord(db, record.recordId, { ...owner, userId: "user-2" }, KEY)).toMatchObject({ ok: false, code: "integrity_failed" });
    expect(await loadDesignRecord(fakeReader(null), record.recordId, owner, KEY)).toMatchObject({ ok: false, code: "not_found" });
    expect(await loadDesignRecord(fakeReader(null, { message: "down" }), record.recordId, owner, KEY)).toMatchObject({ ok: false, code: "storage_unavailable" });

    const versionDb = fakeReader(row);
    expect(await loadDesignRecordVersion(versionDb, record.recordId, 1, owner, KEY)).toMatchObject({ ok: true, version: 1 });
    expect(await loadDesignRecordVersion(versionDb, record.recordId, 2, owner, KEY)).toMatchObject({ ok: false, code: "integrity_failed" });
    expect(await loadDesignRecordVersion(versionDb, record.recordId, 0, owner, KEY)).toMatchObject({ ok: false, code: "bad_request" });
  });
});

describe("database budget ledger client (server-side mapping)", () => {
  it("refuses an invalid session budget locally and maps reservations/settlements to the RPCs", async () => {
    const rpc = vi.fn();
    const db = { rpc } as unknown as Pick<SupabaseClient, "rpc">;
    expect(await authorizeAgentBudgetSession(db, "vision-session-1", 3.01)).toMatchObject({ ok: false, code: "invalid_budget" });
    expect(rpc).not.toHaveBeenCalled();

    rpc.mockResolvedValueOnce({ data: { ok: true, duplicate: false, reservationId: "res-12345678", status: "reserved", reservedUsd: 0.42, heldUsd: 0.42, remainingUsd: 2.58, maxBudgetUsd: 3 }, error: null });
    const ledger = createDatabaseBudgetLedger(db);
    const reservation = {
      reservationId: "res-12345678", stage: "design" as const, provider: "gemini" as const, model: "gemini-4-hydrogen",
      estimatedMaxCostUsd: 0.42, estimatedInputTokens: 10_000.7, estimatedOutputTokens: 3000, estimatedImageTokens: 0,
      imageCount: 0, maxRetries: 2, createdAt: new Date().toISOString(),
    };
    expect(await ledger.reserve({ recordId: "vision-session-1", reservation, idempotencyKey: "key-1" })).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("reserve_agent_budget", expect.objectContaining({
      p_record_id: "vision-session-1", p_reservation_id: "res-12345678", p_idempotency_key: "key-1",
      p_provider: "gemini", p_reserved_usd: 0.42, p_estimated_input_tokens: 10_000, p_max_retries: 2, p_billable: true,
    }));

    rpc.mockResolvedValueOnce({ data: { ok: true, duplicate: false, reservationId: "res-12345678", status: "settled", spentUsd: 0.1, heldUsd: 0, remainingUsd: 2.9, maxBudgetUsd: 3 }, error: null });
    expect(await ledger.settle({
      recordId: "vision-session-1", reservation, settledCostUsd: 0.1, outcome: "completed",
      actual: { tokensIn: 100, tokensOut: 20, reasoningTokens: 5, imageCount: 1, retries: 1, elapsedMs: 250, toolCalls: 2, acceptedOperations: 1, rejectedOperations: 0, status: "completed" },
    })).toEqual({ ok: true });
    expect(rpc).toHaveBeenLastCalledWith("settle_agent_budget", expect.objectContaining({
      p_reservation_id: "res-12345678", p_outcome: "completed", p_spent_usd: 0.1, p_tokens_in: 100, p_reasoning_tokens: 5, p_retries: 1,
    }));

    rpc.mockResolvedValueOnce({ data: { ok: false, code: "budget_exhausted", reason: "No budget left." }, error: null });
    const mockReservation = { ...reservation, provider: "mock" as const, model: "mock-coordinator-v1", estimatedMaxCostUsd: 0 };
    expect(await ledger.reserve({ recordId: "vision-session-1", reservation: mockReservation, idempotencyKey: "key-2" }))
      .toEqual({ ok: false, code: "budget_exhausted", reason: "No budget left." });
    expect(rpc).toHaveBeenLastCalledWith("reserve_agent_budget", expect.objectContaining({ p_provider: "mock", p_reserved_usd: 0, p_billable: false }));
  });
});
