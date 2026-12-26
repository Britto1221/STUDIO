import { readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { ScenePlan } from "@/lib/3d-engine/scene-plan";
import { assembleManifestFromPlan } from "@/lib/3d-engine/pipeline";
import { runAutonomousRefinementLoop } from "@/lib/3d-engine/refinement-loop";

describe("Phase 2 — Autonomous Visual Critique & Refinement Loop", () => {
  it("improves a deficient render into an accepted render and records history", async () => {
    const plan = ScenePlan.parse({
      category: "residential-architecture",
      title: "Refinement Villa",
      summary: "Villa refinement test",
      environment: { lightingPreset: "golden-hour", backgroundHex: "#f0e6d8", groundPlane: true },
      camera: { preferredView: "perspective", focalLengthMm: 35 },
      objects: [
        {
          id: "villa",
          name: "Villa",
          category: "residence",
          modelingStrategy: "canonical-architecture",
          dimensionsMetres: [24, 9, 16],
          position: [0, 0, 0],
          material: "limestone",
          subcomponents: ["roof", "glazing"],
          grounded: true,
        },
      ],
    });
    const manifest = assembleManifestFromPlan(plan, "refine-villa");
    const blankPng = await sharp({
      create: { width: 64, height: 64, channels: 4, background: { r: 240, g: 240, b: 240, alpha: 1 } },
    })
      .png()
      .toBuffer();
    const goodPng = readFileSync(join(process.cwd(), "test-results", "luna6-villa", "villa-perspective.png"));

    const result = await runAutonomousRefinementLoop({
      plan,
      manifest,
      maxIterations: 3,
      renderPng: async (_m, iteration) => (iteration === 0 ? blankPng : goodPng),
    });

    expect(result.stopReason).toBe("accepted");
    expect(result.iterationsUsed).toBe(1);
    expect(result.history[0].improved).toBe(true);
    expect(result.finalVisual.visualScore).toBeGreaterThan(result.initialVisual.visualScore);
  });

  it("stops safely on no_improvement when refinement cannot fix a blank render", async () => {
    const plan = ScenePlan.parse({
      category: "product-visualization",
      title: "Unfixable",
      summary: "Test",
      environment: { lightingPreset: "studio", backgroundHex: "#ffffff", groundPlane: true },
      camera: { preferredView: "perspective", focalLengthMm: 35 },
      objects: [
        {
          id: "obj-1",
          name: "Obj",
          category: "prop",
          modelingStrategy: "glb-asset",
          dimensionsMetres: [1, 1, 1],
          position: [0, 0, 0],
          material: "metal",
          subcomponents: [],
          grounded: true,
        },
      ],
    });
    const manifest = assembleManifestFromPlan(plan);
    const blankPng = await sharp({
      create: { width: 64, height: 64, channels: 4, background: { r: 240, g: 240, b: 240, alpha: 1 } },
    })
      .png()
      .toBuffer();

    const result = await runAutonomousRefinementLoop({
      plan,
      manifest,
      maxIterations: 3,
      renderPng: async () => blankPng,
    });
    expect(result.stopReason).toBe("no_improvement");
    expect(result.iterationsUsed).toBe(1);
  });
});
