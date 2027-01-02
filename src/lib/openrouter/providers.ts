import { assertLiveProviderAllowed } from "@/lib/security/live-test-guard";
import {
  invokeOpenRouterChat,
  type OpenRouterChatMessage,
  type OpenRouterRequestPayload,
} from "./adapter";
import type { ReasoningEffortLevel } from "./registry";
import type { GoogleAccountId, ProviderId } from "./routing";

export const GROQ_BASE_URL = "https://api.groq.com/openai/v1";
export const NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";
export const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";

/** Minimum output budget for reasoning models so internal thinking does not starve visible text. */
export const MIN_REASONING_MAX_TOKENS = 512;

export class NativeProviderHttpError extends Error {
  constructor(
    public readonly provider: ProviderId,
    public readonly status: number,
    message: string,
    public readonly accountId?: GoogleAccountId,
  ) {
    super(message);
    this.name = "NativeProviderHttpError";
  }
}

export function resolveGoogleApiKey(
  accountId: GoogleAccountId = "google_account_a",
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  switch (accountId) {
    case "google_account_a":
      return env.GEMINI_API_KEY?.trim() || env.GOOGLE_API_KEY_A?.trim() || undefined;
    case "google_account_b":
      return env.GEMINI_API_KEY_B?.trim() || env.GOOGLE_API_KEY_B?.trim() || undefined;
    case "google_account_c":
      return env.GEMINI_API_KEY_C?.trim() || env.GOOGLE_API_KEY_C?.trim() || undefined;
  }
}

function extractTextContent(content: OpenRouterChatMessage["content"]): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("\n");
}

interface GeminiPart {
  text?: string;
  inlineData?: { mimeType: string; data: string };
  functionCall?: { name?: string; args?: unknown };
  functionResponse?: { name?: string; response?: unknown };
  thoughtSignature?: string;
}

/**
 * Extracts a Gemini thought signature from OpenAI-compatible provider metadata.
 * Gemini 3+ thinking models require the exact signature to be echoed on functionCall
 * parts when a tool result is sent back, otherwise the API rejects the continuation.
 */
function extractThoughtSignature(extraContent: unknown): string | undefined {
  if (!extraContent || typeof extraContent !== "object") return undefined;
  const google = (extraContent as { google?: { thought_signature?: unknown } }).google;
  const signature = google?.thought_signature;
  return typeof signature === "string" && signature.length > 0 ? signature : undefined;
}

function geminiThoughtSignatureExtraContent(signature: string | undefined): Record<string, unknown> | undefined {
  if (!signature) return undefined;
  return { google: { thought_signature: signature } };
}

async function readErrorDetail(res: Response, apiKey?: string): Promise<string> {
  try {
    const raw = await res.text();
    let detail = raw;
    try {
      const parsed = JSON.parse(raw) as { error?: { message?: string } | string; message?: string };
      if (typeof parsed.error === "string") detail = parsed.error;
      else if (parsed.error && typeof parsed.error.message === "string") detail = parsed.error.message;
      else if (typeof parsed.message === "string") detail = parsed.message;
    } catch {
      // Plain-text provider error body; use as-is.
    }
    const cleaned = apiKey ? detail.split(apiKey).join("[redacted]") : detail;
    return cleaned.replace(/\s+/g, " ").trim().slice(0, 240);
  } catch {
    return "";
  }
}

interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

function toGeminiParts(content: OpenRouterChatMessage["content"]): GeminiPart[] {
  if (typeof content === "string") return content.length > 0 ? [{ text: content }] : [];
  if (!Array.isArray(content)) return [];
  const parts: GeminiPart[] = [];
  for (const part of content) {
    if (part.type === "text") {
      if (part.text.length > 0) parts.push({ text: part.text });
    } else if (part.type === "image_url") {
      const m = part.image_url.url.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
      if (m) {
        parts.push({ inlineData: { mimeType: m[1], data: m[2] } });
      }
    }
  }
  return parts;
}

