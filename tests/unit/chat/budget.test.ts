import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { GenerateContentResponse } from "@google/genai";
import { aiConfig, PRIMARY_GEMINI_MODEL } from "@/lib/env";
import { budgetChatCall } from "@/lib/gemini/chat-budget";
import { pricingForModel } from "@/lib/gemini/pricing";

const config = { model: "test-model" };
const conversation = "00000000-0000-4000-8000-000000000001";
const id = "00000000-0000-4000-8000-000000000002";
const client = (rpc: ReturnType<typeof vi.fn>) => ({ rpc }) as unknown as SupabaseClient;

describe("chat provider accounting", () => {
  it("reserves before sending and records token usage and USD estimate", async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: { action: "call", requestId: id } }).mockResolvedValueOnce({ data: true });
    const send = vi.fn().mockResolvedValue({ usageMetadata: { promptTokenCount: 8, candidatesTokenCount: 3, thoughtsTokenCount: 11 } } as GenerateContentResponse);
    await budgetChatCall(client(rpc), { ...config, model: "gemini-2.5-flash" }, conversation, send, "stable-turn-key");
    expect(rpc.mock.calls[0][0]).toBe("reserve_chat_request");
    expect(rpc.mock.calls[0][1]).not.toHaveProperty("p_daily_limit");
    expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(send.mock.invocationCallOrder[0]);
    expect(rpc.mock.calls[1]).toMatchObject(["finish_vision_request", { p_id: id, p_tokens_in: 8, p_tokens_out: 3, p_thinking_tokens: 11 }]);
    expect(typeof (rpc.mock.calls[1][1] as { p_cost_usd?: unknown }).p_cost_usd).toBe("number");
  });

  it("never sends when duplicate suppression or metering denies the reservation", async () => {
    const send = vi.fn();
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: { action: "rate_limited", retryAfter: 30 } })
      .mockResolvedValueOnce({ error: {} });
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

  it("recovers from transient transport socket failures on reserve and finish without double-sending", async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ error: { message: "TypeError: fetch failed" } })
      .mockResolvedValueOnce({ data: { action: "call", requestId: id } })
      .mockResolvedValueOnce({ error: { message: "other side closed" } })
      .mockResolvedValueOnce({ data: true });
    const send = vi.fn().mockResolvedValue({ usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 2 } } as GenerateContentResponse);
    await expect(budgetChatCall(client(rpc), config, conversation, send, "retry-key")).resolves.toBeTruthy();
    expect(send).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledTimes(4);
    expect((rpc.mock.calls[0][1] as { p_attempt_id?: string }).p_attempt_id).toBeTruthy();
    expect((rpc.mock.calls[1][1] as { p_attempt_id?: string }).p_attempt_id).toBe((rpc.mock.calls[0][1] as { p_attempt_id?: string }).p_attempt_id);
    expect((rpc.mock.calls[2][1] as { p_idempotent?: boolean }).p_idempotent).toBeUndefined();
    expect((rpc.mock.calls[3][1] as { p_idempotent?: boolean }).p_idempotent).toBe(true);
  });
});

describe("production and testing AI model separation", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses Gemini Hydrogen as the primary production default and accurate rate entry", () => {
    vi.stubEnv("STUDIO_SYNTHETIC_E2E", "0");
    vi.stubEnv("GEMINI_API_KEY", "live-production-key");
    vi.stubEnv("GEMINI_MODEL", "");
    vi.stubEnv("GEMINI_LAYOUT_MODEL", "");
    expect(aiConfig()).toMatchObject({
      enabled: true,
      model: PRIMARY_GEMINI_MODEL,
      layoutModel: PRIMARY_GEMINI_MODEL,
    });
    expect(pricingForModel("gemini-4-hydrogen")).toEqual({ inputPerMillion: 1.5, outputPerMillion: 7.5, known: true });
  });

  it("blocks Luna and non-Gemini models outside the isolated local eval adapter", () => {
    vi.stubEnv("STUDIO_SYNTHETIC_E2E", "0");
    vi.stubEnv("GEMINI_API_KEY", "live-production-key");
    vi.stubEnv("GEMINI_MODEL", "gpt-6-luna");
    expect(aiConfig()).toMatchObject({ enabled: false });

    vi.stubEnv("GEMINI_MODEL", "gemini-4-hydrogen");
    vi.stubEnv("GEMINI_LAYOUT_MODEL", "gpt-6-luna");
    expect(aiConfig()).toMatchObject({ enabled: false });

    vi.stubEnv("GEMINI_API_KEY", "local-adapter-only");
    vi.stubEnv("GEMINI_MODEL", "gpt-6-luna");
    vi.stubEnv("GEMINI_LAYOUT_MODEL", "");
    expect(aiConfig()).toMatchObject({ enabled: true, model: "gpt-6-luna" });
  });
});
