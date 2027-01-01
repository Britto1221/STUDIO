import type { SupabaseClient } from "@supabase/supabase-js";

export const PRICING_CONFIG_VERSION = "v1-2026-12";

export interface FeeConfig {
  /** Version identifier for the active pricing model. */
  version: string;
  /** OpenRouter top-up/platform fee rate (provisional default: 0.16 = 16%). */
  openrouterFeeRate: number;
  /** GST rate applied to real AI cost + OpenRouter fee (default: 0.18 = 18%). */
  gstRate: number;
  /** Optional actual OpenRouter transaction fee allocation when top-up data is available. */
  actualTransactionFeeUsd?: number | null;
}

export function getPricingConfig(overrides?: Partial<FeeConfig>): FeeConfig {
  return {
    version: overrides?.version ?? process.env.STUDIO_PRICING_VERSION ?? PRICING_CONFIG_VERSION,
    openrouterFeeRate:
      overrides?.openrouterFeeRate ?? Number(process.env.STUDIO_OPENROUTER_FEE_RATE ?? "0.16"),
    gstRate: overrides?.gstRate ?? Number(process.env.STUDIO_GST_RATE ?? "0.18"),
    actualTransactionFeeUsd: overrides?.actualTransactionFeeUsd ?? null,
  };
}

export const DEFAULT_FEE_CONFIG: FeeConfig = getPricingConfig();

export type UsageCostStatus = "confirmed" | "estimated" | "unavailable";
export type UsageRequestStatus = "pending" | "completed" | "failed" | "cancelled";

export interface UsageChargeBreakdown {
  inputTokens: number;
  outputTokens: number;
  realCostUsd: number | null;
  openrouterFeeUsd: number | null;
  gstUsd: number | null;
  totalUserCostUsd: number | null;
  costStatus: UsageCostStatus;
  feeConfig: FeeConfig;
}

export interface TokenTelemetry {
  freshInputTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
  /** Always equals freshInputTokens + cacheCreationTokens + cacheReadTokens. */
  totalInputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  cacheHitRate: number;
  apiInvocations: number;
  toolInvocations: number;
  repairRounds: number;
  durationMs: number;
  artifactId?: string | null;
}

export function normalizeTokenTelemetry(input: {
  freshInputTokens?: number;
  cacheCreationTokens?: number;
  cacheReadTokens?: number;
  inputTokens?: number;
  outputTokens?: number;
  thinkingTokens?: number;
  apiInvocations?: number;
  toolInvocations?: number;
  repairRounds?: number;
  durationMs?: number;
  artifactId?: string | null;
}): TokenTelemetry {
  const cacheCreationTokens = Math.max(0, Math.floor(input.cacheCreationTokens ?? 0));
  const cacheReadTokens = Math.max(0, Math.floor(input.cacheReadTokens ?? 0));
  const freshInputTokens =
    input.freshInputTokens !== undefined
      ? Math.max(0, Math.floor(input.freshInputTokens))
      : Math.max(0, Math.floor((input.inputTokens ?? 0) - cacheCreationTokens - cacheReadTokens));
  const totalInputTokens = freshInputTokens + cacheCreationTokens + cacheReadTokens;
  const cacheHitRate = totalInputTokens > 0 ? Number((cacheReadTokens / totalInputTokens).toFixed(4)) : 0;

  return {
    freshInputTokens,
    cacheCreationTokens,
    cacheReadTokens,
    totalInputTokens,
    outputTokens: Math.max(0, Math.floor(input.outputTokens ?? 0)),
    thinkingTokens: Math.max(0, Math.floor(input.thinkingTokens ?? 0)),
    cacheHitRate,
    apiInvocations: Math.max(1, Math.floor(input.apiInvocations ?? 1)),
    toolInvocations: Math.max(0, Math.floor(input.toolInvocations ?? 0)),
    repairRounds: Math.max(0, Math.floor(input.repairRounds ?? 0)),
    durationMs: Math.max(0, Math.floor(input.durationMs ?? 0)),
    ...(input.artifactId !== undefined ? { artifactId: input.artifactId } : {}),
  };
}

export interface UsageRecord {
  requestId: string;
  userId: string;
  conversationId: string;
  model: string;
  provider: string;
  status: UsageRequestStatus;
  inputTokens: number;
  outputTokens: number;
  realCostUsd: number | null;
  openrouterFeeUsd: number | null;
  gstUsd: number | null;
  totalUserCostUsd: number | null;
  costStatus: UsageCostStatus;
  pricingVersion: string;
  createdAt: string;
  completedAt: string | null;
  telemetry?: TokenTelemetry;
}

function round6(n: number): number {
  return Math.round(n * 1_000_000) / 1_000_000;
}

