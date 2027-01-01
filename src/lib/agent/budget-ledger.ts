import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { resolveConfiguredPricing, roundUsd, type BudgetReservation } from "./budget";
import type { ActualUsageReport } from "./budget";

const BudgetRpcSchema = z.object({
  ok: z.boolean(),
  code: z.string().max(80).optional(),
  reason: z.string().max(600).optional(),
  duplicate: z.boolean().optional(),
  reservationId: z.string().max(120).optional(),
  status: z.string().max(40).optional(),
  reservedUsd: z.coerce.number().nonnegative().optional(),
  spentUsd: z.coerce.number().nonnegative().optional(),
  heldUsd: z.coerce.number().nonnegative().optional(),
  remainingUsd: z.coerce.number().optional(),
  maxBudgetUsd: z.coerce.number().optional(),
  requiredUsd: z.coerce.number().optional(),
  recordId: z.string().max(120).optional(),
  liveAuthorizedSessions: z.coerce.number().int().nonnegative().optional(),
  version: z.coerce.number().int().optional(),
});

export type BudgetRpcResult = z.infer<typeof BudgetRpcSchema>;

export type DatabaseBudgetSummary = {
  maxBudgetUsd: number;
  spentUsd: number;
  reservedUsd: number;
  remainingUsd: number;
  liveAuthorized: boolean;
  entries: number;
  lastErrorCode?: string;
};

async function rpc(supabase: Pick<SupabaseClient, "rpc">, name: string, args: Record<string, unknown>): Promise<BudgetRpcResult> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) return { ok: false, code: "storage_unavailable", reason: "The budget ledger is not available." };
  const parsed = BudgetRpcSchema.safeParse(data ?? {});
  if (!parsed.success) return { ok: false, code: "storage_unavailable", reason: "The budget ledger returned an unreadable response." };
  return parsed.data;
}

/** Explicitly authorises one live evaluation session (max $3.00, max three per user). */
export async function authorizeAgentBudgetSession(
  supabase: Pick<SupabaseClient, "rpc">,
  recordId: string,
  maxBudgetUsd = 3.0,
): Promise<BudgetRpcResult> {
  if (maxBudgetUsd <= 0 || maxBudgetUsd > 3.0) {
    return { ok: false, code: "invalid_budget", reason: "Session budget must be between $0.01 and $3.00." };
  }
  return rpc(supabase, "authorize_agent_budget_session", {
    p_record_id: recordId,
    p_max_budget_usd: roundUsd(maxBudgetUsd),
  });
}

/** Atomically reserves worst-case USD in Postgres before a provider call is dispatched. */
export async function reserveDatabaseBudget(
  supabase: Pick<SupabaseClient, "rpc">,
  input: {
    recordId: string;
    reservationId: string;
    idempotencyKey: string;
    stage: string;
    provider: "gemini" | "openai" | "anthropic" | "openrouter" | "mock";
    model: string;
    reservedUsd: number;
    estimatedInputTokens: number;
    estimatedOutputTokens: number;
    estimatedImageTokens: number;
    imageCount: number;
    maxRetries: number;
    billable: boolean;
  },
): Promise<BudgetRpcResult> {
  return rpc(supabase, "reserve_agent_budget", {
    p_record_id: input.recordId,
    p_reservation_id: input.reservationId,
    p_idempotency_key: input.idempotencyKey,
    p_stage: input.stage,
    p_provider: input.provider,
    p_model: input.model,
    p_reserved_usd: roundUsd(input.reservedUsd),
    p_estimated_input_tokens: Math.max(0, Math.floor(input.estimatedInputTokens)),
    p_estimated_output_tokens: Math.max(0, Math.floor(input.estimatedOutputTokens)),
    p_estimated_image_tokens: Math.max(0, Math.floor(input.estimatedImageTokens)),
    p_image_count: Math.max(0, Math.floor(input.imageCount)),
    p_max_retries: Math.max(0, Math.min(5, Math.floor(input.maxRetries))),
    p_billable: input.billable,
  });
}

/** Settles, fails, or releases a reservation. The database rejects overspend. */
export async function settleDatabaseBudget(
  supabase: Pick<SupabaseClient, "rpc">,
  input: {
    reservationId: string;
    outcome: "completed" | "failed" | "released";
    spentUsd: number;
    tokensIn?: number | null;
    tokensOut?: number | null;
    reasoningTokens?: number | null;
    imageCount?: number;
    retries?: number;
    elapsedMs?: number;
    toolCalls?: number;
    acceptedOperations?: number;
    rejectedOperations?: number;
    errorCode?: string | null;
  },
): Promise<BudgetRpcResult> {
  return rpc(supabase, "settle_agent_budget", {
    p_reservation_id: input.reservationId,
    p_outcome: input.outcome,
    p_spent_usd: roundUsd(input.spentUsd),
    p_tokens_in: input.tokensIn ?? null,
    p_tokens_out: input.tokensOut ?? null,
    p_reasoning_tokens: input.reasoningTokens ?? null,
    p_image_count: Math.max(0, Math.floor(input.imageCount ?? 0)),
    p_retries: Math.max(0, Math.floor(input.retries ?? 0)),
    p_elapsed_ms: Math.max(0, Math.floor(input.elapsedMs ?? 0)),
    p_tool_calls: Math.max(0, Math.floor(input.toolCalls ?? 0)),
    p_accepted_operations: Math.max(0, Math.floor(input.acceptedOperations ?? 0)),
    p_rejected_operations: Math.max(0, Math.floor(input.rejectedOperations ?? 0)),
    p_error_code: input.errorCode ? input.errorCode.slice(0, 80) : null,
  });
}

