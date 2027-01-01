import "server-only";

import type { AiConfig } from "@/lib/env";
import { CLAUDE_MODEL_REGISTRY, DEFAULT_CLAUDE_CONFIG, resolveClaudeModel } from "@/lib/claude/registry";

type Pricing = { inputPerMillion: number; outputPerMillion: number };

export type VisionAnalysisConfig = AiConfig & {
  provider: "openrouter";
  pricing?: Pricing;
};

/** Vision uses the same server-side OpenRouter key and model registry as native chat. */
export function visionAnalysisConfig(): VisionAnalysisConfig {
  const modelId = DEFAULT_CLAUDE_CONFIG.modelId;
  const model = resolveClaudeModel(modelId);
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  const requestedRecognition = process.env.AI_RECOGNITION;
  const recognition = requestedRecognition === "layout" || requestedRecognition === "multipass" || requestedRecognition === "single"
    ? requestedRecognition : "single";
  const requestedTimeout = Number(process.env.AI_TIMEOUT_MS);
  const timeoutMs = Number.isFinite(requestedTimeout) && requestedTimeout >= 20_000
    ? Math.min(requestedTimeout, 240_000) : 45_000;
  const requestedLayoutTimeout = Number(process.env.AI_LAYOUT_TIMEOUT_MS);
  const layoutTimeoutMs = Number.isFinite(requestedLayoutTimeout) && requestedLayoutTimeout >= 20_000
    ? Math.min(requestedLayoutTimeout, 240_000) : 180_000;
  const disabled = (reason: string): VisionAnalysisConfig => ({
    enabled: false,
    reason,
    provider: "openrouter",
    timeoutMs: 0,
    recognition,
  });

  if (process.env.STUDIO_SYNTHETIC_E2E === "1") return disabled("Live AI is disabled in synthetic tests.");
  if (!apiKey) return disabled("Configure OPENROUTER_API_KEY on the server to use Studio Vision.");
  if (!model) return disabled("The configured OpenRouter model is unavailable in Studio's model registry.");

  return {
    enabled: true,
    provider: "openrouter",
    apiKey,
    model: model.apiModelId,
    layoutModel: model.apiModelId,
    layoutTimeoutMs,
    timeoutMs,
    recognition,
    pricing: {
      inputPerMillion: CLAUDE_MODEL_REGISTRY[modelId].pricingUsdPerMillion.input,
      outputPerMillion: CLAUDE_MODEL_REGISTRY[modelId].pricingUsdPerMillion.output,
    },
  };
}

export function estimateVisionCost(
  pricing: Pricing,
  usage: { tokensIn?: number | null; tokensOut?: number | null; thinkingTokens?: number | null },
): number | null {
  if (usage.tokensIn == null || usage.tokensOut == null || usage.thinkingTokens == null) return null;
  const cost = (usage.tokensIn * pricing.inputPerMillion +
    (usage.tokensOut + usage.thinkingTokens) * pricing.outputPerMillion) / 1_000_000;
  return Number(cost.toFixed(6));
}