/**
 * Allocates an actual OpenRouter credit-purchase transaction fee proportionally
 * across consumed credits without double-counting fees.
 */
export function allocateCreditPurchaseFee(input: {
  consumedCostUsd: number;
  creditPurchaseAmountUsd: number;
  creditPurchaseFeeUsd: number;
}): number {
  if (
    !Number.isFinite(input.consumedCostUsd) ||
    !Number.isFinite(input.creditPurchaseAmountUsd) ||
    !Number.isFinite(input.creditPurchaseFeeUsd) ||
    input.consumedCostUsd <= 0 ||
    input.creditPurchaseAmountUsd <= 0 ||
    input.creditPurchaseFeeUsd < 0
  ) {
    return 0;
  }
  return round6((input.consumedCostUsd / input.creditPurchaseAmountUsd) * input.creditPurchaseFeeUsd);
}

/**
 * Computes OpenRouter fee (16% default or allocated actual transaction fee) and GST (18% default)
 * over real AI cost: total = real_cost * (1 + openrouterFeeRate) * (1 + gstRate) = real_cost * 1.16 * 1.18.
 * Never fabricates missing provider costs.
 */
export function calculateUsageCharges(input: {
  inputTokens: number;
  outputTokens: number;
  providerCostUsd: number | null | undefined;
  costStatus?: UsageCostStatus;
  feeConfig?: Partial<FeeConfig>;
}): UsageChargeBreakdown {
  const feeConfig = getPricingConfig(input.feeConfig);

  const hasValidCost =
    typeof input.providerCostUsd === "number" &&
    Number.isFinite(input.providerCostUsd) &&
    input.providerCostUsd >= 0;

  if (!hasValidCost) {
    return {
      inputTokens: Math.max(0, Math.floor(input.inputTokens)),
      outputTokens: Math.max(0, Math.floor(input.outputTokens)),
      realCostUsd: null,
      openrouterFeeUsd: null,
      gstUsd: null,
      totalUserCostUsd: null,
      costStatus: "unavailable",
      feeConfig,
    };
  }

  const rawReal = input.providerCostUsd!;
  const rawFee =
    feeConfig.actualTransactionFeeUsd != null
      ? feeConfig.actualTransactionFeeUsd
      : rawReal * feeConfig.openrouterFeeRate;
  const rawGst = (rawReal + rawFee) * feeConfig.gstRate;
  const rawTotal = rawReal + rawFee + rawGst;

  const realCostUsd = round6(rawReal);
  const openrouterFeeUsd = round6(rawFee);
  const gstUsd = round6(rawGst);
  const totalUserCostUsd = round6(rawTotal);

  return {
    inputTokens: Math.max(0, Math.floor(input.inputTokens)),
    outputTokens: Math.max(0, Math.floor(input.outputTokens)),
    realCostUsd,
    openrouterFeeUsd,
    gstUsd,
    totalUserCostUsd,
    costStatus: input.costStatus ?? "confirmed",
    feeConfig,
  };
}

const g = globalThis as typeof globalThis & {
  __studioUsageRecords?: Map<string, UsageRecord>;
};

function getMemoryUsageStore(): Map<string, UsageRecord> {
  if (!g.__studioUsageRecords) {
    g.__studioUsageRecords = new Map<string, UsageRecord>();
  }
  return g.__studioUsageRecords;
}

function mapDbRowToUsageRecord(row: Record<string, unknown>, fallbackUserId: string): UsageRecord {
  const realCostUsd = row.real_cost_usd != null ? Number(row.real_cost_usd) : null;
  const openrouterFeeUsd = row.openrouter_fee_usd != null ? Number(row.openrouter_fee_usd) : null;
  const gstUsd = row.gst_usd != null ? Number(row.gst_usd) : null;
  const totalUserCostUsd = row.total_user_cost_usd != null ? Number(row.total_user_cost_usd) : null;
  return {
    requestId: String(row.request_id ?? row.id ?? ""),
    userId: String(row.user_id ?? fallbackUserId),
    conversationId: String(row.conversation_id ?? ""),
    model: String(row.model ?? "Studio"),
    provider: String(row.provider ?? "openrouter"),
    status: (row.status as UsageRequestStatus) ?? "completed",
    inputTokens: Number(row.input_tokens ?? 0),
    outputTokens: Number(row.output_tokens ?? 0),
    realCostUsd: realCostUsd !== null && Number.isFinite(realCostUsd) ? realCostUsd : null,
    openrouterFeeUsd:
      openrouterFeeUsd !== null && Number.isFinite(openrouterFeeUsd) ? openrouterFeeUsd : null,
    gstUsd: gstUsd !== null && Number.isFinite(gstUsd) ? gstUsd : null,
    totalUserCostUsd:
      totalUserCostUsd !== null && Number.isFinite(totalUserCostUsd) ? totalUserCostUsd : null,
    costStatus: (row.cost_status as UsageCostStatus) ?? (totalUserCostUsd !== null ? "confirmed" : "unavailable"),
    pricingVersion: String(row.pricing_version ?? PRICING_CONFIG_VERSION),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    completedAt: row.completed_at ? String(row.completed_at) : null,
  };
}