/** Read-only budget state derived from the authoritative ledger rows (RLS owner-scoped). */
export async function loadDatabaseBudgetSummary(
  supabase: Pick<SupabaseClient, "from">,
  recordId: string,
  ownerId: string,
): Promise<DatabaseBudgetSummary | null> {
  const [sessionResult, ledgerResult] = await Promise.all([
    supabase.from("agent_budget_sessions").select("max_budget_usd,live_authorized")
      .eq("record_id", recordId).eq("user_id", ownerId).maybeSingle(),
    supabase.from("agent_budget_ledger").select("status,reserved_usd,spent_usd,error_code")
      .eq("record_id", recordId).eq("user_id", ownerId).limit(500),
  ]);
  if (sessionResult.error || ledgerResult.error) return null;
  const maxBudgetUsd = sessionResult.data ? Number(sessionResult.data.max_budget_usd) : 3.0;
  const rows = ledgerResult.data ?? [];
  const spentUsd = roundUsd(rows.reduce((sum, row) => sum + Number(row.spent_usd ?? 0), 0));
  const reservedUsd = roundUsd(rows.filter((row) => row.status === "reserved").reduce((sum, row) => sum + Number(row.reserved_usd ?? 0), 0));
  const lastError = [...rows].reverse().find((row) => typeof row.error_code === "string" && row.error_code.length);
  return {
    maxBudgetUsd: roundUsd(maxBudgetUsd),
    spentUsd,
    reservedUsd,
    remainingUsd: roundUsd(Math.max(0, maxBudgetUsd - spentUsd - reservedUsd)),
    liveAuthorized: Boolean(sessionResult.data?.live_authorized),
    entries: rows.length,
    ...(lastError ? { lastErrorCode: String(lastError.error_code) } : {}),
  };
}

/**
 * Coordinator hooks: every reservation is written to the database first, and every settlement
 * is confirmed there before the run continues. A database rejection stops the run safely.
 */
export function createDatabaseBudgetLedger(supabase: Pick<SupabaseClient, "rpc">): {
  reserve(input: { recordId: string; reservation: BudgetReservation; idempotencyKey: string }): Promise<{ ok: true } | { ok: false; code: string; reason: string }>;
  settle(input: { recordId: string; reservation: BudgetReservation; settledCostUsd: number; actual: ActualUsageReport; outcome: "completed" | "failed" | "released" }): Promise<{ ok: true } | { ok: false; code: string; reason: string }>;
} {
  return {
    async reserve({ recordId, reservation, idempotencyKey }) {
      const result = await reserveDatabaseBudget(supabase, {
        recordId,
        reservationId: reservation.reservationId,
        idempotencyKey,
        stage: reservation.stage,
        provider: reservation.provider,
        model: reservation.model,
        reservedUsd: reservation.estimatedMaxCostUsd,
        estimatedInputTokens: reservation.estimatedInputTokens,
        estimatedOutputTokens: reservation.estimatedOutputTokens,
        estimatedImageTokens: reservation.estimatedImageTokens,
        imageCount: reservation.imageCount,
        maxRetries: Math.max(0, (reservation as BudgetReservation & { maxRetries?: number }).maxRetries ?? 0),
        billable: reservation.provider !== "mock",
      });
      if (!result.ok) return { ok: false, code: result.code ?? "budget_exhausted", reason: result.reason ?? "The budget ledger rejected this reservation." };
      return { ok: true };
    },
    async settle({ recordId, reservation, settledCostUsd, actual, outcome }) {
      const result = await settleDatabaseBudget(supabase, {
        reservationId: reservation.reservationId,
        outcome,
        spentUsd: settledCostUsd,
        tokensIn: actual.tokensIn,
        tokensOut: actual.tokensOut,
        reasoningTokens: actual.reasoningTokens,
        imageCount: actual.imageCount ?? reservation.imageCount,
        retries: actual.retries ?? 0,
        elapsedMs: actual.elapsedMs ?? 0,
        toolCalls: actual.toolCalls ?? 0,
        acceptedOperations: actual.acceptedOperations ?? 0,
        rejectedOperations: actual.rejectedOperations ?? 0,
        errorCode: outcome === "failed" ? "provider_error" : null,
      });
      void recordId;
      if (!result.ok) return { ok: false, code: result.code ?? "budget_ledger_error", reason: result.reason ?? "The budget settlement was not confirmed." };
      return { ok: true };
    },
  };
}

/** Reports configured pricing source without inventing rates. */
export function describeProviderPricing(provider: "gemini" | "openai" | "mock", model: string) {
  return resolveConfiguredPricing(provider, model);
}