function pushGeminiContent(contents: GeminiContent[], role: GeminiContent["role"], parts: GeminiPart[]): void {
  if (parts.length === 0) return;
  const last = contents[contents.length - 1];
  if (last && last.role === role) {
    const merged: GeminiContent = { role, parts: [...last.parts, ...parts] };
    contents[contents.length - 1] = merged;
    return;
  }
  contents.push({ role, parts });
}

function parseToolArgumentsObject(raw: string | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Provider continuation messages always carry serialized objects; keep a valid Struct if not.
  }
  return {};
}

function toFunctionResponse(content: OpenRouterChatMessage["content"]): Record<string, unknown> {
  const text = extractTextContent(content);
  if (!text.trim()) return { result: "" };
  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { result: parsed };
  } catch {
    return { result: text };
  }
}

const GEMINI_THINKING_BUDGETS: Record<ReasoningEffortLevel, number> = {
  low: 512,
  medium: 2048,
  high: 8192,
  xhigh: 16384,
};

/**
 * Translates canonical Studio reasoning effort into Google Gemini `thinkingConfig`.
 * Returns `undefined` for non-thinking models so unsupported parameters are never sent.
 */
export function toGeminiThinkingConfig(
  model: string,
  effort?: ReasoningEffortLevel,
): { thinkingBudget: number } | undefined {
  if (!effort) return undefined;
  const isThinkingFamily = /gemini-(?:2\.5|3(?:\.\d+)?|4(?:\.\d+)?|helium|hydrogen|neon|argon|carbon)/i.test(model)
    && !/tts|image|embed/i.test(model);
  if (!isThinkingFamily) return undefined;
  return { thinkingBudget: GEMINI_THINKING_BUDGETS[effort] };
}

function buildGeminiRequestBody(payload: OpenRouterRequestPayload): Record<string, unknown> {
  const systemChunks: string[] = [];
  const contents: GeminiContent[] = [];
  const toolNamesByCallId = new Map<string, string>();

  for (const msg of payload.messages) {
    if (msg.role === "system") {
      const txt = extractTextContent(msg.content);
      if (txt) systemChunks.push(txt);
      continue;
    }
    if (msg.role === "tool") {
      const callId = msg.tool_call_id ?? "";
      const name = toolNamesByCallId.get(callId) ?? "tool";
      pushGeminiContent(contents, "user", [{
        functionResponse: {
          name,
          response: toFunctionResponse(msg.content),
        },
      }]);
      continue;
    }
    if (msg.role === "assistant") {
      const parts = toGeminiParts(msg.content);
      for (const call of msg.tool_calls ?? []) {
        const name = call.function.name;
        toolNamesByCallId.set(call.id, name);
        const thoughtSignature = extractThoughtSignature(call.extra_content);
        parts.push({
          functionCall: {
            name,
            args: parseToolArgumentsObject(call.function.arguments),
          },
          ...(thoughtSignature ? { thoughtSignature } : {}),
        });
      }
      pushGeminiContent(contents, "model", parts);
      continue;
    }
    pushGeminiContent(contents, "user", toGeminiParts(msg.content));
  }
  if (contents.length === 0) {
    contents.push({ role: "user", parts: [{ text: "" }] });
  }

  const generationConfig: Record<string, unknown> = {};
  const thinkingConfig = toGeminiThinkingConfig(payload.model, payload.reasoning?.effort);
  if (thinkingConfig) {
    generationConfig.thinkingConfig = thinkingConfig;
  }
  if (typeof payload.max_tokens === "number" && Number.isFinite(payload.max_tokens) && payload.max_tokens > 0) {
    const requestedMax = Math.floor(payload.max_tokens);
    generationConfig.maxOutputTokens = thinkingConfig
      ? Math.max(requestedMax, thinkingConfig.thinkingBudget + 256)
      : requestedMax;
  }
  if (payload.response_format?.type === "json_object" || payload.response_format?.type === "json_schema") {
    generationConfig.responseMimeType = "application/json";
  }

  const body: Record<string, unknown> = {
    contents,
    ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
    ...(systemChunks.length > 0
      ? { systemInstruction: { parts: [{ text: systemChunks.join("\n\n") }] } }
      : {}),
  };

  if (Array.isArray(payload.tools) && payload.tools.length > 0) {
    const declarations = payload.tools
      .map((t) => {
        const fn = (t as { function?: { name?: string; description?: string; parameters?: Record<string, unknown> } })?.function;
        if (!fn?.name) return null;
        return {
          name: fn.name,
          description: fn.description ?? "",
          ...(fn.parameters ? { parameters: fn.parameters } : {}),
        };
      })
      .filter(Boolean);
    if (declarations.length > 0) {
      body.tools = [{ functionDeclarations: declarations }];
    }
  }

  return body;
}

