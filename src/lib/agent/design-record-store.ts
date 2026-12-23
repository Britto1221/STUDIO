import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { canonicalJson } from "@/lib/gemini/policy";
import {
  DesignRecord,
  parseDesignRecord,
  sealDesignRecord,
  stripDigest,
  verifyRecordIntegrity,
  type DesignRecordBody,
} from "./design-record";

export const DESIGN_RECORD_HMAC_ENV = "STUDIO_DESIGN_RECORD_HMAC_KEY";
const HMAC_PREFIX = "studio-design-record-hmac:v1\n";

/** Server-only HMAC key. Missing or weak configuration fails closed. */
export function designRecordHmacKey(override?: string): string {
  const key = override ?? process.env[DESIGN_RECORD_HMAC_ENV];
  if (!key || key.length < 32) {
    throw new Error(`${DESIGN_RECORD_HMAC_ENV} must be set to a server-only secret of at least 32 characters.`);
  }
  return key;
}

/**
 * Server-side keyed integrity tag bound to the record body and its owner/scope fields.
 * Every persisted DesignRecord must carry a matching tag; a valid SHA-256 digest alone is
 * not trusted because anyone can recompute it.
 */
export function computeDesignRecordHmac(record: DesignRecord, key: string): string {
  const body = stripDigest(record);
  return createHmac("sha256", key)
    .update(`${HMAC_PREFIX}${canonicalJson(body)}`)
    .digest("hex");
}

export function verifyDesignRecordHmac(record: DesignRecord, hmac: string, key: string): boolean {
  if (!/^[a-f0-9]{64}$/.test(hmac)) return false;
  const expected = Buffer.from(computeDesignRecordHmac(record, key), "hex");
  const given = Buffer.from(hmac, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given);
}

type Owner = { userId: string; projectId?: string | null; conversationId?: string };

export type StoredDesignRecord = {
  record: DesignRecord;
  version: number;
  updatedAt: string;
  hmac: string;
};

export type RecordStoreResult<T> =
  | ({ ok: true } & T)
  | { ok: false; code: string; reason: string; version?: number };

type RpcResponse = {
  ok?: boolean;
  code?: string;
  reason?: string;
  version?: number;
  recordId?: string;
  updatedAt?: string;
};

function normaliseProject(value: unknown): string | null {
  return typeof value === "string" && value.length ? value : null;
}

/** Verifies schema, SHA digest, owner scope, HMAC, and scope columns of one stored row. */
export function verifyStoredRow(
  row: Record<string, unknown>,
  expectedOwner: Owner,
  key: string,
  expectedVersion?: number,
): RecordStoreResult<{ record: DesignRecord; version: number; updatedAt: string; hmac: string }> {
  const parsed = parseDesignRecord(row.record, expectedOwner);
  if (!parsed.ok) return { ok: false, code: "integrity_failed", reason: parsed.error };
  const record = parsed.record;
  if (!verifyRecordIntegrity(record)) {
    return { ok: false, code: "integrity_failed", reason: "Design record digest mismatch." };
  }
  const digest = typeof row.integrity_digest === "string" ? row.integrity_digest : "";
  const hmac = typeof row.integrity_hmac === "string" ? row.integrity_hmac : "";
  if (digest !== record.integrityDigest) {
    return { ok: false, code: "integrity_failed", reason: "Stored design record digest does not match its body." };
  }
  if (!verifyDesignRecordHmac(record, hmac, key)) {
    return { ok: false, code: "integrity_failed", reason: "Stored design record HMAC verification failed." };
  }
  if (row.record_id !== record.recordId || row.user_id !== record.userId) {
    return { ok: false, code: "integrity_failed", reason: "Stored design record identity columns do not match its body." };
  }
  const rowProject = normaliseProject(row.project_id);
  if (rowProject !== normaliseProject(record.projectId)) {
    return { ok: false, code: "integrity_failed", reason: "Stored design record project column does not match its body." };
  }
  if (row.conversation_id !== record.conversationId) {
    return { ok: false, code: "integrity_failed", reason: "Stored design record session column does not match its body." };
  }
  const version = Number(row.version);
  if (!Number.isInteger(version) || version < 1 || (expectedVersion !== undefined && version !== expectedVersion)) {
    return { ok: false, code: "integrity_failed", reason: "Stored design record version is not valid." };
  }
  return {
    ok: true,
    record,
    version,
    updatedAt: String(row.updated_at ?? row.saved_at ?? record.updatedAt),
    hmac,
  };
}

