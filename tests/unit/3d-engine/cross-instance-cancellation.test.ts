import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  abortActiveGeneration,
  hasRemoteAbortSignal,
  recordCrossInstanceAbort,
  registerActiveGeneration,
} from "@/features/librechat-integration/active-generations";
import {
  getUserUsageSummary,
  recordOpenRouterUsage,
} from "@/lib/openrouter/usage-accounting";

describe("Section 4 — Cross-Instance Generation Cancellation (Two Independent Clients + PGlite Postgres)", () => {
  let mockServer: { close: () => Promise<void> } | null = null;
  let supabaseUrl = "";
  const anonKey = "mock-publishable-key-for-local-tests";

  beforeAll(async () => {
    const { startMockSupabase } = await import("../../mock-supabase/server.mjs");
    const port = 49350 + Math.floor(Math.random() * 400);
    mockServer = await startMockSupabase({ port, host: "127.0.0.1", log: false });
    supabaseUrl = `http://127.0.0.1:${port}`;
  }, 30_000);

  afterAll(async () => {
    if (mockServer) {
      await mockServer.close();
    }
  });

  async function signInInstance(email: string, password: string) {
    const client = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const res = await client.auth.signInWithPassword({ email, password });
    if (res.error) throw res.error;
    return { client, userId: res.data.user.id };
  }

  it("propagates abort from Instance B to Instance A via Supabase, handles duplicates/unauthorized/unknowns, and reconciles usage once", async () => {
    const userAEmail = process.env.E2E_EMAIL ?? "studio@example.test";
    const userAPass = process.env.E2E_PASSWORD ?? "studio-k-test-pass";
    const instanceA = await signInInstance(userAEmail, userAPass);
    const instanceB = await signInInstance(userAEmail, userAPass);
    const userB = await signInInstance("other@example.test", "other-user-test-pass");

    const conversationId = "11111111-1111-4111-8111-111111111111";
    const streamStartedAt = new Date(Date.now() - 1000).toISOString();

    // Instance A registers active generation A1 and concurrent generation A2
    const genA1 = registerActiveGeneration(instanceA.userId, conversationId);
    const genA2 = registerActiveGeneration(instanceA.userId, conversationId);

    // Before abort, Instance A sees no remote abort signal
    expect(
      await hasRemoteAbortSignal(
        instanceA.client,
        instanceA.userId,
        conversationId,
        streamStartedAt,
        genA1.generationId,
      ),
    ).toBe(false);

    // Instance B receives /abort for genA1 (simulating a different server instance -> in-memory map on B does not have A1)
    const signaled = await recordCrossInstanceAbort(
      instanceB.client,
      conversationId,
      genA1.generationId,
    );
    expect(signaled).toBe(true);

    // Duplicate abort from Instance B is safe & idempotent
    const dupSignaled = await recordCrossInstanceAbort(
      instanceB.client,
      conversationId,
      genA1.generationId,
    );
    expect(dupSignaled).toBe(true);

    // Instance A detects the remote abort signal for genA1, but NOT for concurrent genA2
    expect(
      await hasRemoteAbortSignal(
        instanceA.client,
        instanceA.userId,
        conversationId,
        streamStartedAt,
        genA1.generationId,
      ),
    ).toBe(true);
    expect(
      await hasRemoteAbortSignal(
        instanceA.client,
        instanceA.userId,
        conversationId,
        streamStartedAt,
        genA2.generationId,
      ),
    ).toBe(false);

    // User B cannot see User A's abort signal (RLS isolation)
    expect(
      await hasRemoteAbortSignal(
        userB.client,
        instanceA.userId,
        conversationId,
        streamStartedAt,
        genA1.generationId,
      ),
    ).toBe(false);

    // Unknown request/generationId local abort returns false safely
    expect(
      abortActiveGeneration(instanceA.userId, conversationId, { generationId: "unknown-gen-id" }),
    ).toBe(false);

    // DB unavailability degrades gracefully to false without throwing
    expect(await recordCrossInstanceAbort(null, conversationId, genA1.generationId)).toBe(false);
    expect(
      await hasRemoteAbortSignal(null, instanceA.userId, conversationId, streamStartedAt),
    ).toBe(false);

    // Instance A cancels genA1 and reconciles usage exactly once as cancelled
    await recordOpenRouterUsage(instanceA.client, {
      requestId: "cross-abort-req-1",
      userId: instanceA.userId,
      conversationId,
      model: "Nemotron 3.5 Super VL",
      status: "cancelled",
      inputTokens: 180,
      outputTokens: 12,
      providerCostUsd: 0.002,
      costStatus: "confirmed",
    });
    await recordOpenRouterUsage(instanceB.client, {
      requestId: "cross-abort-req-1",
      userId: instanceA.userId,
      conversationId,
      model: "Nemotron 3.5 Super VL",
      status: "cancelled",
      inputTokens: 180,
      outputTokens: 12,
      providerCostUsd: 0.002,
      costStatus: "confirmed",
    });

    const summary = await getUserUsageSummary(instanceA.client, instanceA.userId);
    expect(summary.summary.requestCount).toBe(1);
    expect(summary.history[0].status).toBe("cancelled");

    genA1.release();
    genA2.release();
  }, 30_000);
});
