import "server-only";
import { applyPromptCaching, invokeOpenRouterChat } from "@/lib/openrouter/adapter";
import { validateReasoningEffort, type ClaudeModelId, type ClaudeModelSpec, type ReasoningEffort } from "./registry";

export type ClaudeContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: "image/png" | "image/jpeg" | "image/webp"; data: string } }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean }
  | { type: "thinking"; thinking: string; signature: string }
  | { type: "redacted_thinking"; data: string };

export type ClaudeMessage = { role: "user" | "assistant"; content: string | ClaudeContentBlock[] };
export type ClaudeToolDefinition = { name: string; description: string; input_schema: Record<string, unknown> };
export type ClaudeUsage = {
  modelId: ClaudeModelId; effort: ReasoningEffort; inputTokens: number; outputTokens: number;
  cacheReadTokens: number; cacheCreationTokens: number; estimatedCostUsd: number; latencyMs: number; status: "ok" | "error" | "cancelled";
};
export type ClaudeErrorCode = "invalid_api_key" | "model_unavailable" | "unsupported_effort" | "rate_limited" | "insufficient_credits" | "context_exceeded" | "timeout" | "network_error" | "invalid_response" | "cancelled" | "provider_error";
export class ClaudeProviderError extends Error {
  constructor(public readonly code: ClaudeErrorCode, message: string, public readonly status?: number) {
    super(message);
    this.name = "ClaudeProviderError";
  }
}
export type ClaudeRequestInput = {
  modelId: ClaudeModelId; effort: ReasoningEffort; system?: string; messages: ClaudeMessage[];
  tools?: ClaudeToolDefinition[]; maxTokens?: number; signal?: AbortSignal; apiKey?: string; fetcher?: typeof fetch;
};
export type ClaudeResponse = {
  id: string; model: string; stopReason: string | null; content: ClaudeContentBlock[]; text: string;
  toolUses: { id: string; name: string; input: Record<string, unknown> }[]; usage: ClaudeUsage;
};
export type ClaudeStreamEvent = { type: "text_delta"; text: string } | { type: "tool_started"; name: string };

export function estimateClaudeCostUsd(spec: ClaudeModelSpec, usage: { inputTokens: number; outputTokens: number }): number {
  return Number(((usage.inputTokens * spec.pricingUsdPerMillion.input + usage.outputTokens * spec.pricingUsdPerMillion.output) / 1_000_000).toFixed(6));
}

type RouterMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content?: string | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string; detail: "auto" } })[];
  tool_call_id?: string;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
};

function asRouterMessages(input: ClaudeRequestInput): RouterMessage[] {
  const messages: RouterMessage[] = input.system ? [{ role: "system", content: input.system }] : [];
  for (const message of input.messages) {
    if (typeof message.content === "string") { messages.push({ role: message.role, content: message.content }); continue; }
    const text: { type: "text"; text: string }[] = [];
    const images: { type: "image_url"; image_url: { url: string; detail: "auto" } }[] = [];
    const calls: NonNullable<RouterMessage["tool_calls"]> = [];
    const results: RouterMessage[] = [];
    for (const block of message.content) {
      if (block.type === "text") text.push({ type: "text", text: block.text });
      else if (block.type === "image") images.push({ type: "image_url", image_url: { url: `data:${block.source.media_type};base64,${block.source.data}`, detail: "auto" } });
      else if (block.type === "tool_use") calls.push({ id: block.id, type: "function", function: { name: block.name, arguments: JSON.stringify(block.input) } });
      else if (block.type === "tool_result") results.push({ role: "tool", tool_call_id: block.tool_use_id, content: block.content });
      else if (block.type === "thinking") text.push({ type: "text", text: block.thinking });
    }
    const content = [...text, ...images];
    if (content.length || calls.length) messages.push({ role: message.role, ...(content.length ? { content } : {}), ...(calls.length ? { tool_calls: calls } : {}) });
    messages.push(...results);
  }
  return messages;
}

