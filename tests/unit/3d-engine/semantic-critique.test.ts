import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ScenePlan } from "@/lib/3d-engine/scene-plan";
import { assembleManifestFromPlan } from "@/lib/3d-engine/pipeline";
import { applySemanticCorrection, critiqueRenderedSceneWithClaude } from "@/lib/3d-engine/semantic-critique";

describe("Phase 3 — Semantic Visual Intelligence", () => {
  const plan = ScenePlan.parse({
    category: "residential-architecture",
    title: "Villa",
    summary: "Modern villa",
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

  it("reports unavailable when ANTHROPIC_API_KEY is missing without fabricating critique", async () => {
    const manifest = assembleManifestFromPlan(plan);
    const png = readFileSync(join(process.cwd(), "test-results", "luna6-villa", "villa-perspective.png")).toString("base64");
    const report = await critiqueRenderedSceneWithClaude({
      prompt: "Luxury modern villa",
      plan,
      manifest,
      renderedPngs: [{ view: "perspective", dataBase64: png }],
      apiKey: "",
    });
    expect(report.executed).toBe(false);
    expect(report.provider).toBe("unavailable");
  });

  it("parses mocked Claude semantic findings and applies targeted object-level correction", async () => {
    const manifest = assembleManifestFromPlan(plan);
    manifest.assets[0].bounds.world!.min[1] = 2;
    manifest.assets[0].bounds.world!.max[1] = 11;

    const png = readFileSync(join(process.cwd(), "test-results", "luna6-villa", "villa-perspective.png")).toString("base64");
    const report = await critiqueRenderedSceneWithClaude({
      prompt: "Luxury modern villa",
      plan,
      manifest,
      renderedPngs: [{ view: "perspective", dataBase64: png }],
      apiKey: "test-key",
      fetcher: async () =>
        new Response(
          JSON.stringify({
            id: "msg_sem",
            model: "claude-opus-5-6",
            stop_reason: "end_turn",
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  findings: [
                    {
                      id: "f-float",
                      severity: "warning",
                      description: "Villa appears elevated above ground plane.",
                      evidence: "Gap visible beneath ground slab.",
                      affectedObjectId: "villa",
                      suggestedCorrection: "Ground villa to y=0.",
                      confidence: 0.9,
                      correctionSupported: true,
                    },
                  ],
                }),
              },
            ],
            usage: { input_tokens: 400, output_tokens: 80 },
          }),
          { status: 200 },
        ),
    });

    expect(report.executed).toBe(true);
    expect(report.findings).toHaveLength(1);
    const corrected = applySemanticCorrection(manifest, report.findings[0]);
    expect(corrected.assets[0].bounds.world!.min[1]).toBe(0);
  });
});