/** Seals the record and persists a new immutable version through the owner-checked RPC. */
export async function saveDesignRecord(
  supabase: Pick<SupabaseClient, "rpc">,
  input: DesignRecord,
  options: { expectedVersion?: number; key?: string } = {},
): Promise<RecordStoreResult<{ record: DesignRecord; version: number; updatedAt: string }>> {
  let key: string;
  try {
    key = designRecordHmacKey(options.key);
  } catch (error) {
    return { ok: false, code: "integrity_key_missing", reason: error instanceof Error ? error.message : "Integrity key is missing." };
  }
  const sealed = sealDesignRecord(stripDigest(input));
  if (!verifyRecordIntegrity(sealed)) {
    return { ok: false, code: "integrity_failed", reason: "Refusing to save a design record that failed integrity verification." };
  }
  const hmac = computeDesignRecordHmac(sealed, key);
  const { data, error } = await supabase.rpc("save_design_record", {
    p_record: sealed,
    p_hmac: hmac,
    p_expected_version: options.expectedVersion ?? null,
  });
  if (error) return { ok: false, code: "storage_unavailable", reason: "The design record could not be saved. Please retry." };
  const response = (data ?? {}) as RpcResponse;
  if (!response.ok) {
    return {
      ok: false,
      code: response.code ?? "storage_unavailable",
      reason: response.reason ?? "The design record could not be saved.",
      ...(typeof response.version === "number" ? { version: response.version } : {}),
    };
  }
  return {
    ok: true,
    record: sealed,
    version: Number(response.version ?? 0),
    updatedAt: String(response.updatedAt ?? sealed.updatedAt),
  };
}

/** Loads and verifies the current persisted version for the owner. */
export async function loadDesignRecord(
  supabase: Pick<SupabaseClient, "from">,
  recordId: string,
  expectedOwner: Owner,
  keyOverride?: string,
): Promise<RecordStoreResult<StoredDesignRecord>> {
  let key: string;
  try {
    key = designRecordHmacKey(keyOverride);
  } catch (error) {
    return { ok: false, code: "integrity_key_missing", reason: error instanceof Error ? error.message : "Integrity key is missing." };
  }
  const { data, error } = await supabase
    .from("design_records")
    .select("record_id,user_id,project_id,conversation_id,version,record,integrity_digest,integrity_hmac,updated_at")
    .eq("record_id", recordId)
    .eq("user_id", expectedOwner.userId)
    .maybeSingle();
  if (error) return { ok: false, code: "storage_unavailable", reason: "The design record could not be loaded." };
  if (!data) return { ok: false, code: "not_found", reason: "No design record exists for this session." };
  const verified = verifyStoredRow(data as Record<string, unknown>, expectedOwner, key);
  if (!verified.ok) return verified;
  return { ok: true, record: verified.record, version: verified.version, updatedAt: verified.updatedAt, hmac: verified.hmac };
}

/** Loads and verifies one immutable historical version for the owner. */
export async function loadDesignRecordVersion(
  supabase: Pick<SupabaseClient, "from">,
  recordId: string,
  version: number,
  expectedOwner: Owner,
  keyOverride?: string,
): Promise<RecordStoreResult<StoredDesignRecord>> {
  let key: string;
  try {
    key = designRecordHmacKey(keyOverride);
  } catch (error) {
    return { ok: false, code: "integrity_key_missing", reason: error instanceof Error ? error.message : "Integrity key is missing." };
  }
  if (!Number.isInteger(version) || version < 1) {
    return { ok: false, code: "bad_request", reason: "Invalid design record version." };
  }
  const { data, error } = await supabase
    .from("design_record_versions")
    .select("record_id,user_id,project_id,conversation_id,version,record,integrity_digest,integrity_hmac,updated_at:saved_at")
    .eq("record_id", recordId)
    .eq("user_id", expectedOwner.userId)
    .eq("version", version)
    .maybeSingle();
  if (error) return { ok: false, code: "storage_unavailable", reason: "The design record version could not be loaded." };
  if (!data) return { ok: false, code: "not_found", reason: "That design record version is not available." };
  const verified = verifyStoredRow(data as Record<string, unknown>, expectedOwner, key, version);
  if (!verified.ok) return verified;
  return { ok: true, record: verified.record, version: verified.version, updatedAt: verified.updatedAt, hmac: verified.hmac };
}

/** Lists verified immutable versions, newest first, without exposing record bodies. */
export async function listDesignRecordVersions(
  supabase: Pick<SupabaseClient, "from">,
  recordId: string,
  ownerId: string,
): Promise<{ version: number; stage: string; status: string; savedAt: string }[]> {
  const { data, error } = await supabase
    .from("design_record_versions")
    .select("version,stage,status,saved_at")
    .eq("record_id", recordId)
    .eq("user_id", ownerId)
    .order("version", { ascending: false })
    .limit(50);
  if (error || !data) return [];
  return data.map((row) => ({
    version: Number(row.version),
    stage: String(row.stage),
    status: String(row.status),
    savedAt: String(row.saved_at),
  }));
}

export type { DesignRecordBody };
