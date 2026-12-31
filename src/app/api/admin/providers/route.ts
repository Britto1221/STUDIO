import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin/auth";
import { getProviderRegistrySnapshot } from "@/lib/admin/providers-status";
import { getUserUsageSummary } from "@/lib/openrouter/usage-accounting";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const snapshot = getProviderRegistrySnapshot();
  const usage = await getUserUsageSummary(auth.supabase, auth.user.id);

  const byProvider: Record<string, { requests: number; inputTokens: number; outputTokens: number; totalLatencyMs: number; latencySamples: number }> = {};
  for (const row of usage.history) {
    const key = (row.provider || "unknown").toLowerCase();
    const bucket = byProvider[key] ?? { requests: 0, inputTokens: 0, outputTokens: 0, totalLatencyMs: 0, latencySamples: 0 };
    bucket.requests += 1;
    bucket.inputTokens += row.inputTokens;
    bucket.outputTokens += row.outputTokens;
    if (row.telemetry?.durationMs) {
      bucket.totalLatencyMs += row.telemetry.durationMs;
      bucket.latencySamples += 1;
    }
    byProvider[key] = bucket;
  }

  return NextResponse.json(
    {
      ...snapshot,
      usageByProvider: Object.entries(byProvider).map(([provider, b]) => ({
        provider,
        requests: b.requests,
        inputTokens: b.inputTokens,
        outputTokens: b.outputTokens,
        avgLatencyMs: b.latencySamples > 0 ? Math.round(b.totalLatencyMs / b.latencySamples) : null,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
