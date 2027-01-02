import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getChatAgentSystem, getEffectiveStudioPersonalitySystem } from "@/lib/chat/system-prompts";
import { buildPromptInspectionSnapshot } from "@/lib/chat/prompt-inspector";
import { recordPromptInspectionSnapshot } from "@/lib/admin/inspector-store";
import {
  executeUnifiedRoutedCall,
  prepareUnifiedTurnContext,
  tryRunStudioOrchestratorTurn,
  tryRunUniversalArchitectural3DTurn,
} from "@/lib/chat/turn-executor";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSseLineParser } from "@/lib/chat/execution-contract";
import {
  buildTurnArtifactEvent,
  executeBoundedToolLoop,
  formatArtifactReferenceMarkdown,
  StreamToolCallAccumulator,
  validateVisionAttachmentUrl,
  type StreamToolCallDelta,
  type TurnToolCall,
  type TurnToolInvocationResult,
} from "@/lib/chat/turn-tools";
import { ConversationBriefSchema } from "@/lib/context-engine/conversation-brief";
import { MEMORY_CATEGORIES } from "@/lib/memory/engine";
import {
  shouldEnableWebSearch,
  type OpenRouterContentPart,
  type OpenRouterRequestPayload,
} from "@/lib/openrouter/adapter";
import { resolveOpenRouterModel, validateReasoningEffort } from "@/lib/openrouter/registry";
import { routeLibreChatToStudio } from "./adapter";
import { getConfiguredBridgeSecret } from "./bridge-secret";
import { verifyStudioUserAssertion } from "./identity";

function safeTokenMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function parseProviderToolCalls(
  calls?: Array<{
    id?: string;
    function?: { name?: string; arguments?: string };
    extra_content?: { google?: { thought_signature?: string } };
  }>,
): { calls: TurnToolCall[]; errors: string[] } {
  const parsedCalls: TurnToolCall[] = [];
  const errors: string[] = [];

  for (let idx = 0; idx < (calls?.length ?? 0); idx++) {
    const c = calls![idx];
    const id = c.id?.trim() || `call-${idx}`;
    const name = c.function?.name?.trim() ?? "";
    if (!name) {
      errors.push(`Tool call at index ${idx} is missing a function name.`);
      continue;
    }
    const rawArgs = typeof c.function?.arguments === "string" ? c.function.arguments.trim() : "";
    if (rawArgs.length === 0) {
      errors.push(`Tool call "${name}" has empty arguments; expected a JSON object.`);
      continue;
    }
    let args: Record<string, unknown>;
    try {
      const parsed = JSON.parse(rawArgs);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        errors.push(`Tool call "${name}" arguments must be a JSON object.`);
        continue;
      }
      args = parsed as Record<string, unknown>;
    } catch {
      errors.push(`Tool call "${name}" has malformed JSON arguments.`);
      continue;
    }
    const thoughtSignature =
      typeof c.extra_content?.google?.thought_signature === "string" &&
      c.extra_content.google.thought_signature.length > 0
        ? c.extra_content.google.thought_signature
        : undefined;
    parsedCalls.push({ id, name, arguments: args, ...(thoughtSignature ? { thoughtSignature } : {}) });
  }

  return { calls: parsedCalls, errors };
}

function formatMessagesForContinuation(
  messages: Array<{
    role: "system" | "user" | "assistant" | "tool";
    content: string;
    toolCallId?: string;
    toolCalls?: TurnToolCall[];
  }>,
): OpenRouterRequestPayload["messages"] {
  return messages.map((m) => {
    if (m.role === "assistant" && m.toolCalls?.length) {
      return {
        role: "assistant" as const,
        content: m.content,
        tool_calls: m.toolCalls.map((tc) => ({
          id: tc.id,
          type: "function" as const,
          function: { name: tc.name, arguments: JSON.stringify(tc.arguments) },
          ...(tc.thoughtSignature
            ? { extra_content: { google: { thought_signature: tc.thoughtSignature } } }
            : {}),
        })),
      };
    }
    if (m.role === "tool") {
      return {
        role: "tool" as const,
        tool_call_id: m.toolCallId,
        content: m.content,
      };
    }
    return { role: m.role as "system" | "user" | "assistant", content: m.content };
  });
}

