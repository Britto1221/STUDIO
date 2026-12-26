import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { POST as analyzePost } from "@/app/api/vision/analyze/route";
import { POST as resolvePost } from "@/app/api/vision/resolve/route";
import { POST as refinePost } from "@/app/api/vision/refine/route";
import { POST as verifyPost } from "@/app/api/vision/verify/route";
import { POST as editPost } from "@/app/api/vision/edit/route";
import { analyzeDrawingWithClaude } from "@/lib/claude/vision-analysis";
import { budgetClaudeCall } from "@/lib/gemini/chat-budget";
import { ClaudeProviderError } from "@/lib/claude/provider";

describe("Phase G.7 — All 5 Vision API routes & Claude semantic analysis", () => {
  it("exports POST handlers for all five Vision endpoints", () => {
    expect(typeof analyzePost).toBe("function");
    expect(typeof resolvePost).toBe("function");
    expect(typeof refinePost).toBe("function");
    expect(typeof verifyPost).toBe("function");
    expect(typeof editPost).toBe("function");
  });

  it("supports all three Claude models and compatible efforts in analyzeDrawingWithClaude", async () => {
    for (const cfg of [
      { modelId: "claude-opus-5-6" as const, effort: "high" as const },
      { modelId: "claude-sonnet-5-6" as const, effort: "medium" as const },
      { modelId: "claude-haiku-5-5" as const, effort: "low" as const },
    ]) {
      const res = await analyzeDrawingWithClaude({
        system: "Interpret architectural drawing",
        promptText: "Extract rooms",
        images: [{ mimeType: "image/png", data: "AA==" }],
        schema: z.object({ ok: z.boolean() }),
        sessionConfig: cfg,
        apiKey: "test-key",
        fetcher: async () =>
          new Response(
            JSON.stringify({
              id: `msg_${cfg.modelId}`,
              model: cfg.modelId,
              stop_reason: "end_turn",
              content: [{ type: "text", text: JSON.stringify({ ok: true }) }],
              usage: { input_tokens: 50, output_tokens: 10 },
            }),
            { status: 200 },
          ),
      });
      expect(res.config).toEqual(cfg);
      expect(res.data.ok).toBe(true);
    }
  });

  it("meters multi-pass Vision Claude calls through budgetClaudeCall and fails closed on errors", async () => {
    const rpc = vi.fn(async (name: string) => {
      if (name === "reserve_chat_request") {
        return { data: { action: "call", requestId: "00000000-0000-4000-8000-000000000002" }, error: null };
      }
      return { data: true, error: null };
    });
    const mockSb = { rpc } as unknown as Parameters<typeof budgetClaudeCall>[0];

    const res = await budgetClaudeCall(
      mockSb,
      { modelId: "claude-sonnet-5-6" },
      "vision-session-1",
      () =>
        analyzeDrawingWithClaude({
          system: "Layout pass",
          promptText: "Extract walls",
          images: [{ mimeType: "image/png", data: "AA==" }],
          schema: z.object({ walls: z.number() }),
          sessionConfig: { modelId: "claude-sonnet-5-6", effort: "medium" },
          apiKey: "test-key",
          fetcher: async () =>
            new Response(
              JSON.stringify({
                id: "msg_vis_budget",
                model: "claude-sonnet-5-6",
                stop_reason: "end_turn",
                content: [{ type: "text", text: JSON.stringify({ walls: 4 }) }],
                usage: { input_tokens: 120, output_tokens: 20 },
              }),
              { status: 200 },
            ),
        }),
    );

    expect(res.data.walls).toBe(4);
    expect(rpc).toHaveBeenCalledTimes(2);

    await expect(
      analyzeDrawingWithClaude({
        system: "Layout pass",
        promptText: "Extract walls",
        images: [{ mimeType: "image/png", data: "AA==" }],
        schema: z.object({ walls: z.number() }),
        apiKey: "test-key",
        fetcher: async () => new Response("Rate limit", { status: 429 }),
      }),
    ).rejects.toBeInstanceOf(ClaudeProviderError);
  });
});
