import { describe, expect, it, vi } from "vitest";
import {
  bespokeToSharedScene,
  buildBespokeSceneSpec,
  classifyVisionProviderError,
  createOpenRouterVisionCritiqueCallback,
  deduplicateInspectionViews,
  estimateVisionRequestCost,
  selectVisionCapableModel,
  validateBespokeScene,
  VISION_INSPECTION_PROFILES,
  type RenderedInspectionView,
} from "@/lib/universal-architecture";

const VALID_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const FAKE_PNG: RenderedInspectionView = {
  view: "front",
  mimeType: "image/png",
  base64Data: VALID_B64,
  width: 512,
  height: 384,
};
const FAKE_JPEG: RenderedInspectionView = {
  view: "side",
  mimeType: "image/jpeg",
  base64Data: VALID_B64,
  width: 512,
  height: 384,
};
const VALID_CRITIQUE_JSON = JSON.stringify({
  summary: "Central dome proportion reads strong from the front elevation.",
  overallScore: 89,
  briefCompliance: true,
  issues: [
    {
      issue: "Minor garden tree spacing variance",
      severity: "minor",
      affectedComponent: "cypress_w_22",
      visualEvidence: "Front view left margin",
      recommendedCorrection: "Keep spacing symmetric",
      confidence: 0.76,
      geometricallyVerifiable: true,
    },
  ],
});

function getScene() {
  const spec = buildBespokeSceneSpec("Taj Mahal monument");
  return bespokeToSharedScene(spec, validateBespokeScene(spec));
}

