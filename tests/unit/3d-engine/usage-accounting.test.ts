import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  allocateCreditPurchaseFee,
  calculateUsageCharges,
  getPricingConfig,
  getUserUsageSummary,
  PRICING_CONFIG_VERSION,
  recordOpenRouterUsage,
} from "@/lib/openrouter/usage-accounting";

describe("OpenRouter AI Usage Accounting (16% Fee + 18% GST)", () => {
  it("computes total = real_cost * 1.16 * 1.18 accurately without fabricating missing cost", () => {
    const cfg = getPricingConfig();
    expect(cfg.version).toBe(PRICING_CONFIG_VERSION);

    const confirmed = calculateUsageCharges({
      inputTokens: 1200,
      outputTokens: 600,
      providerCostUsd: 0.01,
      costStatus: "confirmed",
    });
    expect(confirmed.realCostUsd).toBe(0.01);
    expect(confirmed.openrouterFeeUsd).toBe(0.0016);
    expect(confirmed.gstUsd).toBe(0.002088);
    expect(confirmed.totalUserCostUsd).toBe(0.013688);
    expect(confirmed.costStatus).toBe("confirmed");

    const fiveDollar = calculateUsageCharges({
      inputTokens: 10000,
      outputTokens: 5000,
      providerCostUsd: 5.0,
      costStatus: "confirmed",
    });
    expect(fiveDollar.realCostUsd).toBe(5);
    expect(fiveDollar.openrouterFeeUsd).toBe(0.8);
    expect(fiveDollar.gstUsd).toBe(1.044);
    expect(fiveDollar.totalUserCostUsd).toBe(6.844);

    const missing = calculateUsageCharges({
      inputTokens: 500,
      outputTokens: 200,
      providerCostUsd: null,
    });
    expect(missing.realCostUsd).toBeNull();
    expect(missing.totalUserCostUsd).toBeNull();
    expect(missing.costStatus).toBe("unavailable");
  });

  it("allocates actual credit-purchase transaction fees proportionally without double-counting", () => {
    const fee = allocateCreditPurchaseFee({
      consumedCostUsd: 2.5,
      creditPurchaseAmountUsd: 10.0,
      creditPurchaseFeeUsd: 0.8,
    });
    expect(fee).toBe(0.2);

    const charges = calculateUsageCharges({
      inputTokens: 1000,
      outputTokens: 500,
      providerCostUsd: 2.5,
      feeConfig: { actualTransactionFeeUsd: fee },
    });
    expect(charges.openrouterFeeUsd).toBe(0.2);
    expect(charges.gstUsd).toBe(0.486); // (2.5 + 0.2) * 0.18
    expect(charges.totalUserCostUsd).toBe(3.186);
  });

  it("deduplicates streaming/retry charges and reconciles pending, failed, and cancelled requests", async () => {
    const userId = "usage-test-user-1";
    await recordOpenRouterUsage(null, {
      requestId: "req-dedup-1",
      userId,
      conversationId: "convo-1",
      model: "Nemotron 3.5 Super VL",
      status: "completed",
      inputTokens: 1000,
      outputTokens: 500,
      providerCostUsd: 0.1,
      costStatus: "confirmed",
    });
    // Duplicate call with same requestId must not double-count
    await recordOpenRouterUsage(null, {
      requestId: "req-dedup-1",
      userId,
      conversationId: "convo-1",
      model: "Nemotron 3.5 Super VL",
      status: "completed",
      inputTokens: 1000,
      outputTokens: 500,
      providerCostUsd: 0.1,
      costStatus: "confirmed",
    });
    // Pending -> failed reconciliation
    await recordOpenRouterUsage(null, {
      requestId: "req-fail-1",
      userId,
      conversationId: "convo-1",
      model: "Nemotron 3.5 Super VL",
      status: "pending",
      inputTokens: 100,
      outputTokens: 0,
      providerCostUsd: null,
    });
    await recordOpenRouterUsage(null, {
      requestId: "req-fail-1",
      userId,
      conversationId: "convo-1",
      model: "Nemotron 3.5 Super VL",
      status: "failed",
      inputTokens: 150,
      outputTokens: 20,
      providerCostUsd: null,
    });
    // Cancelled request reconciliation
    await recordOpenRouterUsage(null, {
      requestId: "req-cancel-1",
      userId,
      conversationId: "convo-1",
      model: "Nemotron 3.5 Super VL",
      status: "cancelled",
      inputTokens: 200,
      outputTokens: 0,
      providerCostUsd: null,
    });

    const summary = await getUserUsageSummary(null, userId);
    expect(summary.summary.requestCount).toBe(3);
    expect(summary.summary.inputTokens).toBe(1350);
    expect(summary.summary.outputTokens).toBe(520);
    expect(summary.summary.confirmedRealCostUsd).toBe(0.1);
    expect(summary.summary.totalUserCostUsd).toBe(0.13688);
    expect(summary.summary.unavailableCostCount).toBe(1);
  });

  it("persists to and queries from Supabase RPC/table when supabase client is provided (multi-instance safe)", async () => {
    const rows = new Map<string, Record<string, unknown>>();
    const rpcMock = vi.fn(async (_fn: string, params: Record<string, unknown>) => {
      const reqId = String(params.p_request_id);
      const existing = rows.get(reqId);
      if (existing && existing.status === "completed" && existing.cost_status === "confirmed") {
        return { data: existing, error: null };
      }
      const row = {
        request_id: reqId,
        user_id: params.p_user_id,
        conversation_id: params.p_conversation_id,
        model: params.p_model,
        provider: params.p_provider,
        status: params.p_status,
        input_tokens: params.p_input_tokens,
        output_tokens: params.p_output_tokens,
        real_cost_usd: params.p_real_cost_usd,
        openrouter_fee_usd: params.p_openrouter_fee_usd,
        gst_usd: params.p_gst_usd,
        total_user_cost_usd: params.p_total_user_cost_usd,
        cost_status: params.p_cost_status,
        pricing_version: params.p_pricing_version,
        created_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
      };
      rows.set(reqId, row);
      return { data: row, error: null };
    });

    const limitMock = vi.fn(async () => ({ data: Array.from(rows.values()), error: null }));
    const orderMock = vi.fn(() => ({ limit: limitMock }));
    const eqMock = vi.fn(() => ({ order: orderMock }));
    const selectMock = vi.fn(() => ({ eq: eqMock }));
    const fromMock = vi.fn(() => ({ select: selectMock }));

    const mockSupabase = { rpc: rpcMock, from: fromMock } as unknown as SupabaseClient;

    await recordOpenRouterUsage(mockSupabase, {
      requestId: "db-req-1",
      userId: "user-db-1",
      conversationId: "conv-db-1",
      model: "Nemotron 3.5 Super VL",
      status: "completed",
      inputTokens: 400,
      outputTokens: 100,
      providerCostUsd: 0.05,
      costStatus: "confirmed",
    });

    const summary = await getUserUsageSummary(mockSupabase, "user-db-1");
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(fromMock).toHaveBeenCalledWith("ai_usage_records");
    expect(summary.summary.requestCount).toBe(1);
    expect(summary.summary.totalUserCostUsd).toBe(0.06844);
  });
});
