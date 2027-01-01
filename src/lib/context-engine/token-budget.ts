import type { OpenRouterContentPart } from "@/lib/openrouter/adapter";
import type { OpenRouterModelEntry } from "@/lib/openrouter/registry";
import type { TokenBudgetAllocation } from "./types";

const DEFAULT_CONTEXT_WINDOW = 32768;
const DEFAULT_OUTPUT_RESERVE = 4096;
const IMAGE_PART_TOKENS = 765;

/**
 * Conservative fallback token estimator when provider-exact tokenizer is unavailable.
 * Uses ~3.5 chars/token plus per-message framing overhead and fixed image token estimate.
 */
export function estimateContentTokens(content: string | OpenRouterContentPart[]): number {
  try {
    if (typeof content === "string") {
      return Math.max(1, Math.ceil(content.length / 3.5) + 4);
    }
    let total = 4;
    for (const part of content) {
      if (part.type === "text" && typeof part.text === "string") {
        total += Math.ceil(part.text.length / 3.5);
      } else if (part.type === "image_url") {
        total += IMAGE_PART_TOKENS;
      }
    }
    return Math.max(1, total);
  } catch {
    return 256;
  }
}

export function calculateTokenBudget(
  model: OpenRouterModelEntry,
  options: {
    requestedMaxOutputTokens?: number;
    reservedSystemTokens?: number;
    hasTools?: boolean;
  } = {},
): TokenBudgetAllocation {
  const contextWindow = model.contextWindow ?? DEFAULT_CONTEXT_WINDOW;
  const maxOut = model.maxOutputTokens ?? DEFAULT_OUTPUT_RESERVE;
  const reservedOutputTokens = Math.min(
    options.requestedMaxOutputTokens ?? Math.min(DEFAULT_OUTPUT_RESERVE, Math.floor(contextWindow * 0.2)),
    maxOut,
    Math.floor(contextWindow * 0.4),
  );
  const reservedSystemTokens = Math.max(0, options.reservedSystemTokens ?? 0);
  const toolReserveTokens = options.hasTools && model.supportsTools ? Math.min(2048, Math.floor(contextWindow * 0.05)) : 0;
  const safetyMarginTokens = Math.max(512, Math.floor(contextWindow * 0.05));

  const availableInputBudget = Math.max(
    1024,
    contextWindow - reservedOutputTokens - reservedSystemTokens - toolReserveTokens - safetyMarginTokens,
  );

  return {
    modelDisplayName: model.displayName,
    contextWindow,
    reservedOutputTokens,
    reservedSystemTokens,
    toolReserveTokens,
    safetyMarginTokens,
    availableInputBudget,
    usedInputTokens: 0,
    estimatorMode: "conservative-char-ratio",
  };
}
