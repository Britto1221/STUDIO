import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { GenerateContentResponse } from "@google/genai";
import { budgetChatCall } from "@/lib/gemini/chat-budget";

const config = { model: "test-model", dailyLimit: 4, sessionLimit: 2 };
const conversation = "00000000-0000-4000-8000-000000000001";
const id = "00000000-0000-4000-8000-000000000002";
const client = (rpc: ReturnType<typeof vi.fn>) => ({ rpc }) as unknown as SupabaseClient;

describe("chat provider accounting", () => {
  it("reserves before sending and records token usage and USD estimate", async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: { action: "call", requestId: id } }).mockResolvedValueOnce({ data: true });
    const send = vi.fn().mockResolvedValue({ usageMetadata: { promptTokenCount: 8, candidatesTokenCount: 3, thoughtsTokenCount: 11 } } as GenerateContentResponse);
    await budgetChatCall(client(rpc), { ...config, model: "gemini-2.5-flash", dailyCostLimitUsd: 5, sessionCostLimitUsd: 1 }, conversation, send, "stable-turn-key");
    expect(rpc.mock.calls[0][0]).toBe("reserve_chat_request");
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_daily_cost_limit_usd: 5, p_session_cost_limit_usd: 1 });
    expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(send.mock.invocationCallOrder[0]);
    expect(rpc.mock.calls[1]).toMatchObject(["finish_vision_request", { p_id: id, p_tokens_in: 8, p_tokens_out: 3, p_thinking_tokens: 11 }]);
    expect(typeof (rpc.mock.calls[1][1] as { p_cost_usd?: unknown }).p_cost_usd).toBe("number");
  });

  it("never sends when quota or duplicate suppression denies the reservation", async () => {
    const send = vi.fn();
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: { action: "budget_session" } })
      .mockResolvedValueOnce({ data: { action: "rate_limited", retryAfter: 30 } })
      .mockResolvedValueOnce({ error: {} });
    await expect(budgetChatCall(client(rpc), config, conversation, send)).rejects.toMatchObject({ code: "budget_session" });
    await expect(budgetChatCall(client(rpc), config, conversation, send)).rejects.toMatchObject({ code: "rate_limited", retryAfter: 30 });
    await expect(budgetChatCall(client(rpc), config, conversation, send)).rejects.toMatchObject({ code: "provider_error" });
    expect(send).not.toHaveBeenCalled();
  });

  it("records a provider failure and refuses a response if accounting cannot be finished", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { action: "call", requestId: id } });
    rpc.mockResolvedValueOnce({ data: { action: "call", requestId: id } }).mockResolvedValueOnce({ data: true });
    await expect(budgetChatCall(client(rpc), config, conversation, async () => { throw new Error("offline"); })).rejects.toThrow("offline");
    expect(rpc.mock.calls[1][1]).toMatchObject({ p_response: null, p_error: "provider_error" });
    rpc.mockResolvedValueOnce({ data: { action: "call", requestId: id } }).mockResolvedValueOnce({ data: false });
    await expect(budgetChatCall(client(rpc), config, conversation, async () => ({}) as GenerateContentResponse)).rejects.toMatchObject({ code: "provider_error" });
  });
});
