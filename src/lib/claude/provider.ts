import "server-only";
import { z } from "zod";
import {
  validateReasoningEffort,
  type ClaudeModelId,
  type ClaudeModelSpec,
  type ReasoningEffort,
} from "./registry";

export type ClaudeContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: "image/png" | "image/jpeg" | "image/webp"; data: string } }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean };

export type ClaudeMessage = {
  role: "user" | "assistant";
  content: string | ClaudeContentBlock[];
};

export type ClaudeToolDefinition = {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
};

export type ClaudeUsage = {
  modelId: ClaudeModelId;
  effort: ReasoningEffort;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
  status: "ok" | "error" | "cancelled";
};

export type ClaudeErrorCode =
  | "invalid_api_key"
  | "model_unavailable"
  | "unsupported_effort"
  | "rate_limited"
  | "insufficient_credits"
  | "context_exceeded"
  | "timeout"
  | "network_error"
  | "invalid_response"
  | "cancelled"
  | "provider_error";

export class ClaudeProviderError extends Error {
  constructor(
    public readonly code: ClaudeErrorCode,
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "ClaudeProviderError";
  }
}

export type ClaudeRequestInput = {
  modelId: ClaudeModelId;
  effort: ReasoningEffort;
  system?: string;
  messages: ClaudeMessage[];
  tools?: ClaudeToolDefinition[];
  maxTokens?: number;
  signal?: AbortSignal;
  apiKey?: string;
  fetcher?: typeof fetch;
};

export type ClaudeResponse = {
  id: string;
  model: string;
  stopReason: string | null;
  content: ClaudeContentBlock[];
  text: string;
  toolUses: { id: string; name: string; input: Record<string, unknown> }[];
  usage: ClaudeUsage;
};

export function estimateClaudeCostUsd(
  spec: ClaudeModelSpec,
  usage: { inputTokens: number; outputTokens: number; cacheReadTokens?: number; cacheCreationTokens?: number },
): number {
  const p = spec.pricingUsdPerMillion;
  const cost =
    (usage.inputTokens * p.input +
      usage.outputTokens * p.output +
      (usage.cacheReadTokens ?? 0) * p.cacheRead +
      (usage.cacheCreationTokens ?? 0) * p.cacheCreation) /
    1_000_000;
  return Number(cost.toFixed(6));
}

export function buildClaudeRequestPayload(input: ClaudeRequestInput, spec: ClaudeModelSpec) {
  return {
    model: spec.apiModelId,
    max_tokens: Math.min(input.maxTokens ?? spec.maxOutputTokens, spec.maxOutputTokens),
    thinking: { type: "adaptive" as const },
    output_config: { effort: input.effort },
    ...(input.system ? { system: input.system } : {}),
    ...(input.tools?.length ? { tools: input.tools } : {}),
    messages: input.messages,
  };
}

function mapHttpError(status: number, bodyText: string): ClaudeProviderError {
  if (status === 401) return new ClaudeProviderError("invalid_api_key", "Anthropic API key is invalid or missing.", status);
  if (status === 402) return new ClaudeProviderError("insufficient_credits", "Anthropic account has insufficient credits.", status);
  if (status === 404) return new ClaudeProviderError("model_unavailable", "Selected Claude model is unavailable.", status);
  if (status === 429) return new ClaudeProviderError("rate_limited", "Anthropic rate limit reached. Try again or switch models.", status);
  if (status === 400 && /context|token|too long/i.test(bodyText)) {
    return new ClaudeProviderError("context_exceeded", "Request exceeds the selected Claude model's context limit.", status);
  }
  if (status === 400 && /effort|thinking/i.test(bodyText)) {
    return new ClaudeProviderError("unsupported_effort", "Selected reasoning effort is not supported by this model.", status);
  }
  return new ClaudeProviderError("provider_error", `Anthropic API returned HTTP ${status}.`, status);
}

const AnthropicResponseSchema = z.object({
  id: z.string(),
  model: z.string(),
  stop_reason: z.string().nullable().optional(),
  content: z.array(z.record(z.string(), z.unknown())),
  usage: z.object({
    input_tokens: z.number().int().nonnegative(),
    output_tokens: z.number().int().nonnegative(),
    cache_read_input_tokens: z.number().int().nonnegative().optional(),
    cache_creation_input_tokens: z.number().int().nonnegative().optional(),
  }),
});

/**
 * Centralized Anthropic Claude Messages API client.
 * Never silently falls back to another model or provider.
 */
export async function invokeClaude(input: ClaudeRequestInput): Promise<ClaudeResponse> {
  const check = validateReasoningEffort(input.modelId, input.effort);
  if (!check.ok) {
    throw new ClaudeProviderError("unsupported_effort", check.error);
  }
  const apiKey = (input.apiKey ?? process.env.ANTHROPIC_API_KEY ?? "").trim();
  if (!apiKey) {
    throw new ClaudeProviderError("invalid_api_key", "ANTHROPIC_API_KEY is not configured on the server.");
  }

  const startedAt = Date.now();
  const fetcher = input.fetcher ?? fetch;
  const payload = buildClaudeRequestPayload(input, check.spec);

  let response: Response;
  try {
    response = await fetcher("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: input.signal,
    });
  } catch (cause) {
    if (input.signal?.aborted) {
      throw new ClaudeProviderError("cancelled", "Claude request was cancelled.");
    }
    if (cause instanceof Error && /timeout|abort/i.test(cause.name)) {
      throw new ClaudeProviderError("timeout", "Claude request timed out.");
    }
    throw new ClaudeProviderError("network_error", "Network error while contacting Anthropic API.");
  }

  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");
    throw mapHttpError(response.status, bodyText);
  }

  const rawJson = await response.json().catch(() => null);
  const parsed = AnthropicResponseSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new ClaudeProviderError("invalid_response", "Anthropic API returned an unreadable response.");
  }

  const content = parsed.data.content as ClaudeContentBlock[];
  const text = content
    .filter((b): b is Extract<ClaudeContentBlock, { type: "text" }> => b.type === "text" && typeof b.text === "string")
    .map((b) => b.text)
    .join("");
  const toolUses = content
    .filter((b): b is Extract<ClaudeContentBlock, { type: "tool_use" }> => b.type === "tool_use")
    .map((b) => ({ id: b.id, name: b.name, input: b.input }));

  const inputTokens = parsed.data.usage.input_tokens;
  const outputTokens = parsed.data.usage.output_tokens;
  const cacheReadTokens = parsed.data.usage.cache_read_input_tokens ?? 0;
  const cacheCreationTokens = parsed.data.usage.cache_creation_input_tokens ?? 0;

  return {
    id: parsed.data.id,
    model: parsed.data.model,
    stopReason: parsed.data.stop_reason ?? null,
    content,
    text,
    toolUses,
    usage: {
      modelId: check.spec.id,
      effort: check.effort,
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheCreationTokens,
      estimatedCostUsd: estimateClaudeCostUsd(check.spec, {
        inputTokens,
        outputTokens,
        cacheReadTokens,
        cacheCreationTokens,
      }),
      latencyMs: Date.now() - startedAt,
      status: "ok",
    },
  };
}
