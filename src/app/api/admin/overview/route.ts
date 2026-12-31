import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin/auth";
import { getProviderRegistrySnapshot } from "@/lib/admin/providers-status";
import { getPersonalityStateDurable } from "@/lib/admin/personality-store";
import { listDurableAdminAuditEntries, listRuntimeHealthEvents } from "@/lib/admin/audit-log";
import { getUserUsageSummary } from "@/lib/openrouter/usage-accounting";
import { DEFAULT_VERIFIED_CHAT_MODEL_ID } from "@/lib/chat/execution-contract";
import { isSupabaseConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const { user, supabase } = auth;
  const [usage, conversationsRes, memoriesRes, projectsRes, artifactsRes] = await Promise.all([
    getUserUsageSummary(supabase, user.id),
    supabase.from("conversations").select("id", { count: "exact", head: true }),
    supabase.from("conversational_memories").select("id", { count: "exact", head: true }),
    supabase.from("projects").select("id", { count: "exact", head: true }),
    supabase.from("artifacts").select("id", { count: "exact", head: true }),
  ]);

  const providers = getProviderRegistrySnapshot();
  const configuredProviders = providers.providers.filter((p) => p.configured);
  const personality = await getPersonalityStateDurable(supabase, user.id);
  const healthEvents = listRuntimeHealthEvents(15);
  const { entries: auditEntries } = await listDurableAdminAuditEntries(supabase, user.id, 15);

  const durations = usage.history
    .map((h) => h.telemetry?.durationMs ?? 0)
    .filter((d) => d > 0);
  const avgLatencyMs =
    durations.length > 0
      ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
      : null;

  const reasoningTokens = usage.history.reduce(
    (sum, h) => sum + (h.telemetry?.thinkingTokens ?? 0),
    0,
  );

  return NextResponse.json(
    {
      owner: { email: user.email, id: user.id.slice(0, 8) + "…" },
      defaultModel: DEFAULT_VERIFIED_CHAT_MODEL_ID,
      activeProvider: configuredProviders[0]?.label ?? "OpenRouter (Unconfigured)",
      providerAvailability: {
        configured: configuredProviders.length,
        total: providers.providers.length,
      },
      metrics: {
        totalInputTokens: usage.summary.inputTokens,
        totalOutputTokens: usage.summary.outputTokens,
        reasoningTokens,
        totalSpendUsd: usage.summary.totalUserCostUsd,
        unavailableCostCount: usage.summary.unavailableCostCount,
        requestCount: usage.summary.requestCount,
        avgLatencyMs,
        memoryRecords: memoriesRes.count ?? 0,
        conversationCount: conversationsRes.count ?? 0,
        projectCount: projectsRes.count ?? 0,
        artifactCount: artifactsRes.count ?? 0,
      },
      systemHealth: {
        supabaseConfigured: isSupabaseConfigured(),
        databaseOk: !conversationsRes.error && !memoriesRes.error,
        recentErrorCount: healthEvents.filter((e) => e.severity === "error").length,
        personalityVersionCount: personality.versions.length,
        activePersonalityVersionId: personality.activeVersionId,
      },
      recentActivity: [
        ...auditEntries.map((a) => ({
          id: a.id,
          kind: "audit" as const,
          label: a.action,
          detail: a.summary,
          createdAt: a.createdAt,
        })),
        ...healthEvents.map((e) => ({
          id: e.id,
          kind: "health" as const,
          label: e.category,
          detail: e.message,
          createdAt: e.createdAt,
        })),
      ]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 20),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
