import "server-only";

import { aiConfig, type AiConfig } from "@/lib/env";

type Pricing = { inputPerMillion: number; outputPerMillion: number };

export type VisionAnalysisConfig = AiConfig & {
  provider: "openai" | "gemini";
  pricing?: Pricing;
};

/** Drawing analysis defaults to OpenAI. Legacy Gemini use must be selected explicitly. */
export function visionAnalysisConfig(): VisionAnalysisConfig {
  const provider = process.env.STUDIO_VISION_PROVIDER || "openai";
  if (provider === "gemini") return { ...aiConfig(), provider };
  const disabled = (reason: string): VisionAnalysisConfig => ({
    enabled: false, reason, provider: "openai", timeoutMs: 0, recognition: "single",
  });
  if (provider !== "openai") return disabled("Unsupported drawing analysis provider.");
  if (process.env.STUDIO_SYNTHETIC_E2E === "1") return disabled("Live AI is disabled in synthetic tests.");
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const model = process.env.OPENAI_VISION_MODEL?.trim();
  const input = Number(process.env.OPENAI_VISION_INPUT_USD_PER_MILLION);
  const output = Number(process.env.OPENAI_VISION_OUTPUT_USD_PER_MILLION);
  if (!apiKey || !model || !Number.isFinite(input) || input <= 0 || !Number.isFinite(output) || output <= 0) {
    return disabled("Configure the OpenAI vision model, key and token prices on the server.");
  }
  return {
    enabled: true, provider: "openai", apiKey, model, layoutModel: model,
    timeoutMs: 120_000, layoutTimeoutMs: 120_000, recognition: "single",
    pricing: { inputPerMillion: input, outputPerMillion: output },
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
