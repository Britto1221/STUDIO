/**
 * Published reference pricing (USD per 1M tokens) for supported Gemini models.
 * Used strictly for local quota estimation and accounting records, never as billing truth.
 * Thinking tokens are billed at output rate per Google Gemini API pricing.
 */
export type ModelPricing = {
  inputPerMillion: number;
  outputPerMillion: number;
  known: boolean;
};

const MODEL_PRICING: { match: RegExp; inputPerMillion: number; outputPerMillion: number }[] = [
  { match: /^(?:models\/)?gemini-4-hydrogen$/i, inputPerMillion: 1.5, outputPerMillion: 7.5 },
  { match: /^(?:models\/)?gemini-4-neon$/i, inputPerMillion: 3.0, outputPerMillion: 15.0 },
  { match: /2\.5-flash-lite/i, inputPerMillion: 0.1, outputPerMillion: 0.4 },
  { match: /2\.5-flash/i, inputPerMillion: 0.3, outputPerMillion: 2.5 },
  { match: /2\.5-pro/i, inputPerMillion: 1.25, outputPerMillion: 10.0 },
  { match: /3(?:\.\d+)?-flash/i, inputPerMillion: 0.3, outputPerMillion: 2.5 },
  { match: /3(?:\.\d+)?-pro/i, inputPerMillion: 1.25, outputPerMillion: 10.0 },
];

const FALLBACK_PRICING: ModelPricing = {
  inputPerMillion: 1.25,
  outputPerMillion: 10.0,
  known: false,
};

export function pricingForModel(model: string): ModelPricing {
  const hit = MODEL_PRICING.find((entry) => entry.match.test(model));
  if (!hit) return FALLBACK_PRICING;
  return { inputPerMillion: hit.inputPerMillion, outputPerMillion: hit.outputPerMillion, known: true };
}

export function estimateGeminiCostUsd(
  model: string,
  usage: { tokensIn?: number | null; tokensOut?: number | null; thinkingTokens?: number | null },
): number | null {
  const inTok = usage.tokensIn ?? null;
  const outTok = usage.tokensOut ?? null;
  const thinkTok = usage.thinkingTokens ?? null;
  if (inTok === null && outTok === null && thinkTok === null) return null;
  const rate = pricingForModel(model);
  const totalIn = Math.max(0, inTok ?? 0);
  const totalOut = Math.max(0, (outTok ?? 0) + (thinkTok ?? 0));
  const usd = (totalIn / 1_000_000) * rate.inputPerMillion + (totalOut / 1_000_000) * rate.outputPerMillion;
  return Number(usd.toFixed(6));
}
