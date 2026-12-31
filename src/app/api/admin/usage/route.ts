import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin/auth";
import { getUserUsageSummary } from "@/lib/openrouter/usage-accounting";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const usage = await getUserUsageSummary(auth.supabase, auth.user.id);

  const daily = new Map<string, { date: string; requests: number; inputTokens: number; outputTokens: number; reasoningTokens: number; cachedTokens: number; costUsd: number }>();
  const monthly = new Map<string, { month: string; requests: number; inputTokens: number; outputTokens: number; reasoningTokens: number; cachedTokens: number; costUsd: number }>();
  const byModel = new Map<string, { model: string; provider: string; requests: number; inputTokens: number; outputTokens: number; reasoningTokens: number; costUsd: number; latencyTotal: number; latencyCount: number }>();
  const byProvider = new Map<string, { provider: string; requests: number; inputTokens: number; outputTokens: number; costUsd: number }>();
  const byConversation = new Map<string, { conversationId: string; requests: number; inputTokens: number; outputTokens: number; costUsd: number }>();

  let confirmedCount = 0;
  let estimatedCount = 0;
  let unavailableCount = 0;
  let reasoningTotal = 0;
  let cachedTotal = 0;

  for (const r of usage.history) {
    const dayKey = (r.createdAt || "").slice(0, 10) || "unknown";
    const monthKey = (r.createdAt || "").slice(0, 7) || "unknown";
    const reasoning = r.telemetry?.thinkingTokens ?? 0;
    const cached = r.telemetry?.cacheReadTokens ?? 0;
    const cost = r.totalUserCostUsd ?? 0;

    reasoningTotal += reasoning;
    cachedTotal += cached;
    if (r.costStatus === "confirmed") confirmedCount += 1;
    else if (r.costStatus === "estimated") estimatedCount += 1;
    else unavailableCount += 1;

    const d = daily.get(dayKey) ?? { date: dayKey, requests: 0, inputTokens: 0, outputTokens: 0, reasoningTokens: 0, cachedTokens: 0, costUsd: 0 };
    d.requests += 1; d.inputTokens += r.inputTokens; d.outputTokens += r.outputTokens; d.reasoningTokens += reasoning; d.cachedTokens += cached; d.costUsd += cost;
    daily.set(dayKey, d);

    const m = monthly.get(monthKey) ?? { month: monthKey, requests: 0, inputTokens: 0, outputTokens: 0, reasoningTokens: 0, cachedTokens: 0, costUsd: 0 };
    m.requests += 1; m.inputTokens += r.inputTokens; m.outputTokens += r.outputTokens; m.reasoningTokens += reasoning; m.cachedTokens += cached; m.costUsd += cost;
    monthly.set(monthKey, m);

    const mk = `${r.provider}:${r.model}`;
    const bm = byModel.get(mk) ?? { model: r.model, provider: r.provider, requests: 0, inputTokens: 0, outputTokens: 0, reasoningTokens: 0, costUsd: 0, latencyTotal: 0, latencyCount: 0 };
    bm.requests += 1; bm.inputTokens += r.inputTokens; bm.outputTokens += r.outputTokens; bm.reasoningTokens += reasoning; bm.costUsd += cost;
    if (r.telemetry?.durationMs) { bm.latencyTotal += r.telemetry.durationMs; bm.latencyCount += 1; }
    byModel.set(mk, bm);

    const bp = byProvider.get(r.provider) ?? { provider: r.provider, requests: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 };
    bp.requests += 1; bp.inputTokens += r.inputTokens; bp.outputTokens += r.outputTokens; bp.costUsd += cost;
    byProvider.set(r.provider, bp);

    const bc = byConversation.get(r.conversationId) ?? { conversationId: r.conversationId, requests: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 };
    bc.requests += 1; bc.inputTokens += r.inputTokens; bc.outputTokens += r.outputTokens; bc.costUsd += cost;
    byConversation.set(r.conversationId, bc);
  }

  return NextResponse.json(
    {
      feeConfig: usage.feeConfig,
      summary: {
        ...usage.summary,
        reasoningTokens: reasoningTotal,
        cachedTokens: cachedTotal,
        totalTokens: usage.summary.inputTokens + usage.summary.outputTokens,
        costBreakdownCounts: {
          confirmed: confirmedCount,
          estimated: estimatedCount,
          unavailable: unavailableCount,
        },
      },
      daily: [...daily.values()].sort((a, b) => b.date.localeCompare(a.date)),
      monthly: [...monthly.values()].sort((a, b) => b.month.localeCompare(a.month)),
      byModel: [...byModel.values()].map((b) => ({
        model: b.model,
        provider: b.provider,
        requests: b.requests,
        inputTokens: b.inputTokens,
        outputTokens: b.outputTokens,
        reasoningTokens: b.reasoningTokens,
        costUsd: Number(b.costUsd.toFixed(6)),
        avgLatencyMs: b.latencyCount > 0 ? Math.round(b.latencyTotal / b.latencyCount) : null,
      })),
      byProvider: [...byProvider.values()],
      byConversation: [...byConversation.values()].slice(0, 25),
      history: usage.history,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
