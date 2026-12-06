import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { generateJson, generateWithTools } from "@/lib/gemini/provider";
import { AiError } from "@/lib/gemini/policy";
import { ARCHITECTURAL_TOOL_DECLARATIONS } from "@/lib/vision/tools";

const schema = z.object({ summary: z.string().max(150) });
const input = {
  apiKey: "studio-k-test-only", model: "gemini-3.5-flash-lite", system: "Describe the studio drawing.",
  parts: [{ text: "Drawing instructions" }, { inlineData: { mimeType: "image/png", data: "AAAA" } }],
  schema, maxOutputTokens: 200, signal: new AbortController().signal,
};

afterEach(() => vi.unstubAllGlobals());

describe("Gemini SDK adapter", () => {
  it("sends the actual construction-plan fields in its tool declaration", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      candidates: [{ content: { role: "model", parts: [{ text: "Ready." }] }, finishReason: "STOP" }],
    }));
    vi.stubGlobal("fetch", fetch);
    await generateWithTools({
      apiKey: input.apiKey, model: input.model, system: input.system, parts: input.parts,
      declarations: ARCHITECTURAL_TOOL_DECLARATIONS, onToolCall: vi.fn(), maxOutputTokens: 200, signal: input.signal,
      runProviderCall: (_turn, send) => send(),
    });
    const body = JSON.parse(String(fetch.mock.calls[0][1]?.body));
    const declaration = body.tools[0].functionDeclarations.find((entry: { name: string }) => entry.name === "create_architectural_program");
    expect(declaration.parametersJsonSchema.properties.plan.properties).toHaveProperty("levels");
  });

  it("does not present text preceding an unfinished tool call as a final answer", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      candidates: [{ content: { role: "model", parts: [{ text: "I will inspect it." }, { functionCall: { name: "inspect", args: {} } }] }, finishReason: "STOP" }],
    }));
    vi.stubGlobal("fetch", fetch);
    const dispatch = vi.fn().mockReturnValue({ ok: true });
    const response = await generateWithTools({
      apiKey: input.apiKey, model: input.model, system: input.system, parts: input.parts,
      declarations: [], onToolCall: dispatch, maxTurns: 1, maxOutputTokens: 200, signal: input.signal,
      runProviderCall: (_turn, send) => send(),
    });
    expect(dispatch).toHaveBeenCalledOnce();
    expect(response.summary).toBe("");
  });

  it("rejects an excessive tool-call batch before executing it", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      candidates: [{ content: { role: "model", parts: Array.from({ length: 17 }, () => ({ functionCall: { name: "inspect", args: {} } })) }, finishReason: "STOP" }],
    }));
    vi.stubGlobal("fetch", fetch);
    const dispatch = vi.fn();
    await expect(generateWithTools({
      apiKey: input.apiKey, model: input.model, system: input.system, parts: input.parts,
      declarations: [], onToolCall: dispatch, maxOutputTokens: 200, signal: input.signal,
      runProviderCall: (_turn, send) => send(),
    })).rejects.toMatchObject({ code: "invalid_output" });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("requires a reservation around every tool-loop provider call and stops when quota is denied", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "inspect", args: {} } }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 6, thoughtsTokenCount: 4 },
    }));
    vi.stubGlobal("fetch", fetch);
    const reserved: number[] = [];
    const tool = vi.fn().mockReturnValue({ ok: true });
    const result = generateWithTools({
      apiKey: input.apiKey, model: input.model, system: input.system, parts: input.parts,
      declarations: [], onToolCall: tool, maxOutputTokens: 200, signal: input.signal,
      runProviderCall: async (turn, send) => {
        reserved.push(turn);
        if (turn === 1) throw new AiError("budget_session", "Limit reached.");
        return send();
      },
    });
    await expect(result).rejects.toMatchObject({ code: "budget_session" });
    expect(reserved).toEqual([0, 1]);
    expect(fetch).toHaveBeenCalledOnce();
    expect(tool).toHaveBeenCalledOnce();
  });

  it("sends labelled multimodal structured output through the SDK and parses token usage", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      candidates: [{ content: { role: "model", parts: [{ text: "{\"summary\":\"Studio plan\"}" }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 6, thoughtsTokenCount: 4 },
    }));
    vi.stubGlobal("fetch", fetch);
    await expect(generateJson(input)).resolves.toEqual({ data: { summary: "Studio plan" }, tokensIn: 12, tokensOut: 6, thinkingTokens: 4, model: "gemini-3.5-flash-lite" });
    expect(fetch).toHaveBeenCalledOnce();
    expect(String(fetch.mock.calls[0][0])).toContain("models/gemini-3.5-flash-lite:generateContent");
    const init = fetch.mock.calls[0][1];
    expect(JSON.parse(String(init?.body))).toMatchObject({
      contents: [{ role: "user", parts: input.parts }],
      generationConfig: { responseMimeType: "application/json", responseJsonSchema: { type: "object" }, maxOutputTokens: 200 },
    });
  });

  it("honours the HTTP Retry-After header without automatically retrying quota failures", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      error: { message: "Provider detail", status: "RESOURCE_EXHAUSTED", code: 429 },
    }, { status: 429, headers: { "Retry-After": "31" } }));
    vi.stubGlobal("fetch", fetch);
    await expect(generateJson(input)).rejects.toMatchObject({ code: "rate_limited", retryAfter: 31, retryable: false });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("retries an overloaded (503) request once after a pause, and reports a second 503 as unavailable", async () => {
    vi.useFakeTimers();
    try {
      const overloaded = () => Response.json({ error: { message: "high demand", status: "UNAVAILABLE", code: 503 } }, { status: 503 });
      const ok = () => Response.json({ candidates: [{ content: { role: "model", parts: [{ text: "{\"summary\":\"Plan\"}" }] }, finishReason: "STOP" }] });
      const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(overloaded()).mockResolvedValueOnce(ok());
      vi.stubGlobal("fetch", fetch);
      const first = generateJson(input);
      await vi.advanceTimersByTimeAsync(5000);
      await expect(first).resolves.toMatchObject({ data: { summary: "Plan" } });
      expect(fetch).toHaveBeenCalledTimes(2);

      fetch.mockReset().mockResolvedValueOnce(overloaded()).mockResolvedValueOnce(overloaded());
      const second = expect(generateJson(input)).rejects.toMatchObject({ code: "provider_error", retryable: true });
      await vi.advanceTimersByTimeAsync(5000);
      await second;
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(fetch.mock.calls.every(([url]) => String(url).includes("generativelanguage.googleapis.com"))).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects malformed structured output and does not send an aborted request", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      candidates: [{ content: { role: "model", parts: [{ text: "{}" }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 6, thoughtsTokenCount: 4 },
    }));
    vi.stubGlobal("fetch", fetch);
    await expect(generateJson(input)).rejects.toMatchObject({ code: "invalid_output", usage: { tokensIn: 12, tokensOut: 6, thinkingTokens: 4 } });
    await expect(generateJson({ ...input, signal: AbortSignal.abort() })).rejects.toMatchObject({ code: "timeout", retryable: false });
    expect(fetch).toHaveBeenCalledOnce();
  });
});
