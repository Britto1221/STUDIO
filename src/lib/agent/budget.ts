import { randomUUID } from "node:crypto";
import { pricingForModel } from "@/lib/gemini/pricing";
import { estimateVisionCost, visionAnalysisConfig } from "@/lib/vision/analysis-provider";
import {
  updateDesignRecord,
  type CoordinatorStage,
  type DesignRecord,
  type StageUsageEntry,
} from "./design-record";

/** Hard ceiling per complete architectural design session (3 sessions = $9.00 inside $11.00 allowance). */
export const DEFAULT_SESSION_BUDGET_USD = 3.0;
export const THREE_SESSION_ENVELOPE_USD = 9.0;
export const OVERALL_ALLOWANCE_USD = 11.0;

/** Conservative upper-bound image token estimates when provider does not break them out separately. */
export const IMAGE_TOKEN_ESTIMATE = {
  low: 258,
  high: 1290,
} as const;

export type AgentProvider = "gemini" | "openai" | "anthropic" | "mock";

export type PricingRates = {
  provider: AgentProvider;
  model: string;
  inputPerMillion: number;
  outputPerMillion: number;
  known: boolean;
  source: string;
};

export type BudgetReservation = {
  reservationId: string;
  stage: CoordinatorStage;
  provider: AgentProvider;
  model: string;
  estimatedMaxCostUsd: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedImageTokens: number;
  imageCount: number;
  maxRetries?: number;
  createdAt: string;
};

export type BudgetReserveResult =
  | { ok: true; record: DesignRecord; reservation: BudgetReservation }
  | {
      ok: false;
      code: "budget_exhausted" | "live_not_authorized" | "pricing_unknown" | "provider_mismatch" | "invalid_budget";
      reason: string;
      remainingUsd: number;
      requiredUsd: number;
    };

export type ActualUsageReport = {
  tokensIn: number | null;
  tokensOut: number | null;
  reasoningTokens: number | null;
  imageCount?: number;
  retries?: number;
  elapsedMs?: number;
  toolCalls?: number;
  acceptedOperations?: number;
  rejectedOperations?: number;
  status: "completed" | "failed";
};

export function roundUsd(value: number): number {
  return Number(Math.max(0, value).toFixed(6));
}

export function estimateImageTokens(imageCount: number, detail: "low" | "high" = "high"): number {
  const count = Math.max(0, Math.floor(imageCount));
  return count * IMAGE_TOKEN_ESTIMATE[detail];
}

/**
 * Resolves configured pricing strictly from Studio's existing pricing modules.
 * Never fabricates production rates and never switches providers silently.
 */
export function resolveConfiguredPricing(provider: AgentProvider, model: string): PricingRates {
  if (provider === "mock") {
    return {
      provider: "mock",
      model,
      inputPerMillion: 0,
      outputPerMillion: 0,
      known: true,
      source: "mock-offline-adapter",
    };
  }
  if (provider === "gemini") {
    const rate = pricingForModel(model);
    return {
      provider: "gemini",
      model,
      inputPerMillion: rate.inputPerMillion,
      outputPerMillion: rate.outputPerMillion,
      known: rate.known,
      source: rate.known ? "src/lib/gemini/pricing.ts" : "unknown-gemini-model",
    };
  }
  // OpenAI drawing analysis reads pricing strictly from server environment configuration.
  const cfg = visionAnalysisConfig();
  if (cfg.provider === "openai" && cfg.enabled && cfg.pricing && cfg.model === model) {
    return {
      provider: "openai",
      model: cfg.model,
      inputPerMillion: cfg.pricing.inputPerMillion,
      outputPerMillion: cfg.pricing.outputPerMillion,
      known: true,
      source: "visionAnalysisConfig(env)",
    };
  }
  return {
    provider: "openai",
    model,
    inputPerMillion: 0,
    outputPerMillion: 0,
    known: false,
    source: "unconfigured-openai-pricing",
  };
}

export function estimateCallCostUsd(
  rates: Pick<PricingRates, "inputPerMillion" | "outputPerMillion">,
  usage: {
    inputTokens: number;
    outputTokens: number;
    reasoningTokens?: number;
    imageTokens?: number;
  },
): number {
  const totalIn = Math.max(0, usage.inputTokens) + Math.max(0, usage.imageTokens ?? 0);
  const totalOut = Math.max(0, usage.outputTokens) + Math.max(0, usage.reasoningTokens ?? 0);
  return roundUsd((totalIn * rates.inputPerMillion + totalOut * rates.outputPerMillion) / 1_000_000);
}

