import { describe, expect, it, vi } from "vitest";
import {
  CLAUDE_MODEL_REGISTRY,
  DEFAULT_CLAUDE_CONFIG,
  listClaudeModels,
  reconcileEffortOnModelSwitch,
  resolveClaudeModel,
  validateReasoningEffort,
} from "@/lib/claude/registry";
import {
  ClaudeProviderError,
  buildClaudeRequestPayload,
  invokeClaude,
} from "@/lib/claude/provider";
import { resolveEffectiveClaudeConfig, snapshotRequestConfig } from "@/lib/claude/config";
import { createClaudeCoordinatorAdapter } from "@/lib/claude/adapter";
import { runClaudeChatSynthesis } from "@/lib/claude/chat-synthesis";
import { analyzeDrawingWithClaude } from "@/lib/claude/vision-analysis";
import { claudeGenerateWithTools, toClaudeTools } from "@/lib/claude/tool-loop";
import { budgetClaudeCall } from "@/lib/gemini/chat-budget";
import { createDesignRecord } from "@/lib/agent/design-record";
import { z } from "zod";

describe("Claude Intelligence Migration — Registry, Config, Provider & Adapter", () => {
  it("exposes Opus 5.6, Sonnet 5.6, and Haiku 5.5 with Opus 5.6 + Low as default", () => {
    const models = listClaudeModels();
    expect(models.map((m) => m.id)).toEqual([
      "claude-opus-5-6",
      "claude-sonnet-5-6",
      "claude-haiku-5-5",
    ]);
    expect(DEFAULT_CLAUDE_CONFIG).toEqual({ modelId: "claude-opus-5-6", effort: "low" });
    expect(resolveClaudeModel("claude-opus-5-6")?.displayName).toBe("Claude Opus 5.6");
    expect(resolveClaudeModel("gemini-4-hydrogen")).toBeNull();
  });

  it("validates reasoning effort per model and reconciles incompatible switches", () => {
    expect(validateReasoningEffort("claude-opus-5-6", "high").ok).toBe(true);
    expect(validateReasoningEffort("claude-haiku-5-5", "high").ok).toBe(false);

    expect(reconcileEffortOnModelSwitch("claude-sonnet-5-6", "high")).toEqual({
      effort: "high",
      adjusted: false,
    });
    const reconciled = reconcileEffortOnModelSwitch("claude-haiku-5-5", "high");
    expect(reconciled.adjusted).toBe(true);
    expect(reconciled.effort).toBe("low");
  });

  it("resolves config precedence (session > user > default) and snapshots active requests", () => {
    expect(resolveEffectiveClaudeConfig({})).toMatchObject({
      modelId: "claude-opus-5-6",
      effort: "low",
      source: "default",
    });
    expect(
      resolveEffectiveClaudeConfig({
        userPreference: { modelId: "claude-sonnet-5-6", effort: "medium" },
      }),
    ).toMatchObject({ modelId: "claude-sonnet-5-6", effort: "medium", source: "user" });

    expect(
      resolveEffectiveClaudeConfig({
        userPreference: { modelId: "claude-sonnet-5-6", effort: "medium" },
        sessionOverride: { modelId: "claude-haiku-5-5", effort: "low" },
      }),
    ).toMatchObject({ modelId: "claude-haiku-5-5", effort: "low", source: "session" });

    const snap = snapshotRequestConfig({ modelId: "claude-opus-5-6", effort: "high" });
    expect(Object.isFrozen(snap)).toBe(true);
  });

  it("builds valid Anthropic Messages payloads and extracts usage/cost/latency", async () => {
    const spec = CLAUDE_MODEL_REGISTRY["claude-sonnet-5-6"];
    const payload = buildClaudeRequestPayload(
      {
        modelId: "claude-sonnet-5-6",
        effort: "medium",
        system: "Test system",
        messages: [{ role: "user", content: "Hello" }],
      },
      spec,
    );
    expect(payload.model).toBe("claude-sonnet-5-6");
    expect(payload.thinking).toEqual({ type: "adaptive" });
    expect(payload.output_config).toEqual({ effort: "medium" });

    const fetcher = vi.fn(async () =>
      new Response(
        JSON.stringify({
          id: "msg_1",
          model: "claude-sonnet-5-6",
          stop_reason: "end_turn",
          content: [{ type: "text", text: "Architectural plan ready." }],
          usage: {
            input_tokens: 1000,
            output_tokens: 200,
            cache_read_input_tokens: 500,
            cache_creation_input_tokens: 100,
          },
        }),
        { status: 200 },
      ),
    );

    const res = await invokeClaude({
      modelId: "claude-sonnet-5-6",
      effort: "medium",
      messages: [{ role: "user", content: "Plan a pavilion" }],
      apiKey: "test-key",
      fetcher,
    });
    expect(res.text).toBe("Architectural plan ready.");
    expect(res.usage.inputTokens).toBe(1000);
    expect(res.usage.outputTokens).toBe(200);
    expect(res.usage.cacheReadTokens).toBe(500);
    expect(res.usage.cacheCreationTokens).toBe(100);
    expect(res.usage.estimatedCostUsd).toBeGreaterThan(0);
  });

  it("fails explicitly on HTTP errors and cancellation with zero silent fallback", async () => {
    await expect(
      invokeClaude({
        modelId: "claude-haiku-5-5",
        effort: "high",
        messages: [{ role: "user", content: "Hi" }],
        apiKey: "test-key",
      }),
    ).rejects.toMatchObject({ code: "unsupported_effort" });

    await expect(
      invokeClaude({
        modelId: "claude-opus-5-6",
        effort: "low",
        messages: [{ role: "user", content: "Hi" }],
        apiKey: "bad-key",
        fetcher: async () => new Response("Unauthorized", { status: 401 }),
      }),
    ).rejects.toMatchObject({ code: "invalid_api_key" });

    const controller = new AbortController();
    controller.abort();
    await expect(
      invokeClaude({
        modelId: "claude-opus-5-6",
        effort: "low",
        messages: [{ role: "user", content: "Hi" }],
        apiKey: "test-key",
        signal: controller.signal,
        fetcher: async () => { throw new DOMException("Aborted", "AbortError"); },
      }),
    ).rejects.toBeInstanceOf(ClaudeProviderError);
  });

  it("routes Coordinator stages through Claude with structured JSON validation", async () => {
    const adapter = createClaudeCoordinatorAdapter({
      modelId: "claude-opus-5-6",
      effort: "low",
      apiKey: "test-key",
      fetcher: async () =>
        new Response(
          JSON.stringify({
            id: "msg_coord",
            model: "claude-opus-5-6",
            stop_reason: "end_turn",
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  observations: [],
                  assumptions: [],
                  questions: [],
                  summary: "Understood.",
                }),
              },
            ],
            usage: { input_tokens: 100, output_tokens: 50 },
          }),
          { status: 200 },
        ),
    });

    const record = createDesignRecord({
      userId: "user-1",
      projectId: null,
      conversationId: "conv-1",
      brief: "Design a courtyard house",
    });

    const out = await adapter.generate({
      stage: "understand",
      record,
      promptContext: { brief: "Design a courtyard house" },
    });
    expect(out.tokensIn).toBe(100);
    expect(out.tokensOut).toBe(50);
  });

  it("routes Chat synthesis and Vision semantic analysis through Claude with config snapshots", async () => {
    const chatRes = await runClaudeChatSynthesis({
      message: "Build a courtyard house",
      system: "Studio chat system",
      sessionConfig: { modelId: "claude-sonnet-5-6", effort: "high" },
      apiKey: "test-key",
      fetcher: async () =>
        new Response(
          JSON.stringify({
            id: "msg_chat",
            model: "claude-sonnet-5-6",
            stop_reason: "end_turn",
            content: [{ type: "text", text: "Courtyard plan proposed." }],
            usage: { input_tokens: 200, output_tokens: 80 },
          }),
          { status: 200 },
        ),
    });
    expect(chatRes.config).toEqual({ modelId: "claude-sonnet-5-6", effort: "high" });
    expect(chatRes.response.text).toBe("Courtyard plan proposed.");

    const visionRes = await analyzeDrawingWithClaude({
      system: "Analyze floor plan",
      promptText: "Extract rooms",
      images: [{ mimeType: "image/png", data: "AA==" }],
      schema: z.object({ rooms: z.array(z.string()) }),
      userConfig: { modelId: "claude-haiku-5-5", effort: "medium" },
      apiKey: "test-key",
      fetcher: async () =>
        new Response(
          JSON.stringify({
            id: "msg_vis",
            model: "claude-haiku-5-5",
            stop_reason: "end_turn",
            content: [{ type: "text", text: JSON.stringify({ rooms: ["Living", "Kitchen"] }) }],
            usage: { input_tokens: 300, output_tokens: 40 },
          }),
          { status: 200 },
        ),
    });
    expect(visionRes.config).toEqual({ modelId: "claude-haiku-5-5", effort: "medium" });
    expect(visionRes.data.rooms).toEqual(["Living", "Kitchen"]);
  });

  it("executes multi-turn Claude tool_use -> tool_result -> final response and handles tool errors", async () => {
    const tools = toClaudeTools([
      { name: "inspect_geometry", description: "Inspect model", parametersJsonSchema: { type: "object", properties: {} } },
    ]);
    expect(tools[0].name).toBe("inspect_geometry");

    let turn = 0;
    const fetcher = vi.fn(async () => {
      turn += 1;
      if (turn === 1) {
        return new Response(
          JSON.stringify({
            id: "msg_t1",
            model: "claude-opus-5-6",
            stop_reason: "tool_use",
            content: [
              { type: "tool_use", id: "tu_1", name: "inspect_geometry", input: {} },
              { type: "tool_use", id: "tu_2", name: "failing_tool", input: {} },
            ],
            usage: { input_tokens: 120, output_tokens: 40 },
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          id: "msg_t2",
          model: "claude-opus-5-6",
          stop_reason: "end_turn",
          content: [{ type: "text", text: "Inspection complete." }],
          usage: { input_tokens: 180, output_tokens: 30 },
        }),
        { status: 200 },
      );
    });

    const onToolCall = vi.fn(async (name: string) => {
      if (name === "failing_tool") throw new Error("Tool boom");
      return { ok: true, walls: 4 };
    });

    const res = await claudeGenerateWithTools({
      system: "Studio agent",
      initialContent: [{ type: "text", text: "Inspect the house" }],
      declarationsForTurn: () => [
        { name: "inspect_geometry", description: "Inspect model", parametersJsonSchema: { type: "object", properties: {} } },
      ],
      onToolCall,
      apiKey: "test-key",
      fetcher,
    });

    expect(res.turns).toBe(2);
    expect(res.text).toBe("Inspection complete.");
    expect(onToolCall).toHaveBeenCalledTimes(2);
    expect(res.usage).toHaveLength(2);
  });

  it("reserves and settles Claude usage through budgetClaudeCall", async () => {
    const rpcCalls: { name: string; args: Record<string, unknown> }[] = [];
    const mockSb = {
      rpc: vi.fn(async (name: string, args: Record<string, unknown>) => {
        rpcCalls.push({ name, args });
        if (name === "reserve_chat_request") {
          return { data: { action: "call", requestId: "00000000-0000-4000-8000-000000000001" }, error: null };
        }
        return { data: true, error: null };
      }),
    } as unknown as Parameters<typeof budgetClaudeCall>[0];

    const out = await budgetClaudeCall(
      mockSb,
      { modelId: "claude-opus-5-6" },
      "conv-1",
      async () => ({
        usage: {
          inputTokens: 100,
          outputTokens: 50,
          cacheReadTokens: 20,
          cacheCreationTokens: 10,
          estimatedCostUsd: 0.005,
        },
      }),
    );

    expect(out.usage.outputTokens).toBe(50);
    expect(rpcCalls[0].name).toBe("reserve_chat_request");
    expect(rpcCalls[0].args.p_model).toBe("claude-opus-5-6");
    expect(rpcCalls[1].name).toBe("finish_vision_request");
    expect(rpcCalls[1].args.p_tokens_in).toBe(130);
    expect(rpcCalls[1].args.p_tokens_out).toBe(50);
    expect(rpcCalls[1].args.p_cost_usd).toBe(0.005);
  });
});
