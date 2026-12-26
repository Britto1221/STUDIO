import { describe, expect, it } from "vitest";
import { SCENE_CATEGORIES, ScenePlan } from "@/lib/3d-engine/scene-plan";
import { evaluateSceneQuality } from "@/lib/3d-engine/quality-evaluator";
import { assembleManifestFromPlan, planSceneWithClaude, refineManifestDefects } from "@/lib/3d-engine/pipeline";

describe("Studio 3D Generation Engine — 10-Category Benchmark", () => {
  it("validates, assembles, evaluates, and refines all 10 benchmark scene categories", () => {
    for (const category of SCENE_CATEGORIES) {
      const plan = ScenePlan.parse({
        category,
        title: `Benchmark ${category}`,
        summary: `Detailed ${category} scene with primary and supporting components.`,
        environment: { lightingPreset: "daylight", backgroundHex: "#dfe7ef", groundPlane: true },
        camera: { preferredView: "perspective", focalLengthMm: 35 },
        objects: [
          {
            id: `${category}-main`,
            name: `${category} hero`,
            category,
            modelingStrategy: "glb-asset",
            dimensionsMetres: [4, 2.5, 4],
            position: [0, 0, 0],
            material: "brushed-metal",
            subcomponents: ["frame", "trim", "detail"],
            grounded: true,
          },
        ],
      });

      const manifest = assembleManifestFromPlan(plan, `bench-${category}`);
      const report = evaluateSceneQuality(plan, manifest);
      expect(report.accepted).toBe(true);
      expect(report.overallScore).toBeGreaterThanOrEqual(0.75);

      // Deliberately introduce a floating defect and verify evaluator + refiner fix it
      const defective = structuredClone(manifest);
      defective.assets[0].bounds.world!.min[1] = 1.5;
      defective.assets[0].bounds.world!.max[1] = 4.0;
      const defectReport = evaluateSceneQuality(plan, defective);
      expect(defectReport.defects.some((d) => d.criterion === "proportions")).toBe(true);

      const refined = refineManifestDefects(plan, defective, defectReport);
      const afterReport = evaluateSceneQuality(plan, refined);
      expect(afterReport.defects.some((d) => d.criterion === "proportions")).toBe(false);
    }
  });

  it("plans a scene via Claude (mocked) without fabricating AI output", async () => {
    const plan = await planSceneWithClaude({
      prompt: "Create a luxurious modern villa surrounded by tropical landscaping.",
      apiKey: "test-key",
      fetcher: async () =>
        new Response(
          JSON.stringify({
            id: "msg_3d_plan",
            model: "claude-opus-5-6",
            stop_reason: "end_turn",
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  category: "residential-architecture",
                  title: "Modern Tropical Villa",
                  summary: "Two-storey cantilevered concrete and timber villa with pool and palms.",
                  environment: { lightingPreset: "golden-hour", backgroundHex: "#f0e6d8", groundPlane: true },
                  camera: { preferredView: "perspective", focalLengthMm: 35 },
                  objects: [
                    {
                      id: "villa-main",
                      name: "Main Villa",
                      category: "architecture",
                      modelingStrategy: "canonical-architecture",
                      dimensionsMetres: [18, 7, 14],
                      position: [0, 0, 0],
                      material: "architectural-concrete",
                      subcomponents: ["cantilever", "glazing", "terrace"],
                      grounded: true,
                    },
                  ],
                }),
              },
            ],
            usage: { input_tokens: 150, output_tokens: 120 },
          }),
          { status: 200 },
        ),
    });

    expect(plan.category).toBe("residential-architecture");
    expect(plan.objects[0].subcomponents).toContain("cantilever");
  });
});
