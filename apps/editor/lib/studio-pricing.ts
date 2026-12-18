/**
 * Published reference pricing (USD per 1M tokens) for supported Gemini models.
 * Used strictly for local quota estimation and accounting records, never as billing truth.
 * Thinking tokens are billed at output rate per Google Gemini API pricing.
 */
export type ModelPricing = {
  inputPerMillion: number
  outputPerMillion: number
  cachedPerMillion?: number
  contextLimit: number
  known: boolean
}

const MODEL_PRICING: {
  match: RegExp
  inputPerMillion: number
  outputPerMillion: number
  cachedPerMillion?: number
  contextLimit: number
}[] = [
  {
    match: /^gpt-6\.2-sol$/,
    inputPerMillion: 2,
    outputPerMillion: 10,
    cachedPerMillion: 0.1,
    contextLimit: 272_000,
  },
  {
    match: /^gpt-6-luna$/,
    inputPerMillion: 0.1,
    outputPerMillion: 0.5,
    cachedPerMillion: 0.01,
    contextLimit: 272_000,
  },
  {
    match: /^(?:models\/)?gemini-4-hydrogen$/i,
    inputPerMillion: 1.5,
    outputPerMillion: 7.5,
    cachedPerMillion: 0.075,
    contextLimit: 1_048_576,
  },
  {
    match: /^(?:models\/)?gemini-4-neon$/i,
    inputPerMillion: 3.0,
    outputPerMillion: 15.0,
    contextLimit: 1_048_576,
  },
  {
    match: /2\.5-flash-lite/i,
    inputPerMillion: 0.1,
    outputPerMillion: 0.4,
    contextLimit: 1_048_576,
  },
  {
    match: /2\.5-flash/i,
    inputPerMillion: 0.3,
    outputPerMillion: 2.5,
    contextLimit: 1_048_576,
  },
  {
    match: /2\.5-pro/i,
    inputPerMillion: 1.25,
    outputPerMillion: 10.0,
    contextLimit: 1_048_576,
  },
  {
    match: /3(?:\.\d+)?-flash/i,
    inputPerMillion: 0.3,
    outputPerMillion: 2.5,
    contextLimit: 1_048_576,
  },
  {
    match: /3(?:\.\d+)?-pro/i,
    inputPerMillion: 1.25,
    outputPerMillion: 10.0,
    contextLimit: 1_048_576,
  },
]

const FALLBACK_PRICING: ModelPricing = {
  inputPerMillion: 1.25,
  outputPerMillion: 10.0,
  contextLimit: 1_048_576,
  known: false,
}

export function pricingForModel(model: string): ModelPricing {
  const hit = MODEL_PRICING.find((entry) => entry.match.test(model))
  if (!hit) return FALLBACK_PRICING
  return {
    inputPerMillion: hit.inputPerMillion,
    outputPerMillion: hit.outputPerMillion,
    cachedPerMillion: hit.cachedPerMillion,
    contextLimit: hit.contextLimit,
    known: true,
  }
}

/**
 * Documented conservative local fallback when `:countTokens` is unavailable:
 * - Every UTF-8 byte of text (system prompt, tool contracts, user prompt, scene, progress) is
 *   counted as 1 token (strictly above BPE token density).
 * - Each attached image reserves 4,096 tokens (above 2400px Gemini tiling).
 * - Plus 512 tokens framing margin, capped at the model context limit.
 */
export function conservativeInputTokens(
  request: {
    systemInstruction?: { parts?: { text?: string }[] }
    contents?: { parts?: { text?: string; inlineData?: { data?: string } }[] }[]
  },
  contextLimit = 1_048_576,
): number {
  const encoder = new TextEncoder()
  let bytes = 0
  let images = 0
  for (const part of request.systemInstruction?.parts ?? []) {
    if (part.text) bytes += encoder.encode(part.text).byteLength
  }
  for (const content of request.contents ?? []) {
    for (const part of content.parts ?? []) {
      if (part.text) bytes += encoder.encode(part.text).byteLength
      if (part.inlineData) images += 1
    }
  }
  return Math.min(contextLimit, Math.max(1, bytes + images * 4096 + 512))
}

export function minOutputReserveUsd(model: string, maxOutputTokens: number): number {
  const rate = pricingForModel(model)
  return Math.ceil(Math.max(0, maxOutputTokens) * rate.outputPerMillion) / 1_000_000
}

export function reserveUsd(model: string, inputTokens: number, maxOutputTokens: number): number {
  const rate = pricingForModel(model)
  return (
    Math.ceil(
      Math.max(0, inputTokens) * rate.inputPerMillion +
        Math.max(0, maxOutputTokens) * rate.outputPerMillion,
    ) / 1_000_000
  )
}

export function estimateGeminiCostUsd(
  model: string,
  usage: {
    cached?: number
    tokensIn?: number | null
    toolTokensIn?: number | null
    tokensOut?: number | null
    thinkingTokens?: number | null
  },
): number | null {
  const inTok = usage.tokensIn ?? null
  const toolTok = usage.toolTokensIn ?? null
  const outTok = usage.tokensOut ?? null
  const thinkTok = usage.thinkingTokens ?? null
  if (inTok === null && toolTok === null && outTok === null && thinkTok === null) return null
  const rate = pricingForModel(model)
  const totalIn = Math.max(0, (inTok ?? 0) + (toolTok ?? 0))
  const totalOut = Math.max(0, (outTok ?? 0) + (thinkTok ?? 0))
  const cached =
    rate.cachedPerMillion !== undefined ? Math.min(totalIn, Math.max(0, usage.cached ?? 0)) : 0
  const cachedRate = rate.cachedPerMillion ?? rate.inputPerMillion
  const usd =
    (cached * cachedRate) / 1_000_000 +
    ((totalIn - cached) / 1_000_000) * rate.inputPerMillion +
    (totalOut / 1_000_000) * rate.outputPerMillion
  return Number(usd.toFixed(6))
}