export function buildClaudeRequestPayload(input: ClaudeRequestInput, spec: ClaudeModelSpec) {
  const effort = validateReasoningEffort(input.modelId, input.effort);
  if (!effort.ok) throw new ClaudeProviderError("unsupported_effort", effort.error);
  const hasImages = input.messages.some((message) => Array.isArray(message.content) && message.content.some((block) => block.type === "image"));
  if (hasImages && !spec.capabilities?.imageInput) throw new ClaudeProviderError("model_unavailable", `${spec.displayName} does not support image input.`);
  if (input.tools?.length && !spec.capabilities?.tools) throw new ClaudeProviderError("unsupported_effort", `${spec.displayName} does not support Studio tool calling.`);
  const cached = applyPromptCaching({
    modelId: spec.apiModelId,
    messages: asRouterMessages(input),
  });
  return {
    model: spec.apiModelId,
    messages: cached.messages,
    ...(input.tools?.length ? {
      tools: input.tools.map((tool) => ({ type: "function", function: { name: tool.name, description: tool.description, parameters: tool.input_schema } })),
    } : {}),
    ...(spec.capabilities?.reasoning ? { reasoning: { effort: input.effort } } : {}),
    ...(input.maxTokens ? { max_tokens: Math.min(input.maxTokens, spec.maxOutputTokens) } : {}),
    stream: true,
    stream_options: { include_usage: true },
  };
}

function providerError(status: number, detail: string) {
  if (status === 401 || status === 403) return new ClaudeProviderError("invalid_api_key", "OpenRouter rejected the configured server credentials.", status);
  if (status === 402) return new ClaudeProviderError("insufficient_credits", "OpenRouter reports insufficient account credits.", status);
  if (status === 404) return new ClaudeProviderError("model_unavailable", "The selected OpenRouter model is unavailable.", status);
  if (status === 429) return new ClaudeProviderError("rate_limited", "OpenRouter rate limit reached. Try later or select another model.", status);
  if (status === 400 && /context|token|too long/i.test(detail)) return new ClaudeProviderError("context_exceeded", "Request exceeds the selected model's context limit.", status);
  if (status === 400 && /reasoning|effort/i.test(detail)) return new ClaudeProviderError("unsupported_effort", "The selected model rejected this reasoning setting.", status);
  return new ClaudeProviderError("provider_error", `OpenRouter returned HTTP ${status}.`, status);
}

function object(value: unknown): Record<string, unknown> { return value && typeof value === "object" ? value as Record<string, unknown> : {}; }
function number(value: unknown): number { return typeof value === "number" && Number.isFinite(value) ? value : 0; }

export async function invokeClaude(input: ClaudeRequestInput): Promise<ClaudeResponse> { return streamClaude(input, () => undefined); }

