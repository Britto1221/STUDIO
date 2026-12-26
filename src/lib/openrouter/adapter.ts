import type { ReasoningEffortLevel } from "./registry";

export interface OpenRouterChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface OpenRouterPlugin {
  id: "web";
  max_results?: number;
}

export interface OpenRouterRequestPayload {
  model: string;
  messages: OpenRouterChatMessage[];
  reasoning?: { effort: ReasoningEffortLevel };
  plugins?: OpenRouterPlugin[];
  stream: boolean;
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

export async function invokeOpenRouterChat(opts: OpenRouterInvokeOptions): Promise<Response> {
  const apiKey = opts.apiKey ?? process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not configured.");
  }
  const baseUrl = (opts.baseUrl ?? process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1").replace(/\/$/, "");
  const fetcher = opts.fetcher ?? fetch;

  return fetcher(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(opts.payload),
    signal: opts.signal,
  });
}
