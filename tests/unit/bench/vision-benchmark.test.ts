import { describe, expect, it } from "vitest";
import {
  costUsd, maxCallsFor, planCase, priceCardFor, scoreKinds, SpendGuard, worstCaseCallUsd, VERIFIED_PRICE_CARDS, FREE_TIER_LIMITS_VERIFIED,
} from "@/lib/bench/vision-benchmark";

const card = VERIFIED_PRICE_CARDS[0]!;

describe("prices", () => {
  it("uses the verified card for the configured model, and nothing for an unverified one", () => {
    expect(priceCardFor("gemini-3.5-flash-lite")).toBe(card);
    expect(priceCardFor("gemini-9-unverified")).toBeNull();
  });

  it("accepts a supplied card only for the model it names", () => {
    const supplied = { ...card, model: "gemini-9-unverified", inputPerMillion: 1, outputPerMillion: 2 };
    expect(priceCardFor("gemini-9-unverified", supplied)).toBe(supplied);
    expect(priceCardFor("gemini-3.5-flash-lite", supplied)).toBe(card);
  });

  it("computes cost per million tokens", () => {
    expect(costUsd(card, 1_000_000, 0)).toBeCloseTo(0.3, 9);
    expect(costUsd(card, 0, 1_000_000)).toBeCloseTo(2.5, 9);
  });

  it("does not claim free-tier quotas were verified", () => {
    expect(FREE_TIER_LIMITS_VERIFIED).toBe(false);
  });
});

describe("spend guard", () => {
  it("refuses to start without a positive limit", () => {
    expect(() => new SpendGuard(0)).toThrow();
    expect(() => new SpendGuard(Number.NaN)).toThrow();
  });

  it("allows a call whose worst case fits exactly, and refuses one that does not", () => {
    const guard = new SpendGuard(1);
    expect(guard.canAfford(1)).toBe(true);
    expect(guard.canAfford(1.000001)).toBe(false);
  });

  it("counts recorded usage against later calls", () => {
    const guard = new SpendGuard(0.5);
    guard.record(0.3);
    expect(guard.remainingUsd).toBeCloseTo(0.2, 9);
    expect(guard.canAfford(0.25)).toBe(false);
  });

  it("stops a simulated run before the limit is passed, even when every call costs its worst case", () => {
    const limit = 0.05;
    const guard = new SpendGuard(limit);
    const worst = worstCaseCallUsd(card, { imageCount: 1, promptChars: 4000, maxOutputTokens: 4000 });
    let calls = 0;
    while (guard.canAfford(worst)) {
      guard.record(worst);
      calls++;
    }
    expect(calls).toBeGreaterThan(0);
    expect(guard.spentUsd).toBeLessThanOrEqual(limit);
  });
});

describe("worst-case planning", () => {
  it("grows with the number of images and the output allowance", () => {
    const one = worstCaseCallUsd(card, { imageCount: 1, promptChars: 1000, maxOutputTokens: 1000 });
    const two = worstCaseCallUsd(card, { imageCount: 2, promptChars: 1000, maxOutputTokens: 1000 });
    const longer = worstCaseCallUsd(card, { imageCount: 1, promptChars: 1000, maxOutputTokens: 8000 });
    expect(two).toBeGreaterThan(one);
    expect(longer).toBeGreaterThan(one);
  });

  it("allows ten calls per drawing in multipass, and that budget per reference when run independently", () => {
    expect(maxCallsFor("multipass", 4)).toBe(10);
    expect(maxCallsFor("independent", 4)).toBe(40);
  });

  it("refuses to plan a mode that is not implemented", () => {
    expect(() => maxCallsFor("joint", 4)).toThrow(/not implemented/);
  });

  it("prices a whole case from its worst case", () => {
    const plan = planCase(card, "independent", 4, 6000, 4000);
    expect(plan.maxCalls).toBe(40);
    expect(plan.worstCaseUsd).toBeCloseTo(worstCaseCallUsd(card, { imageCount: 1, promptChars: 6000, maxOutputTokens: 4000 }) * 40, 9);
  });
});

describe("scoring by element kind", () => {
  it("scores a perfect match as full recall and precision", () => {
    const score = scoreKinds(["classroom", "toilet"], ["classroom", "toilet"]);
    expect(score).toMatchObject({ recall: 1, precision: 1, matched: 2 });
  });

  it("matches each expected element once, so duplicates lower precision", () => {
    const score = scoreKinds(["classroom", "classroom"], ["classroom"]);
    expect(score.matched).toBe(1);
    expect(score.precision).toBe(0.5);
    expect(score.recall).toBe(1);
  });

  it("reports missing and wrong kinds", () => {
    const score = scoreKinds(["classroom", "stair"], ["classroom", "toilet", "toilet"]);
    expect(score.recall).toBeCloseTo(1 / 3, 9);
    expect(score.precision).toBe(0.5);
  });

  it("returns null rates when there is nothing to score", () => {
    expect(scoreKinds([], [])).toMatchObject({ recall: null, precision: null });
  });
});