export interface CompletionsHandlerDeps {
  fetcher?: typeof fetch;
  openRouterApiKey?: string;
  /** Optional authenticated Supabase client for persisting architectural 3D artifacts. */
  supabase?: SupabaseClient;
  /** Optional tool executor wired by tests or tool-enabled callers; unknown tools fail closed. */
  executeTool?: (call: TurnToolCall, signal?: AbortSignal) => Promise<TurnToolInvocationResult>;
  /** Optional server-side tool discovery hook invoked when caller omits body.tools. */
  resolveTools?: () => Promise<unknown[]>;
}

export async function handleLibreChatCompletions(
  request: Request,
  deps: CompletionsHandlerDeps = {},
): Promise<Response> {
  const expectedToken = getConfiguredBridgeSecret();
  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  if (!expectedToken || !token || !safeTokenMatch(token, expectedToken)) {
    return NextResponse.json({ error: { message: "Unauthorized", type: "auth_error" } }, { status: 401 });
  }

  const assertionHeader = request.headers.get("x-studio-user-assertion")?.trim() ?? "";
  const verified = assertionHeader
    ? verifyStudioUserAssertion(assertionHeader, expectedToken)
    : { ok: false as const, reason: "MISSING_ASSERTION" };

  if (!verified.ok) {
    return NextResponse.json(
      { error: { message: `Invalid user identity assertion (${verified.reason})`, type: "auth_error" } },
      { status: 401 },
    );
  }
  const assertedUserId = verified.claims.sub;

  let body: {
    model?: string;
    reasoning_effort?: string;
    stream?: boolean;
    web_search?: boolean;
    response_format?: { type: "json_object" } | { type: "json_schema"; json_schema: Record<string, unknown> };
    tools?: unknown[];
    tool_choice?: unknown;
    max_tokens?: number;
    messages?: Array<{ role: string; content: string | Array<{ type: string; text?: string; image_url?: { url: string; detail?: "auto" | "low" | "high" } }> }>;
    user?: string;
    conversationId?: string;
    projectId?: string;
    designDecisions?: string[];
    conversationBrief?: unknown;
    targetArtifactId?: string;
    memoryContext?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: { message: "Invalid JSON body", type: "invalid_request_error" } }, { status: 400 });
  }

  if (body.user && body.user.trim() !== assertedUserId) {
    return NextResponse.json(
      { error: { message: "User identity mismatch", type: "auth_error" } },
      { status: 403 },
    );
  }

  // Strip client-supplied system messages so users cannot override CHAT_AGENT_SYSTEM
  let invalidImageUrl = false;
  let hasImageInput = false;
  const sanitizedHistory = (body.messages ?? [])
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m, idx) => {
      if (!Array.isArray(m.content)) {
        return { id: `msg-${idx}`, role: m.role as "user" | "assistant", content: m.content };
      }
      const parts: OpenRouterContentPart[] = [];
      for (const p of m.content) {
        if (p.type === "text" && typeof p.text === "string") {
          parts.push({ type: "text", text: p.text });
        } else if (p.type === "image_url") {
          hasImageInput = true;
          const url = p.image_url?.url?.trim();
          const check = url ? validateVisionAttachmentUrl(url) : { ok: false };
          if (!url || !check.ok) {
            invalidImageUrl = true;
          } else {
            parts.push({
              type: "image_url",
              image_url: {
                url,
                ...(p.image_url?.detail ? { detail: p.image_url.detail } : {}),
              },
            });
          }
        }
      }
      return {
        id: `msg-${idx}`,
        role: m.role as "user" | "assistant",
        content: parts.length > 0 ? parts : "",
      };
    });

  if (invalidImageUrl) {
    return NextResponse.json(
      { error: { message: "Image attachment is missing a valid image_url.url.", type: "invalid_request_error" } },
      { status: 400 },
    );
  }

  const selectedModelName = body.model && body.model !== "studio-architect" ? body.model : "nvidia/nemotron-3-ultra-550b-a55b:free";
  const modelEntry = resolveOpenRouterModel(selectedModelName);
  if (!modelEntry) {
    return NextResponse.json(
      { error: { message: `Unsupported model: ${body.model}`, type: "invalid_request_error" } },
      { status: 400 },
    );
  }

  if (hasImageInput && modelEntry.capabilities && !modelEntry.capabilities.imageInput) {
    return NextResponse.json(
      {
        error: {
          message: `Model "${modelEntry.displayName}" does not support image input.`,
          type: "invalid_request_error",
        },
      },
      { status: 400 },
    );
  }

  const effortCheck = validateReasoningEffort(modelEntry, body.reasoning_effort);
  if (!effortCheck.ok) {
    return NextResponse.json(
      { error: { message: effortCheck.error, type: "invalid_request_error" } },
      { status: 400 },
    );
  }

  if (body.response_format) {
    if (
      body.response_format.type === "json_schema" &&
      modelEntry.capabilities &&
      !modelEntry.capabilities.structuredOutputs
    ) {
      return NextResponse.json(
        { error: { message: `Model "${modelEntry.displayName}" does not support json_schema structured outputs.`, type: "invalid_request_error" } },
        { status: 400 },
      );
    }
    if (
      body.response_format.type === "json_object" &&
      modelEntry.capabilities &&
      !modelEntry.capabilities.jsonMode
    ) {
      return NextResponse.json(
        { error: { message: `Model "${modelEntry.displayName}" does not support json_object mode.`, type: "invalid_request_error" } },
        { status: 400 },
      );
    }
  }

  if (Array.isArray(body.tools) && body.tools.length > 0) {
    if (!modelEntry.supportsTools || (modelEntry.capabilities && !modelEntry.capabilities.tools)) {
      return NextResponse.json(
        { error: { message: `Model "${modelEntry.displayName}" does not support tool calling.`, type: "invalid_request_error" } },
        { status: 400 },
      );
    }
  }

  if (body.max_tokens !== undefined) {
    if (!Number.isInteger(body.max_tokens) || body.max_tokens <= 0) {
      return NextResponse.json(
        { error: { message: "max_tokens must be a positive integer.", type: "invalid_request_error" } },
        { status: 400 },
      );
    }
    if (modelEntry.maxOutputTokens && body.max_tokens > modelEntry.maxOutputTokens) {
      return NextResponse.json(
        {
          error: {
            message: `max_tokens (${body.max_tokens}) exceeds ${modelEntry.displayName} limit (${modelEntry.maxOutputTokens}).`,
            type: "invalid_request_error",
          },
        },
        { status: 400 },
      );
    }
  }

  const memoryContextSchema = z.array(z.object({
    id: z.string().uuid(),
    content: z.string().min(1).max(500),
    importance: z.number().int().min(1).max(5),
    confidence: z.number().min(0).max(1),
    category: z.enum(MEMORY_CATEGORIES),
    sourceConversationId: z.string().uuid(),
    sourceMessageIds: z.array(z.string().uuid()).max(32),
    createdAt: z.string(),
    updatedAt: z.string(),
    lastAccessedAt: z.string().nullable(),
    score: z.number(),
    estimatedTokens: z.number().int().nonnegative(),
  })).max(20);
  const validatedMemoryContext = memoryContextSchema.safeParse(body.memoryContext ?? []);
  const sanitizedDesignDecisions = Array.isArray(body.designDecisions)
    ? body.designDecisions.filter((d): d is string => typeof d === "string" && d.trim().length > 0).slice(0, 32)
    : [];
  const parsedBrief = ConversationBriefSchema.safeParse(body.conversationBrief);
  const prepared = prepareUnifiedTurnContext({
    conversationId: body.conversationId ?? "librechat-conv",
    userId: assertedUserId,
    projectId: typeof body.projectId === "string" && body.projectId.trim() ? body.projectId.trim() : undefined,
    activeArtifactId: body.targetArtifactId,
    designDecisions: sanitizedDesignDecisions,
    conversationBrief: parsedBrief.success ? parsedBrief.data : undefined,
    modelEntry,
    reasoningEffort: effortCheck.effort,
    messages: sanitizedHistory,
    memories: validatedMemoryContext.success ? validatedMemoryContext.data : [],
    maxOutputTokens: body.max_tokens,
    hasTools: Array.isArray(body.tools) && body.tools.length > 0,
  });

  const liveSystemPrompt = getChatAgentSystem();
  const outboundMessages = [
    { role: "system" as const, content: liveSystemPrompt },
    ...prepared.contextMessages,
  ];

  const lastUserRaw = [...sanitizedHistory].reverse().find((m) => m.role === "user")?.content ?? "";
  const lastUserMsg = Array.isArray(lastUserRaw)
    ? lastUserRaw
        .filter((p): p is { type: "text"; text: string } => p.type === "text")
        .map((p) => p.text)
        .join("\n")
    : lastUserRaw;

  try {
    const inspectorMemories = (validatedMemoryContext.success ? validatedMemoryContext.data : []).map((m) => {
      const rec = m as { id?: string; category?: string; content?: string; source?: string };
      return {
        id: rec.id ?? "mem",
        category: "conversational" as const,
        source: rec.source ?? "memory_engine",
        content: rec.content ?? "",
        relevanceScore: 1,
      };
    });
    recordPromptInspectionSnapshot(
      buildPromptInspectionSnapshot({
        provider: modelEntry.provider,
        modelId: modelEntry.openrouterModelId ?? modelEntry.displayName,
        systemPrompt: `${liveSystemPrompt}\n\n[Active Personality Length: ${getEffectiveStudioPersonalitySystem().length} chars]`,
        retrievedMemories: inspectorMemories,
        conversationHistory: prepared.contextMessages.map((m) => ({
          role: m.role === "assistant" ? "assistant" : m.role === "system" ? "system" : "user",
          content: typeof m.content === "string" ? m.content : JSON.stringify(m.content),
        })),
        currentUserMessage: lastUserMsg,
        finalMessages: outboundMessages.map((m) => ({
          role: m.role === "assistant" ? "assistant" : m.role === "system" ? "system" : "user",
          content: typeof m.content === "string" ? m.content : JSON.stringify(m.content),
        })),
      }),
      "live_provider_payload",
    );
  } catch {
    // Non-blocking diagnostic capture
  }
  const webSearchEnabled = shouldEnableWebSearch(lastUserMsg, body.web_search);

  // Run Studio's Universal Architectural 3D Engine when requested, before falling
  // through to calculators or native multi-provider routing.
  if (lastUserMsg && !hasImageInput && !Array.isArray(body.tools)) {
    const universal3d = await tryRunUniversalArchitectural3DTurn({
      message: lastUserMsg,
      userId: assertedUserId,
      conversationId: body.conversationId,
      projectId: typeof body.projectId === "string" && body.projectId.trim() ? body.projectId.trim() : undefined,
      targetArtifactId: body.targetArtifactId,
      supabase: deps.supabase,
      modelLabel: modelEntry.displayName,
      stream: Boolean(body.stream),
    });
    if (universal3d) {
      return universal3d;
    }

    const plainHistory = sanitizedHistory
      .filter((m): m is { id: string; role: "user" | "assistant"; content: string } => typeof m.content === "string")
      .map((m) => ({ role: m.role, content: m.content }));
    const orchestrated = await tryRunStudioOrchestratorTurn({
      message: lastUserMsg,
      history: plainHistory,
      conversationId: prepared.conversationId,
      projectId: typeof body.projectId === "string" && body.projectId.trim() ? body.projectId.trim() : undefined,
      modelLabel: modelEntry.displayName,
      stream: Boolean(body.stream),
      signal: request.signal,
    });
    if (orchestrated) {
      return orchestrated;
    }
  }

  // Auto-discover canonical authorized tools when caller omits body.tools
  const callerTools = Array.isArray(body.tools) && body.tools.length > 0 ? body.tools : null;
  const modelSupportsTools = Boolean(
    modelEntry.supportsTools && (!modelEntry.capabilities || modelEntry.capabilities.tools),
  );
  const effectiveTools: unknown[] =
    callerTools ?? (modelSupportsTools && deps.resolveTools ? await deps.resolveTools() : []);
  const hasTools = effectiveTools.length > 0;

  // If a custom OpenRouter fetcher or live key + resolved model ID is supplied, invoke via Phase 34/35 routing policy
  const effectiveKey = deps.openRouterApiKey ?? process.env.OPENROUTER_API_KEY;
  if (effectiveKey && (deps.fetcher || modelEntry.openrouterModelId)) {
    const requestedModelId = modelEntry.openrouterModelId ?? modelEntry.displayName;
    const basePayload: OpenRouterRequestPayload = {
      model: requestedModelId,
      messages: outboundMessages,
      ...(modelEntry.capabilities?.reasoning !== false ? { reasoning: { effort: prepared.effort } } : {}),
      ...(body.response_format ? { response_format: body.response_format } : {}),
      ...(hasTools ? { tools: effectiveTools } : {}),
      ...(body.tool_choice !== undefined ? { tool_choice: body.tool_choice } : {}),
      ...(body.max_tokens !== undefined ? { max_tokens: body.max_tokens } : {}),
      stream: Boolean(body.stream),
    };

    const routedResult = await executeUnifiedRoutedCall({
      modelEntry,
      requestedModelId,
      basePayload,
      requiredCapabilities: {
        text: true,
        ...(hasImageInput ? { vision: true } : {}),
        ...(hasTools ? { tools: true } : {}),
        ...(body.response_format ? { structuredJson: true } : {}),
        ...(body.stream ? { streaming: true } : {}),
      },
      openRouterApiKey: effectiveKey,
      fetcher: deps.fetcher,
      signal: request.signal,
      webSearchEnabled,
    });

    if (!routedResult.ok) {
      return NextResponse.json(
        { error: { message: routedResult.failure.reason, type: "api_error" } },
        {
          status: routedResult.failure.httpStatus ?? 502,
          headers: {
            "X-Studio-Routing-Provider": routedResult.routingTrace.requestedProvider,
            "X-Studio-Routing-Fallback": String(routedResult.routingTrace.fallbackUsed),
            "X-Studio-Routing-Attempts": String(routedResult.routingTrace.totalAttempts),
          },
        },
      );
    }

    // Production Phase 44 bounded tool-loop wiring: when a non-streaming completion
    // returns tool_calls, run them through executeBoundedToolLoop() and reinject results.
    const setReasoningHeaders = (target: Headers, provider: string) => {
      const applied =
        modelEntry.capabilities?.reasoning !== false &&
        (provider === "openrouter" || provider === "google");
      target.set("X-Studio-Reasoning-Requested", body.reasoning_effort ?? prepared.effort);
      target.set("X-Studio-Reasoning-Effective", applied ? prepared.effort : "unsupported");
      target.set("X-Studio-Reasoning-Applied", String(applied));
    };
    if (!body.stream && hasTools && routedResult.value.ok) {
      const cloned = routedResult.value.clone();
      const firstJson = (await cloned.json().catch(() => null)) as {
        choices?: Array<{
          finish_reason?: string | null;
          message?: {
            content?: string | null;
            tool_calls?: Array<{
              id?: string;
              function?: { name?: string; arguments?: string };
              extra_content?: { google?: { thought_signature?: string } };
            }>;
          };
        }>;
      } | null;
      const firstChoice = firstJson?.choices?.[0];
      const rawCalls = firstChoice?.message?.tool_calls;
      if (Array.isArray(rawCalls) && rawCalls.length > 0) {
        const initialParsed = parseProviderToolCalls(rawCalls);
        if (initialParsed.errors.length > 0) {
          // Never execute a partially valid batch: a malformed sibling call means the
          // provider's tool-call payload is unreliable and could hide a dropped action.
          return NextResponse.json(
            { error: { message: initialParsed.errors.join(" "), type: "invalid_request_error" } },
            { status: 400 },
          );
        }

        const toolExecutor =
          deps.executeTool ??
          (async (call: TurnToolCall): Promise<TurnToolInvocationResult> => ({
            ok: false,
            error: `Tool "${call.name}" is not enabled for direct execution in this request.`,
          }));

        let initialRound = true;
        const loopResult = await executeBoundedToolLoop({
          initialMessages: outboundMessages.map((m) => ({
            role: m.role,
            content: typeof m.content === "string" ? m.content : JSON.stringify(m.content),
          })),
          signal: request.signal,
          executeTool: toolExecutor,
          invokeModel: async (messages) => {
            if (initialRound) {
              initialRound = false;
              return {
                content: firstChoice?.message?.content ?? "",
                finishReason: firstChoice?.finish_reason ?? "tool_calls",
                toolCalls: initialParsed.calls,
              };
            }
            const nextRes = await executeUnifiedRoutedCall({
              modelEntry,
              requestedModelId,
              basePayload: {
                ...basePayload,
                stream: false,
                messages: formatMessagesForContinuation(messages),
              },
              requiredCapabilities: { text: true, tools: true },
              openRouterApiKey: effectiveKey,
              fetcher: deps.fetcher,
              signal: request.signal,
              webSearchEnabled: false,
            });
            if (!nextRes.ok || !nextRes.value.ok) {
              const reason = !nextRes.ok
                ? nextRes.failure.reason
                : `HTTP ${nextRes.value.status}`;
              return {
                content: `Tool execution finished, but continuing the assistant response failed (${reason}).`,
                finishReason: "error",
                toolCalls: [],
              };
            }
            const nextJson = (await nextRes.value.json().catch(() => null)) as typeof firstJson;
            const nc = nextJson?.choices?.[0];
            const nextParsed = parseProviderToolCalls(nc?.message?.tool_calls);
            if (nextParsed.errors.length > 0) {
              return {
                content: `Tool continuation returned malformed tool call arguments: ${nextParsed.errors.join(" ")}`,
                finishReason: "error",
                toolCalls: [],
              };
            }
            return {
              content: nc?.message?.content ?? "",
              finishReason: nc?.finish_reason ?? "stop",
              toolCalls: nextParsed.calls,
            };
          },
        });

        const loopHeaders = new Headers({
          "Content-Type": "application/json",
          "X-Studio-Routing-Provider": routedResult.routingTrace.finalProvider ?? "openrouter",
          "X-Studio-Routing-Model": routedResult.routingTrace.finalModelId ?? requestedModelId,
          "X-Studio-Routing-Fallback": String(routedResult.routingTrace.fallbackUsed),
          "X-Studio-Routing-Attempts": String(routedResult.routingTrace.totalAttempts),
          "X-Studio-Tool-Iterations": String(loopResult.iterations),
          "X-Studio-Tool-Calls": String(loopResult.toolCallsExecuted),
        });
        setReasoningHeaders(loopHeaders, routedResult.routingTrace.finalProvider ?? "openrouter");
        return new Response(
          JSON.stringify({
            id: `chatcmpl-tool-${Date.now()}`,
            object: "chat.completion",
            created: Math.floor(Date.now() / 1000),
            model: modelEntry.displayName,
            choices: [
              {
                index: 0,
                message: { role: "assistant", content: loopResult.content },
                finish_reason: loopResult.finishReason ?? "stop",
              },
            ],
          }),
          { status: 200, headers: loopHeaders },
        );
      }
    }

    // Phase 45 streaming tool-loop wiring: buffer only delta.tool_calls fragments
    // while streaming ordinary delta.content immediately. On completion with tool calls,
    // execute via executeBoundedToolLoop() and reinject exact tool_call_ids.
    if (body.stream && hasTools && routedResult.value.ok && routedResult.value.body) {
      const upstreamBody = routedResult.value.body;
      const encoder = new TextEncoder();
      const routingHeaders = new Headers({
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Studio-Routing-Provider": routedResult.routingTrace.finalProvider ?? "openrouter",
        "X-Studio-Routing-Model": routedResult.routingTrace.finalModelId ?? requestedModelId,
        "X-Studio-Routing-Fallback": String(routedResult.routingTrace.fallbackUsed),
        "X-Studio-Routing-Attempts": String(routedResult.routingTrace.totalAttempts),
      });
      setReasoningHeaders(routingHeaders, routedResult.routingTrace.finalProvider ?? "openrouter");

      const toolExecutor =
        deps.executeTool ??
        (async (call: TurnToolCall): Promise<TurnToolInvocationResult> => ({
          ok: false,
          error: `Tool "${call.name}" is not enabled for direct execution in this request.`,
        }));

      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          const reader = upstreamBody.getReader();
          const acc = new StreamToolCallAccumulator();
          let streamedText = "";
          let finishReason: string | null = null;
          let sawDone = false;

          const parser = createSseLineParser((payload) => {
            if (payload === "[DONE]") {
              sawDone = true;
              return;
            }
            try {
              const parsed = JSON.parse(payload) as {
                choices?: Array<{
                  finish_reason?: string | null;
                  delta?: { content?: string; tool_calls?: StreamToolCallDelta[] };
                }>;
              };
              const choice = parsed.choices?.[0];
              if (choice?.finish_reason) finishReason = choice.finish_reason;
              const delta = choice?.delta;
              if (typeof delta?.content === "string" && delta.content.length > 0) {
                streamedText += delta.content;
                const textChunk = {
                  id: `chatcmpl-stream-${Date.now()}`,
                  object: "chat.completion.chunk",
                  created: Math.floor(Date.now() / 1000),
                  model: modelEntry.displayName,
                  choices: [{ index: 0, delta: { content: delta.content }, finish_reason: null }],
                };
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(textChunk)}\n\n`));
              }
              if (Array.isArray(delta?.tool_calls) && delta.tool_calls.length > 0) {
                acc.push(delta.tool_calls);
              }
            } catch {
              // Ignore malformed SSE JSON frames
            }
          });

          try {
            while (true) {
              if (request.signal.aborted) {
                await reader.cancel().catch(() => {});
                break;
              }
              const { done, value } = await reader.read();
              if (done) break;
              if (value) parser.push(value);
            }
            parser.flush();

            if (!acc.hasCalls || request.signal.aborted) {
              if (sawDone || finishReason) {
                controller.enqueue(encoder.encode("data: [DONE]\n\n"));
              }
              controller.close();
              return;
            }

            const { calls, errors } = acc.finalize();
            if (errors.length > 0) {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ error: { message: errors.join(" ") } })}\n\n`),
              );
              controller.close();
              return;
            }

            let initialRound = true;
            const loopResult = await executeBoundedToolLoop({
              initialMessages: outboundMessages.map((m) => ({
                role: m.role,
                content: typeof m.content === "string" ? m.content : JSON.stringify(m.content),
              })),
              signal: request.signal,
              executeTool: toolExecutor,
              invokeModel: async (messages) => {
                if (initialRound) {
                  initialRound = false;
                  return {
                    content: streamedText,
                    finishReason: finishReason ?? "tool_calls",
                    toolCalls: calls,
                  };
                }
                const nextRes = await executeUnifiedRoutedCall({
                  modelEntry,
                  requestedModelId,
                  basePayload: {
                    ...basePayload,
                    stream: false,
                    messages: formatMessagesForContinuation(messages),
                  },
                  requiredCapabilities: { text: true, tools: true },
                  openRouterApiKey: effectiveKey,
                  fetcher: deps.fetcher,
                  signal: request.signal,
                  webSearchEnabled: false,
                });
                if (!nextRes.ok || !nextRes.value.ok) {
                  const reason = !nextRes.ok
                    ? nextRes.failure.reason
                    : `HTTP ${nextRes.value.status}`;
                  return {
                    content: `Tool execution finished, but continuing the assistant response failed (${reason}).`,
                    finishReason: "error",
                    toolCalls: [],
                  };
                }
                const nextJson = (await nextRes.value.json().catch(() => null)) as {
                  choices?: Array<{
                    finish_reason?: string | null;
                    message?: {
                      content?: string | null;
                      tool_calls?: Array<{
                        id?: string;
                        function?: { name?: string; arguments?: string };
                        extra_content?: { google?: { thought_signature?: string } };
                      }>;
                    };
                  }>;
                } | null;
                const nc = nextJson?.choices?.[0];
                const nextParsed = parseProviderToolCalls(nc?.message?.tool_calls);
                if (nextParsed.errors.length > 0) {
                  return {
                    content: `Tool continuation returned malformed tool call arguments: ${nextParsed.errors.join(" ")}`,
                    finishReason: "error",
                    toolCalls: [],
                  };
                }
                return {
                  content: nc?.message?.content ?? "",
                  finishReason: nc?.finish_reason ?? "stop",
                  toolCalls: nextParsed.calls,
                };
              },
            });

            const finalText =
              loopResult.content ||
              (loopResult.stoppedBy === "max_iterations"
                ? "Tool execution reached the maximum number of rounds before producing a final response."
                : "");
            if (finalText) {
              const finalChunk = {
                id: `chatcmpl-stream-final-${Date.now()}`,
                object: "chat.completion.chunk",
                created: Math.floor(Date.now() / 1000),
                model: modelEntry.displayName,
                choices: [{ index: 0, delta: { content: finalText }, finish_reason: "stop" }],
              };
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(finalChunk)}\n\n`));
            }
            controller.enqueue(encoder.encode("data: [DONE]\n\n"));
            controller.close();
          } catch (err) {
            if (!request.signal.aborted) {
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({ error: { message: err instanceof Error ? err.message : "Stream error" } })}\n\n`,
                ),
              );
            }
            controller.close();
          } finally {
            reader.releaseLock();
          }
        },
      });

      return new Response(stream, { status: 200, headers: routingHeaders });
    }

    const finalProvider = routedResult.routingTrace.finalProvider ?? "openrouter";
    const headers = new Headers(routedResult.value.headers);
    headers.set("X-Studio-Routing-Provider", finalProvider);
    headers.set("X-Studio-Routing-Model", routedResult.routingTrace.finalModelId ?? requestedModelId);
    headers.set("X-Studio-Routing-Fallback", String(routedResult.routingTrace.fallbackUsed));
    headers.set("X-Studio-Routing-Attempts", String(routedResult.routingTrace.totalAttempts));
    setReasoningHeaders(headers, finalProvider);
    return new Response(routedResult.value.body, {
      status: routedResult.value.status,
      statusText: routedResult.value.statusText,
      headers,
    });
  }
  const routed = routeLibreChatToStudio({
    userId: assertedUserId,
    conversationId: prepared.conversationId,
    targetArtifactId: body.targetArtifactId,
    message: lastUserMsg,
  });

  if (!routed.ok) {
    return NextResponse.json({ error: { message: routed.replyText, type: "invalid_request_error" } }, { status: 400 });
  }

  let content = routed.replyText;
  if (routed.artifactEvent) {
    const artifactId = routed.artifactEvent.viewerUrl.split("/").filter(Boolean).pop() ?? "artifact";
    const { record } = buildTurnArtifactEvent({
      artifactId,
      conversationId: prepared.conversationId,
      title: "Studio Artifact",
      pathway: "architectural_3d",
    });
    content = `${routed.replyText}\n\n${formatArtifactReferenceMarkdown(record)}`;
  }

  if (body.stream) {
    const encoder = new TextEncoder();
    const chunk = {
      id: `chatcmpl-${Date.now()}`,
      object: "chat.completion.chunk",
      created: Math.floor(Date.now() / 1000),
      model: modelEntry.displayName,
      choices: [{ index: 0, delta: { role: "assistant", content }, finish_reason: "stop" }],
    };
    const sse = `data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`;
    return new Response(encoder.encode(sse), {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  }

  return NextResponse.json({
    id: `chatcmpl-${Date.now()}`,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: modelEntry.displayName,
    choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
  });
}
