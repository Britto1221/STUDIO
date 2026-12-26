import { describe, expect, it } from "vitest";
import { Geometry } from "@/lib/vision/schemas";
import { validateGeometry } from "@/lib/geometry/validate";
import { SceneManifest } from "@/lib/scene/manifest";
import { ScenePlan } from "@/lib/3d-engine/scene-plan";
import { assembleManifestFromPlan } from "@/lib/3d-engine/pipeline";
import { buildAssemblyFromScenePlan } from "@/lib/3d-engine/assembly-dispatcher";
import { renderThreeGroupToPng } from "@/lib/3d-engine/procedural-assembly";
import { evaluateRenderedPng } from "@/lib/3d-engine/visual-evaluator";
import { critiqueRenderedSceneWithClaude } from "@/lib/3d-engine/semantic-critique";

describe("Phase 2.1 — End-to-End AI Workflow Verification", () => {
  it("verifies offline ScenePlan -> 3D assembly -> PNG render -> pixel evaluation -> persistence round-trip", async () => {
    const plan = ScenePlan.parse({
      category: "residential-architecture",
      title: "Contemporary Residence",
      summary: "Two-storey modern residence with cantilevered roof",
      environment: { lightingPreset: "daylight", backgroundHex: "#e2e8f0", groundPlane: true },
      camera: { preferredView: "perspective", focalLengthMm: 35 },
      objects: [
        {
          id: "pavilion",
          name: "Contemporary Residence",
          category: "architecture",
          modelingStrategy: "procedural-assembly",
          dimensionsMetres: [7.2, 3.1, 5.4],
          position: [0, 0, 0],
          material: "concrete, glass",
          grounded: true,
        },
      ],
    });

    const manifest = assembleManifestFromPlan(plan, "phase21-residence");
    const group = buildAssemblyFromScenePlan(plan);
    expect(group.name).toBe("architectural-building");

    const png = await renderThreeGroupToPng(group, { position: [8, 4, 8], target: [0, 1.5, 0] }, { width: 320, height: 180 });
    const stats = await evaluateRenderedPng(png);
    expect(stats.inspectedPixels).toBe(true);
    expect(stats.metrics.nonBackgroundRatio).toBeGreaterThan(0.02);

    const reopened = SceneManifest.parse(JSON.parse(JSON.stringify(manifest)));
    expect(reopened).toEqual(manifest);
  });

  it("handles missing ANTHROPIC_API_KEY honestly without fabricating live critique", async () => {
    const plan = ScenePlan.parse({
      category: "vehicle",
      title: "Test Coupe",
      summary: "Sports coupe",
      environment: { lightingPreset: "studio", backgroundHex: "#e2e8f0", groundPlane: true },
      camera: { preferredView: "perspective", focalLengthMm: 35 },
      objects: [
        {
          id: "coupe",
          name: "Sports Coupe",
          category: "vehicle",
          modelingStrategy: "procedural-assembly",
          dimensionsMetres: [1.92, 1.28, 4.55],
          position: [0, 0, 0],
          material: "metallic-paint",
          grounded: true,
        },
      ],
    });
    const manifest = assembleManifestFromPlan(plan, "phase21-coupe");
    const critique = await critiqueRenderedSceneWithClaude({
      prompt: "sports coupe",
      plan,
      manifest,
      renderedPngs: [],
      apiKey: "",
    });
    expect(critique.executed).toBe(false);
    expect(critique.provider).toBe("unavailable");
  });

  it("validates architectural Geometry payload for ArtifactPresentation", () => {
    const geom = Geometry.parse({
      units: "m",
      floor: [[-6, -4], [6, -4], [6, 4], [-6, 4]],
      walls: [
        { id: "w1", a: [-6, -4], b: [6, -4], thickness: 0.3, height: 3.0 },
        { id: "w2", a: [6, -4], b: [6, 4], thickness: 0.3, height: 3.0 },
        { id: "w3", a: [6, 4], b: [-6, 4], thickness: 0.3, height: 3.0 },
        { id: "w4", a: [-6, 4], b: [-6, -4], thickness: 0.3, height: 3.0 },
      ],
      openings: [],
      furniture: [],
      ceiling: true,
      roof: { kind: "flat", pitchDeg: 0 },
      materials: { floor: "#d9cdb8", walls: "#e6dfd3", ceiling: "#f5f2eb", roof: "#4a4640" },
      sceneSettings: { lightingPreset: "daylight", preferredView: "perspective" },
    });
    expect(validateGeometry(geom).ok).toBe(true);
  });
});