/**
 * Converts a Gemini SSE stream (`:streamGenerateContent?alt=sse`) into LibreChat/OpenAI-compatible SSE.
 * Buffers split TCP frames and rejects empty/no-content completions rather than emitting a fake success.
 */
function normalizeGeminiSseToOpenAiSse(geminiRes: Response, model: string): Response {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const id = `chatcmpl-gemini-${Date.now()}`;
  const created = Math.floor(Date.now() / 1000);

  if (!geminiRes.body) {
    throw new NativeProviderHttpError("google", 502, "Gemini returned an empty response stream.");
  }

  const reader = geminiRes.body.getReader();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let buffer = "";
      let sawVisible = false;
      let sawToolCall = false;
      let toolCallIndex = 0;
      let lastFinishReason: string | undefined;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (value) buffer += decoder.decode(value, { stream: !done });
          const lines = buffer.split(/\r?\n/);
          buffer = done ? "" : (lines.pop() ?? "");

          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            const raw = line.slice(5).trim();
            if (!raw) continue;
            let parsed: Record<string, unknown>;
            try {
              parsed = JSON.parse(raw) as Record<string, unknown>;
            } catch {
              continue;
            }
            const candidates = Array.isArray(parsed.candidates) ? parsed.candidates : [];
            const first = candidates[0] as { content?: { parts?: GeminiPart[] }; finishReason?: string } | undefined;
            if (first?.finishReason) lastFinishReason = first.finishReason;
            const parts = first?.content?.parts ?? [];
            for (const part of parts) {
              if (typeof part.text === "string" && part.text.length > 0) {
                sawVisible = true;
                const chunk = {
                  id,
                  object: "chat.completion.chunk",
                  created,
                  model,
                  choices: [{ index: 0, delta: { content: part.text }, finish_reason: null }],
                };
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
              }
              if (part.functionCall && typeof part.functionCall.name === "string" && part.functionCall.name.trim()) {
                sawToolCall = true;
                const idx = toolCallIndex++;
                const args = part.functionCall.args && typeof part.functionCall.args === "object"
                  ? part.functionCall.args
                  : {};
                const extraContent = geminiThoughtSignatureExtraContent(part.thoughtSignature);
                const chunk = {
                  id,
                  object: "chat.completion.chunk",
                  created,
                  model,
                  choices: [{
                    index: 0,
                    delta: {
                      tool_calls: [{
                        index: idx,
                        id: `call_gemini_${created}_${idx}`,
                        type: "function",
                        function: {
                          name: part.functionCall.name,
                          arguments: JSON.stringify(args),
                        },
                        ...(extraContent ? { extra_content: extraContent } : {}),
                      }],
                    },
                    finish_reason: null,
                  }],
                };
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
              }
            }
          }
          if (done) break;
        }
        if (sawVisible || sawToolCall) {
          const finishReason = sawToolCall
            ? "tool_calls"
            : lastFinishReason === "MAX_TOKENS"
              ? "length"
              : "stop";
          const finalChunk = {
            id,
            object: "chat.completion.chunk",
            created,
            model,
            choices: [{ index: 0, delta: {}, finish_reason: finishReason }],
          };
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(finalChunk)}\n\ndata: [DONE]\n\n`));
        } else {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ error: { message: "Gemini returned no visible content." } })}\n\n`),
          );
        }
      } finally {
        reader.releaseLock();
        controller.close();
      }
    },
    cancel() {
      void reader.cancel();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

function normalizeGeminiJsonToOpenAiJson(body: Record<string, unknown>, model: string): Response {
  const candidates = Array.isArray(body.candidates) ? body.candidates : [];
  const first = candidates[0] as { content?: { parts?: GeminiPart[] }; finishReason?: string } | undefined;
  const parts = first?.content?.parts ?? [];
  const text = parts
    .map((p) => (typeof p.text === "string" ? p.text : ""))
    .join("");
  const created = Math.floor(Date.now() / 1000);
  const toolCalls = parts.flatMap((p) => {
    if (!p.functionCall || typeof p.functionCall.name !== "string" || !p.functionCall.name.trim()) return [];
    return [{
      id: "",
      type: "function" as const,
      name: p.functionCall.name,
      args: p.functionCall.args && typeof p.functionCall.args === "object" ? p.functionCall.args : {},
      thoughtSignature: typeof p.thoughtSignature === "string" ? p.thoughtSignature : undefined,
    }];
  }).map((call, idx) => {
    const extraContent = geminiThoughtSignatureExtraContent(call.thoughtSignature);
    return {
      id: `call_gemini_${created}_${idx}`,
      type: call.type,
      function: {
        name: call.name,
        arguments: JSON.stringify(call.args),
      },
      ...(extraContent ? { extra_content: extraContent } : {}),
    };
  });
  const usageMeta = body.usageMetadata as
    | { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number }
    | undefined;

  return new Response(
    JSON.stringify({
      id: `chatcmpl-gemini-${Date.now()}`,
      object: "chat.completion",
      created,
      model,
      choices: [
        {
          index: 0,
          message: {
            role: "assistant",
            content: text.length > 0 ? text : toolCalls.length > 0 ? null : text,
            ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
          },
          finish_reason: toolCalls.length > 0
            ? "tool_calls"
            : first?.finishReason === "MAX_TOKENS"
              ? "length"
              : "stop",
        },
      ],
      ...(usageMeta
        ? {
            usage: {
              prompt_tokens: usageMeta.promptTokenCount ?? 0,
              completion_tokens: usageMeta.candidatesTokenCount ?? 0,
              total_tokens: usageMeta.totalTokenCount ?? 0,
            },
          }
        : {}),
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

export interface NativeInvokeOptions {
  provider: ProviderId;
  accountId?: GoogleAccountId;
  payload: OpenRouterRequestPayload;
  apiKey?: string;
  signal?: AbortSignal;
  fetcher?: typeof fetch;
  env?: Record<string, string | undefined>;
}

/**
 * Native direct Google Gemini REST adapter supporting Accounts A -> B -> C.
 */
export async function invokeNativeGemini(opts: Omit<NativeInvokeOptions, "provider">): Promise<Response> {
  const accountId = opts.accountId ?? "google_account_a";
  const apiKey = opts.apiKey ?? resolveGoogleApiKey(accountId, opts.env);
  if (!apiKey) {
    throw new NativeProviderHttpError("google", 401, `Google Gemini key is not configured for ${accountId}.`, accountId);
  }
  if (!opts.fetcher) {
    assertLiveProviderAllowed("google");
  }
  const fetcher = opts.fetcher ?? fetch;
  const cleanModel = opts.payload.model.replace(/^models\//, "");
  const method = opts.payload.stream ? "streamGenerateContent?alt=sse&" : "generateContent?";
  const url = `${GEMINI_BASE_URL}/models/${encodeURIComponent(cleanModel)}:${method}key=${encodeURIComponent(apiKey)}`;

  const res = await fetcher(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildGeminiRequestBody(opts.payload)),
    signal: opts.signal,
  });

  if (!res.ok) {
    const detail = await readErrorDetail(res, apiKey);
    throw new NativeProviderHttpError(
      "google",
      res.status,
      `Gemini (${accountId}) returned HTTP ${res.status}${detail ? `: ${detail}` : "."}`,
      accountId,
    );
  }

  if (opts.payload.stream) {
    return normalizeGeminiSseToOpenAiSse(res, cleanModel);
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return normalizeGeminiJsonToOpenAiJson(json, cleanModel);
}

/**
 * Native direct Groq OpenAI-compatible adapter.
 */
export async function invokeNativeGroq(opts: Omit<NativeInvokeOptions, "provider">): Promise<Response> {
  const apiKey = opts.apiKey ?? (opts.env ?? process.env).GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new NativeProviderHttpError("groq", 401, "GROQ_API_KEY is not configured.");
  }
  if (!opts.fetcher) {
    assertLiveProviderAllowed("groq");
  }
  const fetcher = opts.fetcher ?? fetch;
  const { reasoning: _omitReasoning, plugins: _omitPlugins, ...cleanPayload } = opts.payload;
  void _omitReasoning;
  void _omitPlugins;

  const res = await fetcher(`${GROQ_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(cleanPayload),
    signal: opts.signal,
  });

  if (!res.ok) {
    const detail = await readErrorDetail(res, apiKey);
    throw new NativeProviderHttpError("groq", res.status, `Groq returned HTTP ${res.status}${detail ? `: ${detail}` : "."}`);
  }
  return res;
}

/**
 * Native direct NVIDIA NIM OpenAI-compatible adapter.
 * Ensures a minimum token floor for reasoning models so thinking tokens do not starve visible output.
 */
export async function invokeNativeNvidia(opts: Omit<NativeInvokeOptions, "provider">): Promise<Response> {
  const apiKey = opts.apiKey ?? (opts.env ?? process.env).NVIDIA_API_KEY?.trim();
  if (!apiKey) {
    throw new NativeProviderHttpError("nvidia", 401, "NVIDIA_API_KEY is not configured.");
  }
  if (!opts.fetcher) {
    assertLiveProviderAllowed("nvidia");
  }
  const fetcher = opts.fetcher ?? fetch;
  const isReasoningModel = /nemotron|reasoning|r1|thinking/i.test(opts.payload.model);
  const maxTokens = isReasoningModel
    ? Math.max(opts.payload.max_tokens ?? MIN_REASONING_MAX_TOKENS, MIN_REASONING_MAX_TOKENS)
    : opts.payload.max_tokens;

  const { reasoning: _omitReasoning, plugins: _omitPlugins, ...rest } = opts.payload;
  void _omitReasoning;
  void _omitPlugins;

  const res = await fetcher(`${NVIDIA_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      ...rest,
      ...(typeof maxTokens === "number" ? { max_tokens: maxTokens } : {}),
    }),
    signal: opts.signal,
  });

  if (!res.ok) {
    const detail = await readErrorDetail(res, apiKey);
    throw new NativeProviderHttpError("nvidia", res.status, `NVIDIA returned HTTP ${res.status}${detail ? `: ${detail}` : "."}`);
  }
  return res;
}

/**
 * Single provider-native dispatcher used by `completions-handler.ts` and `executeWithModelRouting()`.
 * Never exposes API keys or authorization headers in thrown errors.
 */
export async function invokeNativeProviderChat(opts: NativeInvokeOptions): Promise<Response> {
  switch (opts.provider) {
    case "google":
      return invokeNativeGemini(opts);
    case "groq":
      return invokeNativeGroq(opts);
    case "nvidia":
      return invokeNativeNvidia(opts);
    case "openrouter":
      return invokeOpenRouterChat({
        apiKey: opts.apiKey,
        payload: opts.payload,
        signal: opts.signal,
        fetcher: opts.fetcher,
      });
  }
}
