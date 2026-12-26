import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { CHAT_AGENT_SYSTEM } from "@/lib/chat/system-prompts";
import { prepareModelContext } from "@/lib/openrouter/continuity";
import { invokeOpenRouterChat, shouldEnableWebSearch } from "@/lib/openrouter/adapter";
import { resolveOpenRouterModel, validateReasoningEffort } from "@/lib/openrouter/registry";
import { routeLibreChatToStudio } from "./adapter";
import { verifyStudioUserAssertion } from "./identity";

function safeTokenMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export interface CompletionsHandlerDeps {
  fetcher?: typeof fetch;
  openRouterApiKey?: string;
}

export async function handleLibreChatCompletions(
  request: Request,
  deps: CompletionsHandlerDeps = {},
): Promise<Response> {
  const expectedToken = process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN;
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
    messages?: Array<{ role: string; content: string }>;
    user?: string;
    conversationId?: string;
    targetArtifactId?: string;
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
  const sanitizedHistory = (body.messages ?? [])
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m, idx) => ({
      id: `msg-${idx}`,
      role: m.role as "user" | "assistant",
      content: m.content,
    }));

  const selectedModelName = body.model && body.model !== "studio-architect" ? body.model : "Sonnet 5.6";
  const modelEntry = resolveOpenRouterModel(selectedModelName);
  if (!modelEntry) {
    return NextResponse.json(
      { error: { message: `Unsupported model: ${body.model}`, type: "invalid_request_error" } },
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

  const prepared = prepareModelContext(
    {
      conversationId: body.conversationId ?? "librechat-conv",
      activeArtifactId: body.targetArtifactId,
      designDecisions: [],
      messages: sanitizedHistory,
    },
    modelEntry.displayName,
    effortCheck.effort,
  );

  const outboundMessages = [
    { role: "system" as const, content: CHAT_AGENT_SYSTEM },
    ...prepared.contextMessages,
  ];

  const lastUserMsg = [...sanitizedHistory].reverse().find((m) => m.role === "user")?.content ?? "";
  const webSearchEnabled = shouldEnableWebSearch(lastUserMsg, body.web_search);

  // If a custom OpenRouter fetcher or live key + resolved model ID is supplied, invoke OpenRouter adapter
  const effectiveKey = deps.openRouterApiKey ?? process.env.OPENROUTER_API_KEY;
  if (effectiveKey && (deps.fetcher || modelEntry.openrouterModelId)) {
    const basePayload = {
      model: modelEntry.openrouterModelId ?? modelEntry.displayName,
      messages: outboundMessages,
      reasoning: { effort: prepared.effort },
      stream: Boolean(body.stream),
    };
    const res = await invokeOpenRouterChat({
      apiKey: effectiveKey,
      fetcher: deps.fetcher,
      signal: request.signal,
      payload: webSearchEnabled
        ? { ...basePayload, plugins: [{ id: "web", max_results: 5 }] }
        : basePayload,
    });
    // Graceful fallback if OpenRouter web-search plugin returns an upstream error
    if (webSearchEnabled && !res.ok && res.status >= 500) {
      return invokeOpenRouterChat({
        apiKey: effectiveKey,
        fetcher: deps.fetcher,
        signal: request.signal,
        payload: basePayload,
      });
    }
    return res;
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

  const content = routed.artifactEvent
    ? `${routed.replyText}\n\n[Open Artifact](${routed.artifactEvent.viewerUrl})`
    : routed.replyText;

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
