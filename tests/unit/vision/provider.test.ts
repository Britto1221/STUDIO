import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { generateJson } from "@/lib/gemini/provider";

const schema = z.object({ summary: z.string().max(150) });
const input = {
  apiKey: "studio-k-test-only", model: "gemini-3.5-flash-lite", system: "Describe the studio drawing.",
  parts: [{ text: "Drawing instructions" }, { inlineData: { mimeType: "image/png", data: "AAAA" } }],
  schema, maxOutputTokens: 200, signal: new AbortController().signal,
};

afterEach(() => vi.unstubAllGlobals());

describe("Gemini SDK adapter", () => {
  it("sends labelled multimodal structured output through the SDK and parses token usage", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      candidates: [{ content: { role: "model", parts: [{ text: "{\"summary\":\"Studio plan\"}" }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 6 },
    }));
    vi.stubGlobal("fetch", fetch);
    await expect(generateJson(input)).resolves.toEqual({ data: { summary: "Studio plan" }, tokensIn: 12, tokensOut: 6 });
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

  it("rejects malformed structured output and does not send an aborted request", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      candidates: [{ content: { role: "model", parts: [{ text: "{}" }] }, finishReason: "STOP" }],
    }));
    vi.stubGlobal("fetch", fetch);
    await expect(generateJson(input)).rejects.toMatchObject({ code: "invalid_output" });
    await expect(generateJson({ ...input, signal: AbortSignal.abort() })).rejects.toMatchObject({ code: "timeout", retryable: false });
    expect(fetch).toHaveBeenCalledOnce();
  });
});
