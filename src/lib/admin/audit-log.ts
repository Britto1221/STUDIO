import type { SupabaseClient } from "@supabase/supabase-js";

export type HealthEventCategory =
  | "api_failure"
  | "provider_failure"
  | "streaming_failure"
  | "tool_error"
  | "memory_error"
  | "context_error"
  | "artifact_error";

export interface RuntimeHealthEvent {
  id: string;
  category: HealthEventCategory;
  severity: "info" | "warning" | "error";
  source: string;
  message: string;
  createdAt: string;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface AdminAuditEntry {
  id: string;
  actor: string;
  action: string;
  target: string;
  summary: string;
  status?: "ok" | "error";
  metadata?: Record<string, string | number | boolean | null>;
  createdAt: string;
  persisted?: boolean;
}

const MAX_HEALTH_EVENTS = 100;
const MAX_AUDIT_ENTRIES = 120;
const SENSITIVE_KEY_RE = /(api[_-]?key|password|secret|token|cookie|authorization|bearer|credential)/i;
const SECRET_VALUE_RE = /(sk-or-v1-[A-Za-z0-9_-]+|gsk_[A-Za-z0-9_-]+|nvapi-[A-Za-z0-9_-]+|AQ\.[A-Za-z0-9._-]+|AIza[A-Za-z0-9_-]+)/g;

const g = globalThis as unknown as {
  __studioAdminHealthEvents?: RuntimeHealthEvent[];
  __studioAdminAuditEntries?: AdminAuditEntry[];
};

function getHealthStore(): RuntimeHealthEvent[] {
  if (!g.__studioAdminHealthEvents) g.__studioAdminHealthEvents = [];
  return g.__studioAdminHealthEvents;
}

function getAuditStore(): AdminAuditEntry[] {
  if (!g.__studioAdminAuditEntries) g.__studioAdminAuditEntries = [];
  return g.__studioAdminAuditEntries;
}

/** Strips sensitive keys and secret-shaped values before storing any audit metadata. */
export function redactAuditMetadata(
  input?: Record<string, unknown>,
): Record<string, string | number | boolean | null> {
  if (!input) return {};
  const out: Record<string, string | number | boolean | null> = {};
  for (const [key, raw] of Object.entries(input)) {
    if (SENSITIVE_KEY_RE.test(key)) {
      out[key] = "[REDACTED]";
      continue;
    }
    if (typeof raw === "string") {
      out[key] = raw.replace(SECRET_VALUE_RE, "[REDACTED]").slice(0, 200);
    } else if (typeof raw === "number" || typeof raw === "boolean" || raw === null) {
      out[key] = raw;
    }
  }
  return out;
}

export function sanitizeAuditSummary(summary: string): string {
  return summary.replace(SECRET_VALUE_RE, "[REDACTED]").slice(0, 400);
}

export function recordRuntimeHealthEvent(input: {
  category: HealthEventCategory;
  severity: RuntimeHealthEvent["severity"];
  source: string;
  message: string;
  metadata?: Record<string, string | number | boolean | null>;
}): RuntimeHealthEvent {
  const entry: RuntimeHealthEvent = {
    id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    category: input.category,
    severity: input.severity,
    source: input.source,
    message: sanitizeAuditSummary(input.message),
    createdAt: new Date().toISOString(),
    ...(input.metadata ? { metadata: redactAuditMetadata(input.metadata) } : {}),
  };
  const store = getHealthStore();
  store.unshift(entry);
  if (store.length > MAX_HEALTH_EVENTS) store.length = MAX_HEALTH_EVENTS;
  return entry;
}

export function listRuntimeHealthEvents(limit = 50): RuntimeHealthEvent[] {
  return getHealthStore().slice(0, Math.max(1, Math.min(limit, MAX_HEALTH_EVENTS)));
}

export function recordAdminAudit(input: {
  actor: string;
  action: string;
  target: string;
  summary: string;
  status?: "ok" | "error";
  metadata?: Record<string, unknown>;
}): AdminAuditEntry {
  const entry: AdminAuditEntry = {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    actor: input.actor,
    action: input.action,
    target: input.target,
    summary: sanitizeAuditSummary(input.summary),
    status: input.status ?? "ok",
    metadata: redactAuditMetadata(input.metadata),
    createdAt: new Date().toISOString(),
    persisted: false,
  };
  const store = getAuditStore();
  store.unshift(entry);
  if (store.length > MAX_AUDIT_ENTRIES) store.length = MAX_AUDIT_ENTRIES;
  return entry;
}

/**
 * Records an audit entry into the fast runtime cache AND durably persists it to
 * Supabase `admin_audit_events` when an authenticated RLS-bound client + UUID ownerId exist.
 */
export async function persistAdminAudit(
  supabase: SupabaseClient | null,
  ownerId: string | null,
  input: {
    actor: string;
    action: string;
    target: string;
    summary: string;
    status?: "ok" | "error";
    metadata?: Record<string, unknown>;
  },
): Promise<AdminAuditEntry> {
  const entry = recordAdminAudit(input);
  const isUuid = Boolean(ownerId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ownerId));
  if (!supabase || !isUuid) return entry;

  try {
    const { error } = await supabase.from("admin_audit_events").insert({
      id: entry.id,
      owner_id: ownerId,
      actor: entry.actor,
      action: entry.action,
      target: entry.target,
      summary: entry.summary,
      status: entry.status ?? "ok",
      metadata: entry.metadata ?? {},
      created_at: entry.createdAt,
    });
    if (!error) {
      entry.persisted = true;
    }
  } catch {
    // Keep runtime cache entry if durable table is not yet migrated or unavailable.
  }
  return entry;
}

export function listAdminAuditEntries(limit = 50): AdminAuditEntry[] {
  return getAuditStore().slice(0, Math.max(1, Math.min(limit, MAX_AUDIT_ENTRIES)));
}

/**
 * Loads durable audit events from Supabase when available, merged/deduplicated with
 * runtime cache entries so events survive process restarts and serverless hops.
 */
export async function listDurableAdminAuditEntries(
  supabase: SupabaseClient | null,
  ownerId: string | null,
  limit = 50,
): Promise<{ entries: AdminAuditEntry[]; source: "supabase" | "memory" }> {
  const safeLimit = Math.max(1, Math.min(limit, MAX_AUDIT_ENTRIES));
  const isUuid = Boolean(ownerId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ownerId));
  if (supabase && isUuid) {
    try {
      const { data, error } = await supabase
        .from("admin_audit_events")
        .select("id,actor,action,target,summary,status,metadata,created_at")
        .eq("owner_id", ownerId)
        .order("created_at", { ascending: false })
        .limit(safeLimit);
      if (!error && Array.isArray(data)) {
        const dbEntries: AdminAuditEntry[] = data.map((row) => {
          const r = row as {
            id: string;
            actor: string;
            action: string;
            target: string;
            summary: string;
            status?: "ok" | "error";
            metadata?: Record<string, string | number | boolean | null>;
            created_at: string;
          };
          return {
            id: r.id,
            actor: r.actor,
            action: r.action,
            target: r.target,
            summary: r.summary,
            status: r.status ?? "ok",
            metadata: r.metadata ?? {},
            createdAt: r.created_at,
            persisted: true,
          };
        });
        const seen = new Set(dbEntries.map((e) => e.id));
        const merged = [
          ...dbEntries,
          ...getAuditStore().filter((e) => !seen.has(e.id)),
        ]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, safeLimit);
        return { entries: merged, source: "supabase" };
      }
    } catch {
      // Fallback to in-memory cache
    }
  }
  return { entries: listAdminAuditEntries(safeLimit), source: "memory" };
}
