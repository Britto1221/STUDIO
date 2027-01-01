import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildVisionRequestId,
  createPersistentVisionAccountingAdapter,
  executeGuardedVisionCritique,
} from "@/lib/universal-architecture";

function mockSupabase(rpcImpl: ReturnType<typeof vi.fn>): SupabaseClient {
  return { rpc: rpcImpl } as unknown as SupabaseClient;
}

describe("Persistent Vision Cost Accounting Adapter", () => {
  it("builds deterministic, recovery-safe request IDs and rejects invalid iterations", () => {
    expect(buildVisionRequestId("job-123", 1)).toBe("vision:job-123:iter:1");
    expect(buildVisionRequestId("job-123", 5)).toBe("vision:job-123:iter:5");
    expect(() => buildVisionRequestId("", 1)).toThrow(/jobId/i);
    expect(() => buildVisionRequestId("job-123", 0)).toThrow(/iteration/i);
    expect(() => buildVisionRequestId("job-123", 6)).toThrow(/iteration/i);
  });

  it("reserves budget through reserve_vision_budget RPC and maps response fields", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [
        {
          granted: true,
          reason: "reserved",
          request_id: "vision:job-1:iter:1",
          reserved_total_usd: "0.030000",
          confirmed_total_usd: "0.000000",
          remaining_budget_usd: "0.020000",
        },
      ],
      error: null,
    });
    const adapter = createPersistentVisionAccountingAdapter(mockSupabase(rpc));
    const res = await adapter.reserveBudget({
      jobId: "job-1",
      requestId: "vision:job-1:iter:1",
      iteration: 1,
      modelId: "google/gemini-helium",
      estimatedCostUsd: 0.03,
    });

    expect(res.granted).toBe(true);
    expect(res.reason).toBe("reserved");
    expect(res.reservedTotalUsd).toBe(0.03);
    expect(res.remainingBudgetUsd).toBe(0.02);
    expect(rpc).toHaveBeenCalledWith("reserve_vision_budget", {
      p_job_id: "job-1",
      p_request_id: "vision:job-1:iter:1",
      p_iteration: 1,
      p_model_id: "google/gemini-helium",
      p_estimated_cost_usd: 0.03,
    });
  });

  it("fails closed when Supabase RPC errors or returns empty data", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "connection timeout" } });
    const adapter = createPersistentVisionAccountingAdapter(mockSupabase(rpc));

    const res = await adapter.reserveBudget({
      jobId: "job-1",
      requestId: "vision:job-1:iter:1",
      iteration: 1,
      modelId: "google/gemini-helium",
      estimatedCostUsd: 0.02,
    });
    expect(res.granted).toBe(false);
    expect(res.reason).toContain("db_unavailable");

    const tr = await adapter.transitionStatus({
      requestId: "vision:job-1:iter:1",
      nextStatus: "confirmed",
      confirmedCostUsd: 0.015,
    });
    expect(tr.updated).toBe(false);
    expect(tr.reason).toContain("db_unavailable");
  });

  it("transitions executing -> uncertain -> confirmed and surfaces confirmation_conflict", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: [{ updated: true, reason: "transitioned", current_status: "uncertain" }], error: null })
      .mockResolvedValueOnce({ data: [{ updated: true, reason: "transitioned", current_status: "confirmed" }], error: null })
      .mockResolvedValueOnce({ data: [{ updated: false, reason: "confirmation_conflict", current_status: "confirmed" }], error: null });

    const adapter = createPersistentVisionAccountingAdapter(mockSupabase(rpc));

    const u = await adapter.transitionStatus({ requestId: "vision:job-1:iter:1", nextStatus: "uncertain" });
    expect(u).toEqual({ updated: true, reason: "transitioned", currentStatus: "uncertain" });

    const c = await adapter.transitionStatus({
      requestId: "vision:job-1:iter:1",
      nextStatus: "confirmed",
      confirmedCostUsd: 0.02,
      usageJson: { totalTokens: 1500 },
    });
    expect(c).toEqual({ updated: true, reason: "transitioned", currentStatus: "confirmed" });

    const conflict = await adapter.transitionStatus({
      requestId: "vision:job-1:iter:1",
      nextStatus: "confirmed",
      confirmedCostUsd: 0.09,
    });
    expect(conflict).toEqual({ updated: false, reason: "confirmation_conflict", currentStatus: "confirmed" });
  });

  it("enforces authorized -> reserve -> executing -> provider -> confirmed / uncertain ordering", async () => {
    const order: string[] = [];
    const execute = vi.fn(async () => {
      order.push("provider");
      return { result: { score: 92 }, confirmedCostUsd: 0.018, usageJson: { totalTokens: 1400 } };
    });

    const adapter = {
      reserveBudget: vi.fn(async () => {
        order.push("reserve");
        return { granted: true, reason: "reserved", requestId: "vision:job-1:iter:1", reservedTotalUsd: 0.03, confirmedTotalUsd: 0, remainingBudgetUsd: 0.02 };
      }),
      transitionStatus: vi.fn(async ({ nextStatus }: { nextStatus: string }) => {
        order.push(nextStatus);
        return { updated: true, reason: "transitioned", currentStatus: nextStatus as "executing" | "confirmed" | "uncertain" };
      }),
    };

    // Unauthorized blocks BOTH reservation and provider execution
    const unauth = await executeGuardedVisionCritique({
      adapter,
      jobId: "job-1",
      iteration: 1,
      modelId: "google/gemini-helium",
      estimatedCostUsd: 0.03,
      execute,
    });
    expect(unauth.executed).toBe(false);
    expect(unauth.status).toBe("unauthorized");
    expect(adapter.reserveBudget).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();

    // Authorized follows strict order
    const ok = await executeGuardedVisionCritique({
      adapter,
      jobId: "job-1",
      iteration: 1,
      modelId: "google/gemini-helium",
      estimatedCostUsd: 0.03,
      authorized: true,
      execute,
    });
    expect(ok.executed).toBe(true);
    expect(ok.status).toBe("confirmed");
    expect(order).toEqual(["reserve", "executing", "provider", "confirmed"]);

    // Ambiguous provider error transitions to uncertain (never releases reservation)
    const failing = await executeGuardedVisionCritique({
      adapter,
      jobId: "job-1",
      iteration: 2,
      modelId: "google/gemini-helium",
      estimatedCostUsd: 0.03,
      authorized: true,
      execute: async () => {
        throw new Error("socket hang up");
      },
    });
    expect(failing.executed).toBe(true);
    expect(failing.status).toBe("uncertain");
    expect(order[order.length - 1]).toBe("uncertain");
  });
});
