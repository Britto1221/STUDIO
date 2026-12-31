import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin/auth";
import { listDurableAdminAuditEntries, listRuntimeHealthEvents } from "@/lib/admin/audit-log";
import { getMaskedProviderStatuses } from "@/lib/admin/providers-status";
import { isSupabaseConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const startedAt = Date.now();
  const { error: dbError } = await auth.supabase
    .from("conversations")
    .select("id", { head: true, count: "exact" });
  const dbLatencyMs = Date.now() - startedAt;

  const providers = getMaskedProviderStatuses();
  const events = listRuntimeHealthEvents(100);
  const { entries: audit, source: auditSource } = await listDurableAdminAuditEntries(
    auth.supabase,
    auth.user.id,
    50,
  );

  const counts = {
    api_failure: 0,
    provider_failure: 0,
    streaming_failure: 0,
    tool_error: 0,
    memory_error: 0,
    context_error: 0,
    artifact_error: 0,
  };
  for (const e of events) {
    if (e.category in counts) {
      counts[e.category] += 1;
    }
  }

  return NextResponse.json(
    {
      checkedAt: new Date().toISOString(),
      database: {
        configured: isSupabaseConfigured(),
        connected: !dbError,
        latencyMs: dbLatencyMs,
        error: dbError ? "Database health query failed." : null,
      },
      providers: providers.map((p) => ({
        id: p.id,
        label: p.label,
        configured: p.configured,
        maskedHint: p.maskedHint,
      })),
      errorBuckets: counts,
      events,
      auditLog: audit,
      auditStorageBackend: auditSource,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
