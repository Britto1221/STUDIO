import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { SketchModel } from "@/lib/vision/schemas";
import { buildingFromSketch } from "@/lib/geometry/building";
import { validateGeometry } from "@/lib/geometry/validate";
import { renderModelViews } from "@/lib/geometry/software-render";
import { sceneManifestFromGeometry } from "@/lib/scene/manifest";
import { UnifiedSceneRuntime } from "@/lib/scene/runtime";
import { createDefaultRegistry } from "@/lib/scene/registry";
import { SCENE_CATEGORIES, ScenePlan } from "@/lib/3d-engine/scene-plan";
import { QUALITY_ACCEPTANCE_THRESHOLD, evaluateSceneQuality } from "@/lib/3d-engine/quality-evaluator";
import { assembleManifestFromPlan, refineManifestDefects } from "@/lib/3d-engine/pipeline";

describe("Studio 3D Engine — Adversarial Offline Audit", () => {
  it("executes real canonical geometry, UnifiedSceneRuntime, and software PNG rendering with zero network calls", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const model = SketchModel.parse(trace.model);
    const { geometry } = buildingFromSketch(model, [trace.aspect]);
    expect(geometry).toBeTruthy();
    expect(validateGeometry(geometry!).ok).toBe(true);

    const manifest = sceneManifestFromGeometry(geometry!, { assetId: "school-a" });
    const runtime = new UnifiedSceneRuntime(createDefaultRegistry(), { textures: false, detail: 2 });
    return runtime.loadManifest(manifest).then((summary) => {
      expect(summary.ok).toBe(true);
      let meshCount = 0;
      runtime.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          meshCount += 1;
          const pos = obj.geometry.getAttribute("position");
          expect(pos.count).toBeGreaterThan(0);
        }
      });
      expect(meshCount).toBeGreaterThan(0);

      // Actual offline software render to PNG
      const views = renderModelViews(geometry!, ["perspective"], { width: 160, height: 120 });
      expect(views).toHaveLength(1);
      expect(views[0].pngBase64.startsWith("iVBORw0KGgo")).toBe(true);

      runtime.dispose();
      expect(fetchSpy).not.toHaveBeenCalled();
      fetchSpy.mockRestore();
    });
  });

  it("rejects empty, malformed, and oversized (>100 objects) ScenePlans", () => {
    expect(ScenePlan.safeParse({ category: "vehicle", title: "Empty", summary: "x", environment: {}, camera: {}, objects: [] }).success).toBe(false);
    expect(ScenePlan.safeParse({ category: "unknown-cat", title: "Bad", summary: "x", environment: {}, camera: {}, objects: [] }).success).toBe(false);

    const tooMany = Array.from({ length: 101 }, (_, i) => ({
      id: `obj-${i}`,
      name: `Obj ${i}`,
      category: "prop",
      modelingStrategy: "glb-asset",
      dimensionsMetres: [1, 1, 1],
      position: [i, 0, 0],
      material: "wood",
    }));
    expect(
      ScenePlan.safeParse({
        category: "product-visualization",
        title: "Too many",
        summary: "Oversized",
        environment: {},
        camera: {},
        objects: tooMany,
      }).success,
    ).toBe(false);
  });

  it("enforces QUALITY_ACCEPTANCE_THRESHOLD, detects missing/invalid/floating defects, and refines idempotently", () => {
    expect(QUALITY_ACCEPTANCE_THRESHOLD).toBe(0.75);
    const plan = ScenePlan.parse({
      category: SCENE_CATEGORIES[2],
      title: "Sports Car",
      summary: "Detailed coupe",
      environment: { lightingPreset: "studio", backgroundHex: "#111111", groundPlane: true },
      camera: { preferredView: "perspective", focalLengthMm: 50 },
      objects: [
        {
          id: "car-body",
          name: "Chassis",
          category: "vehicle",
          modelingStrategy: "glb-asset",
          dimensionsMetres: [4.5, 1.3, 1.9],
          position: [0, 0, 0],
          material: "metallic-paint",
          subcomponents: ["wheels", "headlights", "interior"],
          grounded: true,
        },
      ],
    });

    const manifest = assembleManifestFromPlan(plan, "car-scene");
    const validReport = evaluateSceneQuality(plan, manifest);
    expect(validReport.accepted).toBe(true);

    // Missing object -> accepted: false
    const missingManifest = { ...manifest, assets: [] };
    const missingReport = evaluateSceneQuality(plan, missingManifest);
    expect(missingReport.accepted).toBe(false);
    expect(missingReport.defects.some((d) => d.criterion === "completeness")).toBe(true);

    // Invalid geometry -> accepted: false
    const invalidManifest = structuredClone(manifest);
    invalidManifest.assets[0].validationStatus = "invalid";
    const invalidReport = evaluateSceneQuality(plan, invalidManifest);
    expect(invalidReport.accepted).toBe(false);
    expect(invalidReport.defects.some((d) => d.criterion === "geometry")).toBe(true);

    // Floating object -> refined once, idempotent on second call
    const floating = structuredClone(manifest);
    floating.assets[0].bounds.world!.min[1] = 2.0;
    floating.assets[0].bounds.world!.max[1] = 3.3;
    const floatReport = evaluateSceneQuality(plan, floating);
    const refined1 = refineManifestDefects(plan, floating, floatReport);
    expect(refined1.assets[0].bounds.world!.min[1]).toBe(0);
    const after1 = evaluateSceneQuality(plan, refined1);
    const refined2 = refineManifestDefects(plan, refined1, after1);
    expect(refined2).toEqual(refined1);
  });
});
