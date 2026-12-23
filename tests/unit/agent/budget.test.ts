import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildCostReport,
  DEFAULT_SESSION_BUDGET_USD,
  estimateCallCostUsd,
  estimateImageTokens,
  OVERALL_ALLOWANCE_USD,
  releaseBudget,
  remainingBudgetUsd,
  reserveBudget,
  resolveConfiguredPricing,
  settleBudget,
  THREE_SESSION_ENVELOPE_USD,
} from "@/lib/agent/budget";
import { createDesignRecord } from "@/lib/agent/design-record";
import { PRIMARY_GEMINI_MODEL } from "@/lib/env";

describe("hard API spending controls ($3.00 per session)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("reads configured Gemini Hydrogen pricing and env-configured OpenAI pricing without inventing rates", () => {
    const gemini = resolveConfiguredPricing("gemini", PRIMARY_GEMINI_MODEL);
    expect(gemini).toMatchObject({ provider: "gemini", known: true, inputPerMillion: 1.5, outputPerMillion: 7.5 });

    // Unknown model fails closed
    const unknown = resolveConfiguredPricing("gemini", "custom-unpriced-model");
    expect(unknown.known).toBe(false);

    // OpenAI requires explicit server env config
    vi.stubEnv("STUDIO_VISION_PROVIDER", "openai");
    vi.stubEnv("OPENAI_API_KEY", "");
    expect(resolveConfiguredPricing("openai", "gpt-6.2-sol").known).toBe(false);

    vi.stubEnv("STUDIO_SYNTHETIC_E2E", "0");
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    vi.stubEnv("OPENAI_VISION_MODEL", "gpt-6.2-sol");
    vi.stubEnv("OPENAI_VISION_INPUT_USD_PER_MILLION", "2");
    vi.stubEnv("OPENAI_VISION_OUTPUT_USD_PER_MILLION", "10");
    expect(resolveConfiguredPricing("openai", "gpt-6.2-sol")).toMatchObject({
      known: true,
      inputPerMillion: 2,
      outputPerMillion: 10,
    });
  });

  it("blocks paid execution unless explicitly authorized by the user", () => {
    const record = createDesignRecord({
      userId: "user-1",
      projectId: null,
      conversationId: "conv-1",
      brief: "Unauthorized live call test.",
      liveExecutionAuthorized: false,
    });
    const res = reserveBudget(record, {
      stage: "design",
      provider: "gemini",
      model: PRIMARY_GEMINI_MODEL,
      estimatedInputTokens: 10_000,
      estimatedOutputTokens: 2_000,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("live_not_authorized");
  });

  it("refuses silent provider switching and unknown pricing", () => {
    const record = createDesignRecord({
      userId: "user-1",
      projectId: null,
      conversationId: "conv-1",
      brief: "Provider pinning test.",
      liveExecutionAuthorized: true,
    });
    const switched = reserveBudget(record, {
      stage: "design",
      provider: "openai",
      expectedProvider: "gemini",
      model: "gpt-6.2-sol",
      estimatedInputTokens: 1_000,
      estimatedOutputTokens: 500,
    });
    expect(switched.ok).toBe(false);
    if (!switched.ok) expect(switched.code).toBe("provider_mismatch");

    const unpriced = reserveBudget(record, {
      stage: "design",
      provider: "gemini",
      model: "unknown-model-xyz",
      estimatedInputTokens: 1_000,
      estimatedOutputTokens: 500,
    });
    expect(unpriced.ok).toBe(false);
    if (!unpriced.ok) expect(unpriced.code).toBe("pricing_unknown");
  });

  it("reserves input, output, reasoning, image tokens, and retries before spending and stops before $3.00", () => {
    expect(DEFAULT_SESSION_BUDGET_USD * 3).toBe(THREE_SESSION_ENVELOPE_USD);
    expect(OVERALL_ALLOWANCE_USD - THREE_SESSION_ENVELOPE_USD).toBe(2.0);

    let record = createDesignRecord({
      userId: "user-1",
      projectId: "proj-1",
      conversationId: "conv-1",
      brief: "Budget cap test.",
      maxBudgetUsd: 0.10,
      liveExecutionAuthorized: true,
    });

    // Reserve with 2 images (high detail = 2 * 1290 = 2580 input tokens) + 1 retry (2 attempts total)
    const r1 = reserveBudget(record, {
      stage: "understand",
      provider: "gemini",
      model: PRIMARY_GEMINI_MODEL,
      estimatedInputTokens: 10_000,
      estimatedOutputTokens: 1_000,
      estimatedReasoningTokens: 1_000,
      imageCount: 2,
      imageDetail: "high",
      maxRetries: 1,
    });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.reservation.estimatedImageTokens).toBe(estimateImageTokens(2, "high"));
    const expectedAttempt = estimateCallCostUsd(
      { inputPerMillion: 1.5, outputPerMillion: 7.5 },
      { inputTokens: 10_000, outputTokens: 1_000, reasoningTokens: 1_000, imageTokens: 2580 },
    );
    expect(r1.reservation.estimatedMaxCostUsd).toBeCloseTo(expectedAttempt * 2, 6);

    // Next reservation exceeding remaining $0.10 cap must fail closed.
    const rTooLarge = reserveBudget(r1.record, {
      stage: "construct",
      provider: "gemini",
      model: PRIMARY_GEMINI_MODEL,
      estimatedInputTokens: 20_000,
      estimatedOutputTokens: 5_000,
    });
    expect(rTooLarge.ok).toBe(false);
    if (!rTooLarge.ok) expect(rTooLarge.code).toBe("budget_exhausted");

    // Settle with actual reported tokens (including reasoning billed at output rate).
    record = settleBudget(r1.record, r1.reservation, {
      tokensIn: 12_580,
      tokensOut: 800,
      reasoningTokens: 400,
      imageCount: 2,
      retries: 0,
      elapsedMs: 1200,
      status: "completed",
    });
    expect(record.usage.reservedUsd).toBe(0);
    expect(record.usage.spentUsd).toBeCloseTo((12_580 * 1.5 + 1_200 * 7.5) / 1_000_000, 6);
    expect(remainingBudgetUsd(record)).toBeCloseTo(0.10 - record.usage.spentUsd, 6);

    // Failed billable call with null usage retains conservative reservation.
    const rFail = reserveBudget(record, {
      stage: "critique",
      provider: "gemini",
      model: PRIMARY_GEMINI_MODEL,
      estimatedInputTokens: 5_000,
      estimatedOutputTokens: 1_000,
    });
    expect(rFail.ok).toBe(true);
    if (!rFail.ok) return;
    record = settleBudget(rFail.record, rFail.reservation, {
      tokensIn: null,
      tokensOut: null,
      reasoningTokens: null,
      status: "failed",
    });
    expect(record.usage.spentUsd).toBeGreaterThan(rFail.reservation.estimatedMaxCostUsd);

    // Released (unsent) reservation refunds cleanly.
    const rUnsent = reserveBudget(record, {
      stage: "improve",
      provider: "gemini",
      model: PRIMARY_GEMINI_MODEL,
      estimatedInputTokens: 2_000,
      estimatedOutputTokens: 500,
    });
    expect(rUnsent.ok).toBe(true);
    if (!rUnsent.ok) return;
    const spentBefore = record.usage.spentUsd;
    record = releaseBudget(rUnsent.record, rUnsent.reservation);
    expect(record.usage.spentUsd).toBe(spentBefore);
    expect(record.usage.reservedUsd).toBe(0);

    const report = buildCostReport(record);
    expect(report.measurementKind).toBe("live_measured");
    expect(report.byStage.understand.reasoningTokens).toBe(400);
  });

  it("caps maxBudgetUsd at $3.00 even if a caller passes a larger number", () => {
    const record = createDesignRecord({
      userId: "user-1",
      projectId: null,
      conversationId: "conv-1",
      brief: "Hard cap clamp test.",
      maxBudgetUsd: 50,
    });
    expect(record.usage.maxBudgetUsd).toBe(DEFAULT_SESSION_BUDGET_USD);
  });
});