describe("OpenRouter Multimodal Vision Inspector — Compatibility & Error Audit", () => {
  it("selects verified free-tier vision model and rejects non-vision models", () => {
    const selected = selectVisionCapableModel();
    expect(selected.modelId).toBe("nvidia/nemotron-3.5-super-vl:free");
    expect(selected.inputPerMillionUsd).toBe(0);
    expect(() =>
      selectVisionCapableModel("nvidia/nemotron-3-ultra-550b-a55b:free"),
    ).toThrow(/does not support image input/i);
  });

  it("handles valid PNG, valid JPEG, and multiple architectural views", async () => {
    const fetchCompletion = vi.fn().mockResolvedValue(VALID_CRITIQUE_JSON);
    const cb = createOpenRouterVisionCritiqueCallback({ fetchCompletion });

    const res = await cb({ scene: getScene(), views: [FAKE_PNG, FAKE_JPEG], iteration: 1 });
    expect(res.overallScore).toBe(89);

    const content = fetchCompletion.mock.calls[0]?.[0].messages[1].content;
    expect(content[1].image_url.url).toMatch(/^data:image\/png;base64,/);
    expect(content[2].image_url.url).toMatch(/^data:image\/jpeg;base64,/);
  });

  it("rejects missing images, invalid base64, unsupported MIME, oversized dimensions, and >5MB payload", async () => {
    const cb = createOpenRouterVisionCritiqueCallback({ fetchCompletion: async () => VALID_CRITIQUE_JSON });
    const scene = getScene();

    await expect(cb({ scene, views: [], iteration: 1 })).rejects.toThrow(/at least one rendered image/i);
    await expect(cb({ scene, views: [{ ...FAKE_PNG, base64Data: "not-base64!!!" }], iteration: 1 })).rejects.toThrow(/Invalid base64/i);
    await expect(cb({ scene, views: [{ ...FAKE_PNG, mimeType: "image/svg+xml" }], iteration: 1 })).rejects.toThrow(/Unsupported image MIME/i);
    await expect(cb({ scene, views: [{ ...FAKE_PNG, width: 8192 }], iteration: 1 })).rejects.toThrow(/exceed allowed bounds/i);
    await expect(cb({ scene, views: [{ ...FAKE_PNG, base64Data: "A".repeat(7_000_000) }], iteration: 1 })).rejects.toThrow(/exceeds 5MB/i);
  });

  it("classifies HTTP 400 worker failure, 429 rate limit, 503 safety outage, and timeout accurately", () => {
    expect(classifyVisionProviderError(400, "The request could not be processed by the model worker.").category).toBe("MODEL_WORKER_FAILURE");
    expect(classifyVisionProviderError(429, "Rate limit exceeded").category).toBe("RATE_LIMITED");
    expect(classifyVisionProviderError(503, "content safety screening is temporarily unavailable").category).toBe("PROVIDER_SAFETY_UNAVAILABLE");
    expect(classifyVisionProviderError(503, "Service temporarily unavailable").category).toBe("PROVIDER_UNAVAILABLE");
    expect(classifyVisionProviderError(401, "Invalid API key").category).toBe("AUTHENTICATION_FAILURE");
    expect(classifyVisionProviderError(undefined, "AbortError: request timed out").category).toBe("TIMEOUT");
  });

  it("rejects malformed JSON, unsupported response format, empty responses, and timeouts", async () => {
    const scene = getScene();
    const cbMalformed = createOpenRouterVisionCritiqueCallback({ fetchCompletion: async () => "not json" });
    await expect(cbMalformed({ scene, views: [FAKE_PNG], iteration: 1 })).rejects.toThrow();

    const cbEmpty = createOpenRouterVisionCritiqueCallback({ fetchCompletion: async () => "   " });
    await expect(cbEmpty({ scene, views: [FAKE_PNG], iteration: 1 })).rejects.toThrow(/empty response/i);

    const cbBadSchema = createOpenRouterVisionCritiqueCallback({ fetchCompletion: async () => '{"wrong":true}' });
    await expect(cbBadSchema({ scene, views: [FAKE_PNG], iteration: 1 })).rejects.toThrow();

    const cbTimeout = createOpenRouterVisionCritiqueCallback({
      fetchCompletion: async () => {
        throw new Error("AbortError: request timed out");
      },
    });
    await expect(cbTimeout({ scene, views: [FAKE_PNG], iteration: 1 })).rejects.toThrow(/timed out/i);

    const cbTruncated = createOpenRouterVisionCritiqueCallback({
      fetchCompletion: async () => '{"summary":"cut off","overallSc',
    });
    await expect(cbTruncated({ scene, views: [FAKE_PNG], iteration: 1 })).rejects.toThrow();
  });

  it("uses task-based profiles (quick/standard/deep), deduplicates views, and enforces maxCostUsd before sending", async () => {
    const fetchCompletion = vi.fn().mockResolvedValue(VALID_CRITIQUE_JSON);
    const scene = getScene();

    // Default profile is standard (4096)
    const cbStd = createOpenRouterVisionCritiqueCallback({
      preferredModelId: "google/gemini-helium",
      fetchCompletion,
    });
    await cbStd({ scene, views: [FAKE_PNG, FAKE_PNG], iteration: 1 });
    expect(fetchCompletion.mock.calls[0]?.[0].max_tokens).toBe(VISION_INSPECTION_PROFILES.standard.maxTokens);
    // Duplicate view removed so only 1 image_url + 1 text entry sent
    expect(fetchCompletion.mock.calls[0]?.[0].messages[1].content).toHaveLength(2);

    // Quick profile (2048) + reasoning passthrough
    const cbQuick = createOpenRouterVisionCritiqueCallback({
      preferredModelId: "google/gemini-helium",
      profile: "quick",
      reasoning: { effort: "high" },
      fetchCompletion,
    });
    await cbQuick({ scene, views: [FAKE_PNG], iteration: 1 });
    expect(fetchCompletion.mock.calls[1]?.[0].max_tokens).toBe(2048);
    expect(fetchCompletion.mock.calls[1]?.[0].reasoning).toEqual({ effort: "high" });

    // Pre-execution budget guard blocks request BEFORE calling fetchCompletion
    const model = selectVisionCapableModel("google/gemini-helium");
    const est = estimateVisionRequestCost(model, [FAKE_PNG], 8192);
    expect(est.maxTotalCostUsd).toBeGreaterThan(0.05);

    const cbBudget = createOpenRouterVisionCritiqueCallback({
      preferredModelId: "google/gemini-helium",
      profile: "deep",
      maxCostUsd: 0.05,
      fetchCompletion,
    });
    await expect(cbBudget({ scene, views: [FAKE_PNG], iteration: 1 })).rejects.toThrow(/exceeds configured budget/i);
    expect(fetchCompletion).toHaveBeenCalledTimes(2); // blocked before 3rd call

    expect(deduplicateInspectionViews([FAKE_PNG, FAKE_JPEG, FAKE_PNG])).toHaveLength(2);
  });
});
