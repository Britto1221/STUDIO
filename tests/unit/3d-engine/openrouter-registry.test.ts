import { describe, expect, it } from "vitest";
import {
  OPENROUTER_MODEL_REGISTRY,
  resolveOpenRouterModel,
  validateReasoningEffort,
} from "@/lib/openrouter/registry";

describe("OpenRouter Centralized Model Registry", () => {
  it("exposes all 10 required models with OpenRouter provider and free model IDs", () => {
    expect(OPENROUTER_MODEL_REGISTRY.map((m) => m.displayName)).toEqual([
      "Luna 6",
      "Sol 6.2",
      "Sonnet 5.6",
      "Opus 5.6",
      "Haiku 5.6",
      "Nemotron 3 Ultra",
      "GLM 5.3",
      "INTELLECT-4",
      "Nemotron 3.5 Super VL",
      "Particle-1",
    ]);
    for (const m of OPENROUTER_MODEL_REGISTRY) {
      expect(m.provider).toBe("OpenRouter");
    }
    expect(resolveOpenRouterModel("nvidia/nemotron-3-ultra-550b-a55b:free")?.displayName).toBe("Nemotron 3 Ultra");
    expect(resolveOpenRouterModel("z-ai/glm-5.3:free")?.displayName).toBe("GLM 5.3");
    expect(resolveOpenRouterModel("prime-intellect/intellect-4:free")?.displayName).toBe("INTELLECT-4");
    expect(resolveOpenRouterModel("nvidia/nemotron-3.5-super-vl:free")?.displayName).toBe("Nemotron 3.5 Super VL");
    expect(resolveOpenRouterModel("particle-ai/particle-1:free")?.displayName).toBe("Particle-1");
  });

  it("validates supported reasoning efforts and rejects unsupported ones", () => {
    const haiku = resolveOpenRouterModel("Haiku 5.6")!;
    expect(validateReasoningEffort(haiku, "low")).toEqual({ ok: true, effort: "low" });
    expect(validateReasoningEffort(haiku, "high").ok).toBe(false);
    expect(resolveOpenRouterModel("unknown-model")).toBeNull();
  });
});