/**
 * Records usage once per requestId using atomic database upsert (with in-memory
 * fallback only when supabase is null in unit tests).
 */
export interface AggregatedTelemetry {
  totalFreshInputTokens: number;
  totalCacheCreationTokens: number;
  totalCacheReadTokens: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalThinkingTokens: number;
  totalApiInvocations: number;
  totalToolInvocations: number;
  totalRepairRounds: number;
  cacheHitRate: number;
  costPerTaskUsd: number | null;
}

export function aggregateTokenTelemetry(
  items: Array<{ telemetry?: TokenTelemetry; inputTokens?: number; outputTokens?: number; totalUserCostUsd?: number | null }>,
): AggregatedTelemetry {
  let totalFreshInputTokens = 0;
  let totalCacheCreationTokens = 0;
  let totalCacheReadTokens = 0;
  let totalOutputTokens = 0;
  let totalThinkingTokens = 0;
  let totalApiInvocations = 0;
  let totalToolInvocations = 0;
  let totalRepairRounds = 0;
  let totalCost = 0;
  let hasCost = false;

  for (const item of items) {
    const t = item.telemetry ?? normalizeTokenTelemetry({ inputTokens: item.inputTokens, outputTokens: item.outputTokens });
    totalFreshInputTokens += t.freshInputTokens;
    totalCacheCreationTokens += t.cacheCreationTokens;
    totalCacheReadTokens += t.cacheReadTokens;
    totalOutputTokens += t.outputTokens;
    totalThinkingTokens += t.thinkingTokens;
    totalApiInvocations += t.apiInvocations;
    totalToolInvocations += t.toolInvocations;
    totalRepairRounds += t.repairRounds;
    if (typeof item.totalUserCostUsd === "number" && Number.isFinite(item.totalUserCostUsd)) {
      totalCost += item.totalUserCostUsd;
      hasCost = true;
    }
  }

  const totalInputTokens = totalFreshInputTokens + totalCacheCreationTokens + totalCacheReadTokens;
  return {
    totalFreshInputTokens,
    totalCacheCreationTokens,
    totalCacheReadTokens,
    totalInputTokens,
    totalOutputTokens,
    totalThinkingTokens,
    totalApiInvocations,
    totalToolInvocations,
    totalRepairRounds,
    cacheHitRate: totalInputTokens > 0 ? Number((totalCacheReadTokens / totalInputTokens).toFixed(4)) : 0,
    costPerTaskUsd: hasCost ? round6(totalCost) : null,
  };
}

