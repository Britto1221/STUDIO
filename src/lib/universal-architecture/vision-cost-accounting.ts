import type { SupabaseClient } from "@supabase/supabase-js";

export type VisionRequestStatus =
  | "reserved"
  | "executing"
  | "confirmed"
  | "failed_before_execution"
  | "uncertain"
  | "cancelled";

export interface ReserveVisionBudgetResult {
  granted: boolean;
  reason: string;
  requestId: string;
  reservedTotalUsd: number;
  confirmedTotalUsd: number;
  remainingBudgetUsd: number;
}

export interface TransitionVisionRequestResult {
  updated: boolean;
  reason: string;
  currentStatus: VisionRequestStatus | null;
}

/**
 * Generates a deterministic, recovery-safe request identifier from job and iteration.
 * Never uses random IDs so retries and serverless restarts preserve identity.
 */
export function buildVisionRequestId(jobId: string, iteration: number): string {
  const safeJob = jobId.trim();
  if (!safeJob) throw new Error("jobId is required to build a vision request ID.");
  if (!Number.isInteger(iteration) || iteration < 1 || iteration > 5) {
    throw new Error(`Invalid refinement iteration "${iteration}" (expected integer 1..5).`);
  }
  return `vision:${safeJob}:iter:${iteration}`;
}

export interface PersistentVisionAccountingAdapter {
  reserveBudget(input: {
    jobId: string;
    requestId: string;
    iteration: number;
    modelId: string;
    estimatedCostUsd: number;
  }): Promise<ReserveVisionBudgetResult>;
  transitionStatus(input: {
    requestId: string;
    nextStatus: Exclude<VisionRequestStatus, "reserved">;
    confirmedCostUsd?: number;
    usageJson?: Record<string, unknown>;
  }): Promise<TransitionVisionRequestResult>;
}

/**
 * Server-only adapter wrapping PostgreSQL-verified RPCs:
 * - public.reserve_vision_budget()
 * - public.transition_vision_request()
 *
 * Fails closed when Supabase RPC returns an error or empty result.
 * Does NOT enable paid vision by default.
 */
export function createPersistentVisionAccountingAdapter(
  supabase: SupabaseClient,
): PersistentVisionAccountingAdapter {
  return {
    async reserveBudget(input) {
      if (!Number.isFinite(input.estimatedCostUsd) || input.estimatedCostUsd < 0) {
        return {
          granted: false,
          reason: "invalid_estimate",
          requestId: input.requestId,
          reservedTotalUsd: 0,
          confirmedTotalUsd: 0,
          remainingBudgetUsd: 0,
        };
      }

      const { data, error } = await supabase.rpc("reserve_vision_budget", {
        p_job_id: input.jobId,
        p_request_id: input.requestId,
        p_iteration: input.iteration,
        p_model_id: input.modelId,
        p_estimated_cost_usd: input.estimatedCostUsd,
      });

      if (error || !Array.isArray(data) || data.length === 0) {
        return {
          granted: false,
          reason: error?.message ? `db_unavailable:${error.message}` : "db_unavailable",
          requestId: input.requestId,
          reservedTotalUsd: 0,
          confirmedTotalUsd: 0,
          remainingBudgetUsd: 0,
        };
      }

      const row = data[0] as {
        granted?: boolean;
        reason?: string;
        request_id?: string;
        reserved_total_usd?: number | string;
        confirmed_total_usd?: number | string;
        remaining_budget_usd?: number | string;
      };

      return {
        granted: row.granted === true,
        reason: String(row.reason ?? "unknown"),
        requestId: String(row.request_id ?? input.requestId),
        reservedTotalUsd: Number(row.reserved_total_usd ?? 0),
        confirmedTotalUsd: Number(row.confirmed_total_usd ?? 0),
        remainingBudgetUsd: Number(row.remaining_budget_usd ?? 0),
      };
    },

    async transitionStatus(input) {
      const { data, error } = await supabase.rpc("transition_vision_request", {
        p_request_id: input.requestId,
        p_next_status: input.nextStatus,
        p_confirmed_cost_usd: input.confirmedCostUsd ?? null,
        p_usage_json: input.usageJson ?? null,
      });

      if (error || !Array.isArray(data) || data.length === 0) {
        return {
          updated: false,
          reason: error?.message ? `db_unavailable:${error.message}` : "db_unavailable",
          currentStatus: null,
        };
      }

      const row = data[0] as {
        updated?: boolean;
        reason?: string;
        current_status?: VisionRequestStatus | null;
      };

      return {
        updated: row.updated === true,
        reason: String(row.reason ?? "unknown"),
        currentStatus: row.current_status ?? null,
      };
    },
  };
}

export interface GuardedVisionExecutionInput<TResult> {
  adapter: PersistentVisionAccountingAdapter;
  jobId: string;
  iteration: number;
  modelId: string;
  estimatedCostUsd: number;
  /** Explicit runtime authorisation gate; paid vision stays disabled when false/omitted. */
  authorized?: boolean;
  /** Provider execution callback (only invoked after reserve + executing succeed). */
  execute: () => Promise<{ result: TResult; confirmedCostUsd: number; usageJson?: Record<string, unknown> }>;
}

export interface GuardedVisionExecutionResult<TResult> {
  executed: boolean;
  status: VisionRequestStatus | "unauthorized" | "rejected";
  requestId: string;
  reason: string;
  result?: TResult;
}

/**
 * Single fail-closed boundary enforcing:
 *   authorized -> buildVisionRequestId -> reserveBudget -> executing -> provider -> confirmed | uncertain
 */
export async function executeGuardedVisionCritique<TResult>(
  input: GuardedVisionExecutionInput<TResult>,
): Promise<GuardedVisionExecutionResult<TResult>> {
  const requestId = buildVisionRequestId(input.jobId, input.iteration);

  if (input.authorized !== true) {
    return {
      executed: false,
      status: "unauthorized",
      requestId,
      reason: "vision_execution_not_authorized",
    };
  }

  const reservation = await input.adapter.reserveBudget({
    jobId: input.jobId,
    requestId,
    iteration: input.iteration,
    modelId: input.modelId,
    estimatedCostUsd: input.estimatedCostUsd,
  });
  if (!reservation.granted) {
    return {
      executed: false,
      status: "rejected",
      requestId,
      reason: reservation.reason,
    };
  }

  const toExec = await input.adapter.transitionStatus({
    requestId,
    nextStatus: "executing",
  });
  if (!toExec.updated) {
    return {
      executed: false,
      status: toExec.currentStatus ?? "rejected",
      requestId,
      reason: toExec.reason,
    };
  }

  try {
    const out = await input.execute();
    const toConf = await input.adapter.transitionStatus({
      requestId,
      nextStatus: "confirmed",
      confirmedCostUsd: out.confirmedCostUsd,
      usageJson: out.usageJson,
    });
    return {
      executed: true,
      status: toConf.currentStatus ?? "confirmed",
      requestId,
      reason: toConf.reason,
      result: out.result,
    };
  } catch (err) {
    // Provider may have executed and billed; retain reservation as uncertain.
    await input.adapter.transitionStatus({
      requestId,
      nextStatus: "uncertain",
    });
    return {
      executed: true,
      status: "uncertain",
      requestId,
      reason: err instanceof Error ? err.message : "provider_error_uncertain_billing",
    };
  }
}
