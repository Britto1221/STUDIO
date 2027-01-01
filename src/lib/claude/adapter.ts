import "server-only";
import { z } from "zod";
import {
  CritiqueResponseSchema,
  DesignResponseSchema,
  UnderstandResponseSchema,
  type AdapterCallInput,
  type AdapterCallOutput,
  type CoordinatorModelAdapter,
} from "@/lib/agent/coordinator";
import { DEFAULT_CLAUDE_CONFIG, type ClaudeModelId, type ReasoningEffort } from "./registry";
import { ClaudeProviderError, invokeClaude, type ClaudeContentBlock } from "./provider";

export class ClaudeJsonOutputError extends ClaudeProviderError {
  constructor(message: string, public readonly usage: ClaudeProviderErrorUsage) {
    super("invalid_response", message);
  }
}

export type ClaudeProviderErrorUsage = {
  tokensIn: number;
  tokensOut: number;
  thinkingTokens: number;
};

const STAGE_SCHEMAS: Record<string, z.ZodType<unknown>> = {
  understand: UnderstandResponseSchema,
  design: DesignResponseSchema,
  critique: CritiqueResponseSchema,
};

export async function invokeClaudeJson<T>(input: {
  modelId: ClaudeModelId;
  effort: ReasoningEffort;
  system: string;
  content: ClaudeContentBlock[];
  schema: z.ZodType<T>;
  maxTokens?: number;
  signal?: AbortSignal;
  apiKey?: string;
  fetcher?: typeof fetch;
}) {
  const res = await invokeClaude({
    modelId: input.modelId,
    effort: input.effort,
    system: `${input.system}\nReturn ONLY valid JSON matching the requested schema.`,
    messages: [{ role: "user", content: input.content }],
    maxTokens: input.maxTokens,
    signal: input.signal,
    apiKey: input.apiKey,
    fetcher: input.fetcher,
  });

  let parsedJson: unknown;
  const usage: ClaudeProviderErrorUsage = {
    tokensIn: res.usage.inputTokens + res.usage.cacheReadTokens + res.usage.cacheCreationTokens,
    tokensOut: res.usage.outputTokens,
    thinkingTokens: 0,
  };
  try {
    parsedJson = JSON.parse(res.text);
  } catch {
    throw new ClaudeJsonOutputError("OpenRouter model returned non-JSON output for a structured request.", usage);
  }

  const validated = input.schema.safeParse(parsedJson);
  if (!validated.success) {
    throw new ClaudeJsonOutputError("OpenRouter model JSON output failed schema validation.", usage);
  }

  return {
    data: validated.data,
    usage: res.usage,
  };
}

/**
 * Unified OpenRouter Coordinator adapter. Never silently changes model or provider.
 */
export function createClaudeCoordinatorAdapter(options: {
  modelId?: ClaudeModelId;
  effort?: ReasoningEffort;
  apiKey?: string;
  fetcher?: typeof fetch;
} = {}): CoordinatorModelAdapter {
  const modelId = options.modelId ?? DEFAULT_CLAUDE_CONFIG.modelId;
  const effort = options.effort ?? DEFAULT_CLAUDE_CONFIG.effort;

  return {
    provider: "openrouter",
    model: modelId,

    resolveTarget() {
      return { ok: true, provider: "openrouter", model: modelId };
    },

    async generate(input: AdapterCallInput): Promise<AdapterCallOutput> {
      const schema = STAGE_SCHEMAS[input.stage];
      if (!schema) {
        throw new ClaudeProviderError("provider_error", `Unsupported coordinator stage '${input.stage}'.`);
      }

      const content: ClaudeContentBlock[] = [
        { type: "text", text: JSON.stringify(input.promptContext) },
        ...(input.images ?? []).map((img) => ({
          type: "image" as const,
          source: { type: "base64" as const, media_type: img.mimeType, data: img.data },
        })),
      ];

      const res = await invokeClaudeJson({
        modelId,
        effort,
        system: `You are Studio's architectural intelligence (${input.stage} stage).`,
        content,
        schema,
        signal: input.signal,
        apiKey: options.apiKey,
        fetcher: options.fetcher,
      });

      return {
        rawJson: res.data,
        tokensIn: res.usage.inputTokens,
        tokensOut: res.usage.outputTokens,
        reasoningTokens: 0,
        elapsedMs: res.usage.latencyMs,
      };
    },
  };
}