export function remainingBudgetUsd(record: DesignRecord): number {
  return roundUsd(record.usage.maxBudgetUsd - record.usage.spentUsd - record.usage.reservedUsd);
}

/**
 * Reserves estimated worst-case cost (including images, reasoning, and planned retries)
 * BEFORE issuing any provider request. Fails closed on unknown pricing, missing live
 * authorization, provider mismatch, or insufficient remaining budget.
 */
export function reserveBudget(
  record: DesignRecord,
  request: {
    stage: CoordinatorStage;
    provider: AgentProvider;
    model: string;
    expectedProvider?: AgentProvider;
    estimatedInputTokens: number;
    estimatedOutputTokens: number;
    estimatedReasoningTokens?: number;
    imageCount?: number;
    imageDetail?: "low" | "high";
    maxRetries?: number;
    ratesOverride?: PricingRates;
  },
): BudgetReserveResult {
  if (request.expectedProvider && request.provider !== request.expectedProvider) {
    return {
      ok: false,
      code: "provider_mismatch",
      reason: `Refused silent provider switch from "${request.expectedProvider}" to "${request.provider}".`,
      remainingUsd: remainingBudgetUsd(record),
      requiredUsd: 0,
    };
  }
  if (request.provider !== "mock" && !record.usage.liveExecutionAuthorized) {
    return {
      ok: false,
      code: "live_not_authorized",
      reason: "Paid API execution requires explicit user authorization for this session.",
      remainingUsd: remainingBudgetUsd(record),
      requiredUsd: 0,
    };
  }
  if (record.usage.maxBudgetUsd > DEFAULT_SESSION_BUDGET_USD || record.usage.maxBudgetUsd <= 0) {
    return {
      ok: false,
      code: "invalid_budget",
      reason: `Session budget must be between $0.01 and $${DEFAULT_SESSION_BUDGET_USD.toFixed(2)}.`,
      remainingUsd: 0,
      requiredUsd: 0,
    };
  }

  const rates = request.ratesOverride ?? resolveConfiguredPricing(request.provider, request.model);
  if (request.provider !== "mock" && !rates.known) {
    return {
      ok: false,
      code: "pricing_unknown",
      reason: `Cannot reserve paid call: pricing is not configured/verified for ${request.provider}/${request.model}.`,
      remainingUsd: remainingBudgetUsd(record),
      requiredUsd: 0,
    };
  }

  const imageCount = Math.max(0, request.imageCount ?? 0);
  const imageTokens = estimateImageTokens(imageCount, request.imageDetail ?? "high");
  const attempts = 1 + Math.max(0, Math.floor(request.maxRetries ?? 0));
  const perAttemptCost = estimateCallCostUsd(rates, {
    inputTokens: request.estimatedInputTokens,
    outputTokens: request.estimatedOutputTokens,
    reasoningTokens: request.estimatedReasoningTokens ?? 0,
    imageTokens,
  });
  const requiredUsd = roundUsd(perAttemptCost * attempts);
  const remaining = remainingBudgetUsd(record);

  if (requiredUsd > remaining + 1e-9) {
    return {
      ok: false,
      code: "budget_exhausted",
      reason: `Remaining budget ($${remaining.toFixed(4)}) cannot cover planned ${request.stage} operation ($${requiredUsd.toFixed(4)} across ${attempts} attempt${attempts === 1 ? "" : "s"}).`,
      remainingUsd: remaining,
      requiredUsd,
    };
  }

  const reservationId = `res-${randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const reservation: BudgetReservation = {
    reservationId,
    stage: request.stage,
    provider: request.provider as StageUsageEntry["provider"],
    model: request.model,
    estimatedMaxCostUsd: requiredUsd,
    estimatedInputTokens: Math.max(0, Math.floor(request.estimatedInputTokens)),
    estimatedOutputTokens: Math.max(0, Math.floor(request.estimatedOutputTokens)),
    estimatedImageTokens: imageTokens,
    imageCount,
    maxRetries: Math.max(0, Math.floor(request.maxRetries ?? 0)),
    createdAt: now,
  };

  const entry: StageUsageEntry = {
    id: reservationId,
    stage: request.stage,
    provider: request.provider as StageUsageEntry["provider"],
    model: request.model,
    tokensIn: 0,
    tokensOut: 0,
    reasoningTokens: 0,
    imageCount,
    estimatedImageTokens: imageTokens,
    estimatedCostUsd: requiredUsd,
    retries: 0,
    elapsedMs: 0,
    toolCalls: 0,
    acceptedOperations: 0,
    rejectedOperations: 0,
    billable: request.provider !== "mock",
    status: "reserved",
    recordedAt: now,
  };

  const next = updateDesignRecord(record, (draft) => {
    draft.usage.reservedUsd = roundUsd(draft.usage.reservedUsd + requiredUsd);
    draft.usage.entries.push(entry);
    return draft;
  });
  return { ok: true, record: next, reservation };
}

/**
 * Reconciles a completed or failed reservation against actual reported token usage.
 * If a billable call fails or omits usage, the conservative reserved estimate is retained
 * so budget cannot be bypassed by missing usage metadata.
 */
export function settleBudget(
  record: DesignRecord,
  reservation: BudgetReservation,
  actual: ActualUsageReport,
  ratesOverride?: PricingRates,
): DesignRecord {
  const rates = ratesOverride ?? resolveConfiguredPricing(reservation.provider, reservation.model);
  const hasReportedTokens = actual.tokensIn !== null || actual.tokensOut !== null || actual.reasoningTokens !== null;
  const tokensIn = Math.max(0, actual.tokensIn ?? 0);
  const tokensOut = Math.max(0, actual.tokensOut ?? 0);
  const reasoningTokens = Math.max(0, actual.reasoningTokens ?? 0);
  const imageCount = actual.imageCount ?? reservation.imageCount;
  const estimatedImageTokens = estimateImageTokens(imageCount, "high");

  let settledCostUsd = reservation.estimatedMaxCostUsd;
  if (reservation.provider === "mock") {
    settledCostUsd = 0;
  } else if (hasReportedTokens && rates.known) {
    // Do NOT double-add image tokens if provider already reported prompt/input tokens (which include images).
    const computed = reservation.provider === "openai"
      ? estimateVisionCost(
          { inputPerMillion: rates.inputPerMillion, outputPerMillion: rates.outputPerMillion },
          { tokensIn, tokensOut, thinkingTokens: reasoningTokens },
        )
      : estimateCallCostUsd(rates, { inputTokens: tokensIn, outputTokens: tokensOut, reasoningTokens });
    settledCostUsd = computed ?? reservation.estimatedMaxCostUsd;
  }
  // A reservation is the maximum amount authorised for one call: actual reported usage is
  // settled up to that ceiling so the database ledger can enforce a hard per-session cap.
  settledCostUsd = Math.min(settledCostUsd, reservation.estimatedMaxCostUsd);

  return updateDesignRecord(record, (draft) => {
    const entry = draft.usage.entries.find((e) => e.id === reservation.reservationId);
    const reservedBefore = entry?.status === "reserved" ? entry.estimatedCostUsd : reservation.estimatedMaxCostUsd;
    draft.usage.reservedUsd = roundUsd(draft.usage.reservedUsd - reservedBefore);
    draft.usage.spentUsd = roundUsd(draft.usage.spentUsd + settledCostUsd);
    draft.usage.totalTokensIn += tokensIn;
    draft.usage.totalTokensOut += tokensOut;
    draft.usage.totalReasoningTokens += reasoningTokens;
    draft.usage.totalImages += imageCount;

    if (entry) {
      entry.tokensIn = tokensIn;
      entry.tokensOut = tokensOut;
      entry.reasoningTokens = reasoningTokens;
      entry.imageCount = imageCount;
      entry.estimatedImageTokens = estimatedImageTokens;
      entry.estimatedCostUsd = settledCostUsd;
      entry.retries = Math.max(0, actual.retries ?? 0);
      entry.elapsedMs = Math.max(0, actual.elapsedMs ?? 0);
      entry.toolCalls = Math.max(0, actual.toolCalls ?? 0);
      entry.acceptedOperations = Math.max(0, actual.acceptedOperations ?? 0);
      entry.rejectedOperations = Math.max(0, actual.rejectedOperations ?? 0);
      entry.status = actual.status;
    }
    return draft;
  });
}

/** Releases a reservation ONLY when the call was confirmed never dispatched to the provider. */
export function releaseBudget(record: DesignRecord, reservation: BudgetReservation): DesignRecord {
  return updateDesignRecord(record, (draft) => {
    const entry = draft.usage.entries.find((e) => e.id === reservation.reservationId);
    if (!entry || entry.status !== "reserved") return draft;
    draft.usage.reservedUsd = roundUsd(draft.usage.reservedUsd - entry.estimatedCostUsd);
    entry.estimatedCostUsd = 0;
    entry.status = "released";
    entry.billable = false;
    return draft;
  });
}

export type CostReport = {
  recordId: string;
  measurementKind: "mock_only" | "mixed" | "live_measured";
  maxBudgetUsd: number;
  spentUsd: number;
  reservedUsd: number;
  remainingUsd: number;
  threeSessionProjectedUsd: number;
  withinElevenDollarEnvelope: boolean;
  totals: {
    tokensIn: number;
    tokensOut: number;
    reasoningTokens: number;
    images: number;
    retries: number;
    elapsedMs: number;
    toolCalls: number;
    acceptedOperations: number;
    rejectedOperations: number;
  };
  byStage: Record<string, {
    calls: number;
    tokensIn: number;
    tokensOut: number;
    reasoningTokens: number;
    images: number;
    estimatedCostUsd: number;
    elapsedMs: number;
    toolCalls: number;
    acceptedOperations: number;
    rejectedOperations: number;
  }>;
  disclaimer: string;
};

export function buildCostReport(record: DesignRecord): CostReport {
  const entries = record.usage.entries.filter((e) => e.status !== "released");
  const hasLive = entries.some((e) => e.billable && e.provider !== "mock");
  const hasMock = entries.some((e) => e.provider === "mock");
  const measurementKind = hasLive && hasMock ? "mixed" : hasLive ? "live_measured" : "mock_only";

  const byStage: CostReport["byStage"] = {};
  let retries = 0;
  let elapsedMs = 0;
  let toolCalls = 0;
  let acceptedOperations = 0;
  let rejectedOperations = 0;

  for (const e of entries) {
    retries += e.retries;
    elapsedMs += e.elapsedMs;
    toolCalls += e.toolCalls;
    acceptedOperations += e.acceptedOperations;
    rejectedOperations += e.rejectedOperations;
    const bucket = (byStage[e.stage] ??= {
      calls: 0,
      tokensIn: 0,
      tokensOut: 0,
      reasoningTokens: 0,
      images: 0,
      estimatedCostUsd: 0,
      elapsedMs: 0,
      toolCalls: 0,
      acceptedOperations: 0,
      rejectedOperations: 0,
    });
    bucket.calls += 1;
    bucket.tokensIn += e.tokensIn;
    bucket.tokensOut += e.tokensOut;
    bucket.reasoningTokens += e.reasoningTokens;
    bucket.images += e.imageCount;
    bucket.estimatedCostUsd = roundUsd(bucket.estimatedCostUsd + e.estimatedCostUsd);
    bucket.elapsedMs += e.elapsedMs;
    bucket.toolCalls += e.toolCalls;
    bucket.acceptedOperations += e.acceptedOperations;
    bucket.rejectedOperations += e.rejectedOperations;
  }

  const threeSessionProjectedUsd = roundUsd(record.usage.spentUsd * 3);
  return {
    recordId: record.recordId,
    measurementKind,
    maxBudgetUsd: record.usage.maxBudgetUsd,
    spentUsd: record.usage.spentUsd,
    reservedUsd: record.usage.reservedUsd,
    remainingUsd: remainingBudgetUsd(record),
    threeSessionProjectedUsd,
    withinElevenDollarEnvelope: threeSessionProjectedUsd <= THREE_SESSION_ENVELOPE_USD && record.usage.spentUsd <= DEFAULT_SESSION_BUDGET_USD,
    totals: {
      tokensIn: record.usage.totalTokensIn,
      tokensOut: record.usage.totalTokensOut,
      reasoningTokens: record.usage.totalReasoningTokens,
      images: record.usage.totalImages,
      retries,
      elapsedMs,
      toolCalls,
      acceptedOperations,
      rejectedOperations,
    },
    byStage,
    disclaimer:
      measurementKind === "live_measured"
        ? "Estimated from reported provider usage and configured token rates. Reconcile against provider billing invoices."
        : "Includes mocked/offline execution. This does NOT prove the $3.00 live budget target has been achieved.",
  };
}