/** OpenRouter SSE adapter that retains Studio's tool-loop contract. */
export async function streamClaude(input: ClaudeRequestInput, onEvent: (event: ClaudeStreamEvent) => void): Promise<ClaudeResponse> {
  const checked = validateReasoningEffort(input.modelId, input.effort);
  if (!checked.ok) throw new ClaudeProviderError("unsupported_effort", checked.error);
  if (!input.apiKey && !process.env.OPENROUTER_API_KEY?.trim()) throw new ClaudeProviderError("invalid_api_key", "OPENROUTER_API_KEY is not configured on the server.");
  const payload = buildClaudeRequestPayload(input, checked.spec);
  const startedAt = Date.now();
  let response: Response;
  try {
    response = await invokeOpenRouterChat({ apiKey: input.apiKey, fetcher: input.fetcher, signal: input.signal, payload });
  } catch (error) {
    if (input.signal?.aborted) throw new ClaudeProviderError("cancelled", "The OpenRouter request was cancelled.");
    if (error instanceof Error && /Blocked unmocked live provider/.test(error.message)) throw error;
    if (error instanceof Error && /OPENROUTER_API_KEY/.test(error.message)) throw new ClaudeProviderError("invalid_api_key", "OPENROUTER_API_KEY is not configured on the server.");
    throw new ClaudeProviderError("network_error", "Network error while contacting OpenRouter.");
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw providerError(response.status, detail);
  }
  if (!response.body) throw new ClaudeProviderError("invalid_response", "OpenRouter returned no response stream.");

  const textParts: string[] = [];
  const toolCalls = new Map<number, { id: string; name: string; arguments: string }>();
  let usage: Record<string, unknown> = {};
  let model = checked.spec.apiModelId;
  let id = "openrouter-response";
  let stopReason: string | null = null;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        const data = frame.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
        if (!data || data === "[DONE]") continue;
        let chunk: Record<string, unknown>;
        try { chunk = object(JSON.parse(data)); } catch { continue; }
        id = typeof chunk.id === "string" ? chunk.id : id;
        model = typeof chunk.model === "string" ? chunk.model : model;
        if (chunk.usage) usage = object(chunk.usage);
        const choice = object(Array.isArray(chunk.choices) ? chunk.choices[0] : null);
        if (typeof choice.finish_reason === "string") stopReason = choice.finish_reason;
        const delta = object(choice.delta);
        if (typeof delta.content === "string" && delta.content) { textParts.push(delta.content); onEvent({ type: "text_delta", text: delta.content }); }
        const deltas = Array.isArray(delta.tool_calls) ? delta.tool_calls : [];
        for (const raw of deltas) {
          const tool = object(raw); const index = typeof tool.index === "number" ? tool.index : 0;
          const current = toolCalls.get(index) ?? { id: "", name: "", arguments: "" };
          if (typeof tool.id === "string") current.id = tool.id;
          const fn = object(tool.function);
          if (typeof fn.name === "string") { current.name = fn.name; onEvent({ type: "tool_started", name: current.name }); }
          if (typeof fn.arguments === "string") current.arguments += fn.arguments;
          toolCalls.set(index, current);
        }
      }
      if (done) break;
    }
  } catch (error) {
    if (input.signal?.aborted) throw new ClaudeProviderError("cancelled", "The OpenRouter request was cancelled.");
    throw new ClaudeProviderError("network_error", error instanceof Error ? error.message : "OpenRouter stream failed.");
  } finally { reader.releaseLock(); }

  const content: ClaudeContentBlock[] = textParts.length ? [{ type: "text", text: textParts.join("") }] : [];
  // OpenRouter can stream a partial function payload before the output-token
  // limit is reached. Never hand a truncated call to Studio's tool executor.
  const parsedCalls = stopReason === "length" ? [] : [...toolCalls.values()].map((call, i) => {
    let args: Record<string, unknown> = {};
    try { args = object(JSON.parse(call.arguments || "{}")); } catch { throw new ClaudeProviderError("invalid_response", "OpenRouter returned malformed tool arguments."); }
    const id = call.id || `call-${i}`;
    content.push({ type: "tool_use", id, name: call.name, input: args });
    return { id, name: call.name, input: args };
  });
  const promptDetails = object(usage.prompt_tokens_details);
  const cacheReadTokens = number(
    usage.cache_read_input_tokens ?? promptDetails.cached_tokens ?? usage.cached_tokens,
  );
  const cacheCreationTokens = number(
    usage.cache_creation_input_tokens ?? promptDetails.cache_write_tokens,
  );
  const inputTokens = number(usage.prompt_tokens);
  const outputTokens = number(usage.completion_tokens);
  return {
    id, model, stopReason, content, text: textParts.join(""), toolUses: parsedCalls,
    usage: {
      modelId: input.modelId, effort: input.effort, inputTokens, outputTokens, cacheReadTokens, cacheCreationTokens,
      estimatedCostUsd: typeof usage.cost === "number" ? usage.cost : estimateClaudeCostUsd(checked.spec, { inputTokens, outputTokens }),
      latencyMs: Date.now() - startedAt, status: "ok",
    },
  };
}
