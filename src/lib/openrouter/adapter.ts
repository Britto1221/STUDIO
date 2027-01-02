import type { ReasoningEffortLevel } from "./registry";
import { assertLiveProviderAllowed } from "@/lib/security/live-test-guard";

export interface CacheControlDirective {
  type: "ephemeral";
  ttl?: "5m" | "1h";
}

export type OpenRouterContentPart =
  | { type: "text"; text: string; cache_control?: CacheControlDirective }
  | { type: "image_url"; image_url: { url: string; detail?: "auto" | "low" | "high" } };

export interface ProviderToolCallExtraContent {
  google?: { thought_signature?: string };
}

export interface OpenRouterToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
  /** Provider continuation metadata (e.g. Gemini thought signatures) echoed back verbatim. */
  extra_content?: ProviderToolCallExtraContent;
}

export interface OpenRouterChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content?: string | OpenRouterContentPart[];
  tool_call_id?: string;
  tool_calls?: OpenRouterToolCall[];
}

export interface OpenRouterPlugin {
  id: "web";
  max_results?: number;
}

export interface OpenRouterRequestPayload {
  model: string;
  messages: OpenRouterChatMessage[];
  reasoning?: { effort: ReasoningEffortLevel };
  response_format?: { type: "json_object" } | { type: "json_schema"; json_schema: Record<string, unknown> };
  tools?: unknown[];
  tool_choice?: unknown;
  max_tokens?: number;
  plugins?: OpenRouterPlugin[];
  stream: boolean;
  stream_options?: { include_usage?: boolean };
}

export function shouldEnableWebSearch(messageText: string, explicitFlag?: boolean): boolean {
  if (explicitFlag === true) return true;
  if (explicitFlag === false) return false;
  return /\b(search the web|web search|look up online|search online|find latest|current .* standards|recent .* codes)\b/i.test(
    messageText,
  );
}

export interface OpenRouterInvokeOptions {
  apiKey?: string;
  baseUrl?: string;
  payload: OpenRouterRequestPayload;
  signal?: AbortSignal;
  fetcher?: typeof fetch;
}

export interface PromptCachingResult {
  messages: OpenRouterChatMessage[];
  strategy: "anthropic_ephemeral" | "provider_default_prefix";
  cacheBreakpointsPlaced: number;
  estimatedCachedPrefixChars: number;
}

/**
 * Provider-aware prompt caching helper.
 * Places stable cache_control breakpoints only on Anthropic-compatible models
 * and keeps dynamic user turns strictly after the cached prefix.
 * Avoids caching tiny volatile prefixes where write cost outweighs reuse.
 */
export function applyPromptCaching(input: {
  modelId: string;
  messages: OpenRouterChatMessage[];
  minCacheChars?: number;
  ttl?: "5m" | "1h";
}): PromptCachingResult {
  const isAnthropic = /anthropic|claude/i.test(input.modelId);
  const minChars = input.minCacheChars ?? 2000;
  let stablePrefixChars = 0;
  let lastStableIndex = -1;

  for (let i = 0; i < input.messages.length; i++) {
    const msg = input.messages[i];
    if (msg.role !== "system") break;
    const text =
      typeof msg.content === "string"
        ? msg.content
        : Array.isArray(msg.content)
          ? msg.content.map((p) => (p.type === "text" ? p.text : "")).join("")
          : "";
    stablePrefixChars += text.length;
    lastStableIndex = i;
  }

  if (!isAnthropic || lastStableIndex < 0 || stablePrefixChars < minChars) {
    return {
      messages: input.messages,
      strategy: "provider_default_prefix",
      cacheBreakpointsPlaced: 0,
      estimatedCachedPrefixChars: stablePrefixChars,
    };
  }

  const directive: CacheControlDirective = input.ttl ? { type: "ephemeral", ttl: input.ttl } : { type: "ephemeral" };
  const messages = input.messages.map((msg, idx) => {
    if (idx !== lastStableIndex) return msg;
    if (typeof msg.content === "string") {
      return {
        ...msg,
        content: [{ type: "text" as const, text: msg.content, cache_control: directive }],
      };
    }
    if (Array.isArray(msg.content) && msg.content.length > 0) {
      const cloned = [...msg.content];
      const last = cloned[cloned.length - 1];
      if (last.type === "text") {
        cloned[cloned.length - 1] = { ...last, cache_control: directive };
      }
      return { ...msg, content: cloned };
    }
    return msg;
  });

  return {
    messages,
    strategy: "anthropic_ephemeral",
    cacheBreakpointsPlaced: 1,
    estimatedCachedPrefixChars: stablePrefixChars,
  };
}

export async function invokeOpenRouterChat(opts: OpenRouterInvokeOptions): Promise<Response> {
  const apiKey = opts.apiKey ?? process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not configured.");
  }
  const baseUrl = (opts.baseUrl ?? process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1").replace(/\/$/, "");
  if (!opts.fetcher) {
    assertLiveProviderAllowed("openrouter");
  }
  const fetcher = opts.fetcher ?? fetch;
  const cached = applyPromptCaching({
    modelId: opts.payload.model,
    messages: opts.payload.messages,
  });
  const payload: OpenRouterRequestPayload = {
    ...opts.payload,
    messages: cached.messages,
  };

  return fetcher(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
    signal: opts.signal,
  });
}
