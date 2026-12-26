import { describe, expect, it } from "vitest";
import { buildAssemblyFromPrompt, buildAssemblyFromScenePlan } from "@/lib/3d-engine/assembly-dispatcher";
import { ScenePlan } from "@/lib/3d-engine/scene-plan";
import { renderThreeGroupToPng } from "@/lib/3d-engine/procedural-assembly";
import { evaluateRenderedPng } from "@/lib/3d-engine/visual-evaluator";

describe("Phase 4.4 — Multi-Category Prompt-to-3D Pipeline", () => {
  it("generates vehicle, furniture, and architecture assemblies from natural-language prompts", async () => {
    const cases = [
      { prompt: "modern luxury sports coupe", expectedCategory: "vehicle", expectedName: "sports-coupe" },
      { prompt: "contemporary ergonomic lounge chair", expectedCategory: "furniture", expectedName: "lounge-chair" },
      { prompt: "contemporary architectural pavilion", expectedCategory: "architecture", expectedName: "architectural-pavilion" },
    ] as const;

    for (const c of cases) {
      const { category, group } = buildAssemblyFromPrompt(c.prompt);
      expect(category).toBe(c.expectedCategory);
      expect(group.name).toBe(c.expectedName);
      expect(group.children.length).toBeGreaterThanOrEqual(3);

      const png = await renderThreeGroupToPng(group, { position: [4.5, 2.2, 4.5], target: [0, 0.8, 0] }, { width: 320, height: 180 });
      const stats = await evaluateRenderedPng(png);
      expect(stats.inspectedPixels).toBe(true);
      expect(stats.metrics.nonBackgroundRatio).toBeGreaterThan(0.02);
    }
  });

  it("dispatches ScenePlan to matching 3D assembly", () => {
    const chairPlan = ScenePlan.parse({
      category: "product-visualization",
      title: "Lounge Chair",
      summary: "Ergonomic lounge chair",
      environment: { lightingPreset: "studio", backgroundHex: "#e2e8f0", groundPlane: true },
      camera: { preferredView: "perspective", focalLengthMm: 35 },
      objects: [
        {
          id: "chair",
          name: "Lounge Chair",
          category: "furniture",
          modelingStrategy: "procedural-assembly",
          dimensionsMetres: [0.8, 0.95, 0.85],
          position: [0, 0, 0],
          material: "upholstery, wood",
          grounded: true,
        },
      ],
    });
    const group = buildAssemblyFromScenePlan(chairPlan);
    expect(group.name).toBe("lounge-chair");
  });
});
