import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  getUserUsageSummary,
  recordOpenRouterUsage,
} from "@/lib/openrouter/usage-accounting";

describe("Phase 2 — Persistent AI Usage Accounting (Real PGlite Postgres + RLS + Multi-Instance)", () => {
  let mockServer: { close: () => Promise<void> } | null = null;
  let supabaseUrl = "";
  const anonKey = "mock-publishable-key-for-local-tests";

  beforeAll(async () => {
    const { startMockSupabase } = await import("../../mock-supabase/server.mjs");
    const port = 49250 + Math.floor(Math.random() * 400);
    mockServer = await startMockSupabase({ port, host: "127.0.0.1", log: false });
    supabaseUrl = `http://127.0.0.1:${port}`;
  }, 30_000);

  afterAll(async () => {
    if (mockServer) {
      await mockServer.close();
    }
  });

  async function signInClient(email: string, password: string) {
    const client = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const res = await client.auth.signInWithPassword({ email, password });
    if (res.error) throw res.error;
    return { client, userId: res.data.user.id };
  }

  it("enforces request_id uniqueness, reconciliation, restart survival, multi-instance safety, and RLS isolation", async () => {
    const userAEmail = process.env.E2E_EMAIL ?? "studio@example.test";
    const userAPass = process.env.E2E_PASSWORD ?? "studio-k-test-pass";
    const instA = await signInClient(userAEmail, userAPass);
    const instB = await signInClient(userAEmail, userAPass);
    const userB = await signInClient("other@example.test", "other-user-test-pass");

    // 1. Completed request on Instance A creates exactly 1 DB record
    const rec1 = await recordOpenRouterUsage(instA.client, {
      requestId: "pg-req-complete-1",
      userId: instA.userId,
      conversationId: "pg-conv-1",
      model: "Nemotron 3.5 Super VL",
      status: "completed",
      inputTokens: 1000,
      outputTokens: 500,
      providerCostUsd: 0.1,
      costStatus: "confirmed",
    });
    expect(rec1.totalUserCostUsd).toBe(0.13688);

    // 2. Duplicate/retry from Instance B must NOT double-charge
    const recDup = await recordOpenRouterUsage(instB.client, {
      requestId: "pg-req-complete-1",
      userId: instA.userId,
      conversationId: "pg-conv-1",
      model: "Nemotron 3.5 Super VL",
      status: "completed",
      inputTokens: 1000,
      outputTokens: 500,
      providerCostUsd: 0.1,
      costStatus: "confirmed",
    });
    expect(recDup.requestId).toBe("pg-req-complete-1");

    // 3. Pending -> Cancelled reconciliation updates existing row
    await recordOpenRouterUsage(instA.client, {
      requestId: "pg-req-cancel-1",
      userId: instA.userId,
      conversationId: "pg-conv-1",
      model: "Nemotron 3.5 Super VL",
      status: "pending",
      inputTokens: 120,
      outputTokens: 0,
      providerCostUsd: null,
    });
    await recordOpenRouterUsage(instB.client, {
      requestId: "pg-req-cancel-1",
      userId: instA.userId,
      conversationId: "pg-conv-1",
      model: "Nemotron 3.5 Super VL",
      status: "cancelled",
      inputTokens: 200,
      outputTokens: 40,
      providerCostUsd: 0.01,
      costStatus: "confirmed",
    });

    // 4. Failed request with missing cost is explicitly marked unavailable
    await recordOpenRouterUsage(instA.client, {
      requestId: "pg-req-fail-1",
      userId: instA.userId,
      conversationId: "pg-conv-1",
      model: "Nemotron 3.5 Super VL",
      status: "failed",
      inputTokens: 300,
      outputTokens: 0,
      providerCostUsd: null,
    });

    // 5. Simulate server restart with a brand new client
    const restartedInst = await signInClient(userAEmail, userAPass);
    const summaryA = await getUserUsageSummary(restartedInst.client, instA.userId);
    expect(summaryA.summary.requestCount).toBe(3);
    expect(summaryA.summary.inputTokens).toBe(1500);
    expect(summaryA.summary.outputTokens).toBe(540);
    expect(summaryA.summary.confirmedRealCostUsd).toBe(0.11);
    expect(summaryA.summary.unavailableCostCount).toBe(1);

    // 6. RLS & Ownership Isolation: User B cannot read User A's records or overwrite User A's requestId
    const userBRead = await userB.client.from("ai_usage_records").select("*").eq("user_id", instA.userId);
    expect(userBRead.data ?? []).toHaveLength(0);

    const userBRpc = await userB.client.rpc("upsert_ai_usage_record", {
      p_request_id: "pg-req-complete-1",
      p_user_id: userB.userId,
      p_conversation_id: "pg-conv-1",
      p_model: "Nemotron 3.5 Super VL",
      p_provider: "openrouter",
      p_status: "completed",
      p_input_tokens: 1,
      p_output_tokens: 1,
      p_real_cost_usd: 0,
      p_openrouter_fee_usd: 0,
      p_gst_usd: 0,
      p_total_user_cost_usd: 0,
      p_cost_status: "confirmed",
    });
    expect(userBRpc.error).not.toBeNull();
  }, 30_000);
});
