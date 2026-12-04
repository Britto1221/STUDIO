// Accounting for the architectural recognition benchmark: prices, worst-case cost before a call, a spend guard
// that refuses any call it cannot afford, and kind-level recall and precision. Pure: no network and no files.
// The live runner in tests/eval/vision-benchmark.test.ts is the only place that calls a model.

export type PriceCard = {
  model: string;
  /** US dollars per one million input tokens, text and image. */
  inputPerMillion: number;
  /** US dollars per one million output tokens, thinking tokens included. */
  outputPerMillion: number;
  source: string;
  verifiedOn: string;
};

/**
 * Prices that have been checked against the provider's pricing page. A model with no card here cannot be
 * run live unless the caller supplies its card, so an unverified price is never assumed.
 */
export const VERIFIED_PRICE_CARDS: PriceCard[] = [
  {
    model: "gemini-3.5-flash-lite",
    inputPerMillion: 0.3,
    outputPerMillion: 2.5,
    source: "https://aistudio.google.com/docs/pricing",
    verifiedOn: "2026-12-04",
  },
];

/** Free-tier limits were not shown on the pages read, so no free-tier quota is assumed anywhere in this file. */
export const FREE_TIER_LIMITS_VERIFIED = false;

export function priceCardFor(model: string, supplied?: PriceCard): PriceCard | null {
  if (supplied && supplied.model === model && supplied.inputPerMillion >= 0 && supplied.outputPerMillion >= 0) return supplied;
  return VERIFIED_PRICE_CARDS.find((card) => card.model === model) ?? null;
}

export function costUsd(card: PriceCard, tokensIn: number, tokensOut: number) {
  return (tokensIn * card.inputPerMillion + tokensOut * card.outputPerMillion) / 1_000_000;
}

/** Image input tokens are not known before a call. This is a deliberately high estimate per image. */
export const IMAGE_TOKENS_ESTIMATE = 2000;

/** The most a single call can cost: every image at the estimate, the prompt at about three characters a token, and the full output allowance. */
export function worstCaseCallUsd(card: PriceCard, input: { imageCount: number; promptChars: number; maxOutputTokens: number }) {
  const tokensIn = input.imageCount * IMAGE_TOKENS_ESTIMATE + Math.ceil(input.promptChars / 3);
  return costUsd(card, tokensIn, input.maxOutputTokens);
}

/**
 * Holds the approved limit. Before every call the worst case must fit in what remains; after every call the
 * recorded usage is added. Once the remaining amount cannot cover a call, the run stops.
 */
export class SpendGuard {
  private spent = 0;

  constructor(readonly limitUsd: number) {
    if (!(Number.isFinite(limitUsd) && limitUsd > 0)) throw new Error("A spending limit above zero must be approved before any live call.");
  }

  get remainingUsd() {
    return Math.max(0, this.limitUsd - this.spent);
  }

  get spentUsd() {
    return this.spent;
  }

  canAfford(worstCase: number) {
    return this.spent + worstCase <= this.limitUsd;
  }

  record(actual: number) {
    this.spent += Math.max(0, actual);
  }
}

export type Scores = {
  /** Share of expected elements matched by kind. Labels are not compared, so this is a count-level measure. */
  recall: number | null;
  /** Share of predicted elements that matched an expected element of the same kind. */
  precision: number | null;
  matched: number;
  expected: number;
  predicted: number;
};

/** Multiset match on element kind: each expected element can be matched once. */
export function scoreKinds(predicted: string[], expected: string[]): Scores {
  const remaining = new Map<string, number>();
  for (const kind of expected) remaining.set(kind, (remaining.get(kind) ?? 0) + 1);
  let matched = 0;
  for (const kind of predicted) {
    const left = remaining.get(kind) ?? 0;
    if (left > 0) {
      matched++;
      remaining.set(kind, left - 1);
    }
  }
  return {
    recall: expected.length ? matched / expected.length : null,
    precision: predicted.length ? matched / predicted.length : null,
    matched,
    expected: expected.length,
    predicted: predicted.length,
  };
}

export type BenchmarkMode = "multipass" | "independent" | "joint";

/**
 * The modes this benchmark can run. `joint` (all references in one request) is listed but not implemented yet,
 * so a configuration that asks for it is refused rather than silently replaced.
 */
export const IMPLEMENTED_MODES: BenchmarkMode[] = ["multipass", "independent"];

/**
 * The most calls a mode can make for a case. Multipass is the production budget of ten calls per drawing;
 * independent runs that budget once per reference image.
 */
export function maxCallsFor(mode: BenchmarkMode, imageCount: number, perDrawingCalls = 10): number {
  if (mode === "multipass") return perDrawingCalls;
  if (mode === "independent") return perDrawingCalls * imageCount;
  throw new Error(`Mode ${mode} is not implemented.`);
}

export type RunPlan = {
  mode: BenchmarkMode;
  imageCount: number;
  maxCalls: number;
  worstCaseUsd: number;
};

/** The worst-case cost of every call in a case. Nothing is sent. Used for the dry run and before approval. */
export function planCase(card: PriceCard, mode: BenchmarkMode, imageCount: number, promptChars: number, maxOutputTokens: number): RunPlan {
  const maxCalls = maxCallsFor(mode, imageCount);
  // A multipass pass sends one drawing or one tile, so each call carries at most one image.
  const perCall = worstCaseCallUsd(card, { imageCount: 1, promptChars, maxOutputTokens });
  return { mode, imageCount, maxCalls, worstCaseUsd: perCall * maxCalls };
}

export type RunRecord = {
  id: string;
  model: string;
  mode: BenchmarkMode;
  caseName: string;
  startedAt: string;
  finishedAt: string;
  calls: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  spendLimitUsd: number;
  stopped: "completed" | "spend_limit" | "error";
  scores: Scores | null;
  notes: string[];
};
