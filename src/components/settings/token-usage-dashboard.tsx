"use client";

import { useEffect, useMemo, useState } from "react";
import { aggregateTokenTelemetry, type UsageRecord } from "@/lib/openrouter/usage-accounting";

interface UsagePayload {
  summary: {
    requestCount: number;
    inputTokens: number;
    outputTokens: number;
    totalUserCostUsd: number;
    unavailableCostCount: number;
  };
  history: UsageRecord[];
}

export function TokenUsageDashboard() {
  const [data, setData] = useState<UsagePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conversationFilter, setConversationFilter] = useState("");
  const [artifactFilter, setArtifactFilter] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/librechat-fe/usage")
      .then(async (res) => {
        if (!res.ok) throw new Error("Could not load usage telemetry.");
        return (await res.json()) as UsagePayload;
      })
      .then((json) => {
        if (active) setData(json);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load usage telemetry.");
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const rows = data?.history ?? [];
    return rows.filter((r) => {
      if (conversationFilter && !r.conversationId.includes(conversationFilter.trim())) return false;
      if (artifactFilter && !(r.telemetry?.artifactId ?? "").includes(artifactFilter.trim())) return false;
      return true;
    });
  }, [data, conversationFilter, artifactFilter]);

  const agg = useMemo(() => aggregateTokenTelemetry(filtered), [filtered]);

  if (error) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-5 text-sm text-ink-muted">
        {error}
      </div>
    );
  }

  return (
    <section className="space-y-4 rounded-2xl border border-line bg-surface p-5" aria-label="Token and cost usage dashboard">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-normal text-ink">Token &amp; Cost Telemetry</h2>
          <p className="text-xs text-ink-muted">
            Deterministic aggregation. Total input = fresh + cache creation + cache reads.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={conversationFilter}
            onChange={(e) => setConversationFilter(e.target.value)}
            placeholder="Filter conversation ID"
            className="rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink"
          />
          <input
            type="text"
            value={artifactFilter}
            onChange={(e) => setArtifactFilter(e.target.value)}
            placeholder="Filter artifact ID"
            className="rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Metric label="Total input" value={agg.totalInputTokens.toLocaleString()} />
        <Metric label="Fresh input" value={agg.totalFreshInputTokens.toLocaleString()} />
        <Metric label="Cache created" value={agg.totalCacheCreationTokens.toLocaleString()} />
        <Metric label="Cache read" value={agg.totalCacheReadTokens.toLocaleString()} />
        <Metric label="Output" value={agg.totalOutputTokens.toLocaleString()} />
        <Metric label="Cache-hit rate" value={`${(agg.cacheHitRate * 100).toFixed(1)}%`} />
        <Metric label="Model calls" value={String(agg.totalApiInvocations)} />
        <Metric label="Tool calls" value={String(agg.totalToolInvocations)} />
        <Metric label="Repair rounds" value={String(agg.totalRepairRounds)} />
        <Metric
          label="Estimated cost"
          value={agg.costPerTaskUsd !== null ? `$${agg.costPerTaskUsd.toFixed(4)}` : "Unavailable"}
        />
      </div>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line/80 bg-canvas px-3 py-2.5">
      <p className="text-[11px] text-ink-muted">{label}</p>
      <p className="num mt-0.5 text-sm font-medium text-ink">{value}</p>
    </div>
  );
}