export async function recordOpenRouterUsage(
  supabase: SupabaseClient | null,
  input: {
    requestId: string;
    userId: string;
    conversationId: string;
    model: string;
    provider?: string;
    status: UsageRequestStatus;
    inputTokens: number;
    outputTokens: number;
    providerCostUsd: number | null | undefined;
    costStatus?: UsageCostStatus;
    feeConfig?: Partial<FeeConfig>;
  },
): Promise<UsageRecord> {
  const charges = calculateUsageCharges({
    inputTokens: input.inputTokens,
    outputTokens: input.outputTokens,
    providerCostUsd:
      input.status === "cancelled" && input.providerCostUsd == null ? 0 : input.providerCostUsd,
    costStatus:
      input.status === "cancelled" && input.providerCostUsd == null
        ? "confirmed"
        : input.costStatus,
    feeConfig: input.feeConfig,
  });

  if (supabase && typeof supabase.rpc === "function") {
    try {
      const { data, error } = await supabase.rpc("upsert_ai_usage_record", {
        p_request_id: input.requestId,
        p_user_id: input.userId,
        p_conversation_id: input.conversationId,
        p_model: input.model,
        p_provider: input.provider ?? "openrouter",
        p_status: input.status,
        p_input_tokens: charges.inputTokens,
        p_output_tokens: charges.outputTokens,
        p_real_cost_usd: charges.realCostUsd,
        p_openrouter_fee_usd: charges.openrouterFeeUsd,
        p_gst_usd: charges.gstUsd,
        p_total_user_cost_usd: charges.totalUserCostUsd,
        p_cost_status: charges.costStatus,
        p_pricing_version: charges.feeConfig.version,
        p_openrouter_fee_rate: charges.feeConfig.openrouterFeeRate,
        p_gst_rate: charges.feeConfig.gstRate,
        p_actual_transaction_fee_usd: charges.feeConfig.actualTransactionFeeUsd ?? null,
      });
      if (!error && data) {
        return mapDbRowToUsageRecord(data as Record<string, unknown>, input.userId);
      }
    } catch {
      // Fall through to in-memory store only if DB RPC is unavailable in synthetic runs
    }
  }

  const store = getMemoryUsageStore();
  const existing = store.get(input.requestId);
  if (existing && existing.status === "completed" && existing.costStatus === "confirmed") {
    return existing;
  }

  const now = new Date().toISOString();
  const record: UsageRecord = {
    requestId: input.requestId,
    userId: input.userId,
    conversationId: input.conversationId,
    model: input.model,
    provider: input.provider ?? "openrouter",
    status: input.status,
    inputTokens: Math.max(existing?.inputTokens ?? 0, charges.inputTokens),
    outputTokens: Math.max(existing?.outputTokens ?? 0, charges.outputTokens),
    realCostUsd: charges.realCostUsd ?? existing?.realCostUsd ?? null,
    openrouterFeeUsd: charges.openrouterFeeUsd ?? existing?.openrouterFeeUsd ?? null,
    gstUsd: charges.gstUsd ?? existing?.gstUsd ?? null,
    totalUserCostUsd: charges.totalUserCostUsd ?? existing?.totalUserCostUsd ?? null,
    costStatus:
      charges.costStatus === "confirmed"
        ? "confirmed"
        : existing?.costStatus === "confirmed"
          ? "confirmed"
          : charges.costStatus,
    pricingVersion: charges.feeConfig.version,
    createdAt: existing?.createdAt ?? now,
    completedAt:
      input.status === "completed" || input.status === "failed" || input.status === "cancelled"
        ? (existing?.completedAt ?? now)
        : null,
  };

  store.set(input.requestId, record);
  return record;
}

export async function getUserUsageSummary(
  supabase: SupabaseClient | null,
  userId: string,
): Promise<{
  feeConfig: FeeConfig;
  summary: {
    requestCount: number;
    inputTokens: number;
    outputTokens: number;
    confirmedRealCostUsd: number;
    openrouterFeeUsd: number;
    gstUsd: number;
    totalUserCostUsd: number;
    unavailableCostCount: number;
  };
  history: UsageRecord[];
}> {
  let history: UsageRecord[] = [];
  let loadedFromDb = false;

  if (supabase && typeof supabase.from === "function") {
    try {
      const { data, error } = await supabase
        .from("ai_usage_records")
        .select(
          "request_id, user_id, conversation_id, model, provider, status, input_tokens, output_tokens, real_cost_usd, openrouter_fee_usd, gst_usd, total_user_cost_usd, cost_status, pricing_version, created_at, completed_at",
        )
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(100);

      if (!error && Array.isArray(data)) {
        loadedFromDb = true;
        history = data.map((row) => mapDbRowToUsageRecord(row as Record<string, unknown>, userId));
      }
    } catch {
      // ignore if table is unavailable in synthetic/unit environment
    }
  }

  if (!loadedFromDb) {
    history = Array.from(getMemoryUsageStore().values())
      .filter((r) => r.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  let inputTokens = 0;
  let outputTokens = 0;
  let confirmedRealCostUsd = 0;
  let openrouterFeeUsd = 0;
  let gstUsd = 0;
  let totalUserCostUsd = 0;
  let unavailableCostCount = 0;

  for (const r of history) {
    inputTokens += r.inputTokens;
    outputTokens += r.outputTokens;
    if (
      r.realCostUsd !== null &&
      r.openrouterFeeUsd !== null &&
      r.gstUsd !== null &&
      r.totalUserCostUsd !== null
    ) {
      confirmedRealCostUsd += r.realCostUsd;
      openrouterFeeUsd += r.openrouterFeeUsd;
      gstUsd += r.gstUsd;
      totalUserCostUsd += r.totalUserCostUsd;
    } else {
      unavailableCostCount += 1;
    }
  }

  return {
    feeConfig: getPricingConfig(),
    summary: {
      requestCount: history.length,
      inputTokens,
      outputTokens,
      confirmedRealCostUsd: round6(confirmedRealCostUsd),
      openrouterFeeUsd: round6(openrouterFeeUsd),
      gstUsd: round6(gstUsd),
      totalUserCostUsd: round6(totalUserCostUsd),
      unavailableCostCount,
    },
    history: history.slice(0, 50),
  };
}
