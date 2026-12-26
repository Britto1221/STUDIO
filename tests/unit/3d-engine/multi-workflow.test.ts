import { describe, expect, it, vi } from "vitest";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { SketchModel } from "@/lib/vision/schemas";
import { buildingFromSketch } from "@/lib/geometry/building";
import { renderModelViews } from "@/lib/geometry/software-render";
import { SceneManifest, sceneManifestFromGeometry } from "@/lib/scene/manifest";
import { UnifiedSceneRuntime } from "@/lib/scene/runtime";
import { createDefaultRegistry } from "@/lib/scene/registry";
import { SCENE_CATEGORIES, ScenePlan } from "@/lib/3d-engine/scene-plan";
import { evaluateSceneQuality } from "@/lib/3d-engine/quality-evaluator";
import { assembleManifestFromPlan, refineManifestDefects } from "@/lib/3d-engine/pipeline";

const baseGeometry = buildingFromSketch(SketchModel.parse(trace.model), [trace.aspect]).geometry!;

function makePlan(category: (typeof SCENE_CATEGORIES)[number], idSuffix = "1") {
  return ScenePlan.parse({
    category,
    title: `Workflow ${category} ${idSuffix}`,
    summary: `Complete ${category} workflow`,
    environment: { lightingPreset: "daylight", backgroundHex: "#dfe7ef", groundPlane: true },
    camera: { preferredView: "perspective", focalLengthMm: 35 },
    objects: [
      {
        id: `${category}-hero-${idSuffix}`,
        name: `${category} hero`,
        category,
        modelingStrategy: "glb-asset",
        dimensionsMetres: [4, 2.5, 4],
        position: [0, 0, 0],
        material: "architectural-concrete",
        subcomponents: ["base", "frame", "detail"],
        grounded: true,
      },
    ],
  });
}

describe("Studio Multi-Workflow Execution & Stress Verification", () => {
  it("executes all 10 sequential workflows with defect injection, refinement, save/reopen, and PNG render", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    for (const category of SCENE_CATEGORIES) {
      const plan = makePlan(category);
      const manifest = assembleManifestFromPlan(plan, `seq-${category}`);
      const initialReport = evaluateSceneQuality(plan, manifest);
      expect(initialReport.accepted).toBe(true);

      const defective = structuredClone(manifest);
      defective.assets[0].bounds.world!.min[1] = 1.25;
      defective.assets[0].bounds.world!.max[1] = 3.75;
      const defectReport = evaluateSceneQuality(plan, defective);
      expect(defectReport.defects.some((d) => d.criterion === "proportions")).toBe(true);

      const refined = refineManifestDefects(plan, defective, defectReport);
      const afterReport = evaluateSceneQuality(plan, refined);
      expect(afterReport.defects.some((d) => d.criterion === "proportions")).toBe(false);

      // Save & reopen round-trip
      const serialized = JSON.stringify(refined);
      const reopened = SceneManifest.parse(JSON.parse(serialized));
      expect(reopened).toEqual(refined);
    }

    // Real offline PNG render on canonical Geometry
    const views = renderModelViews(baseGeometry, ["perspective"], { width: 160, height: 120 });
    expect(views[0].pngBase64.startsWith("iVBORw0KGgo")).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("executes 2, 3, 5, and 10 concurrent workflows with full state isolation and cleanup", async () => {
    for (const count of [2, 3, 5, 10]) {
      const results = await Promise.all(
        Array.from({ length: count }, async (_, idx) => {
          const runtime = new UnifiedSceneRuntime(createDefaultRegistry(), { textures: false, detail: 2 });
          const manifest = sceneManifestFromGeometry(baseGeometry, {
            manifestId: `concurrent-${count}-${idx}`,
            assetId: `asset-${idx}`,
          });
          const summary = await runtime.loadManifest(manifest);
          const bounds = runtime.getSceneBounds();
          runtime.dispose();
          return { summary, bounds, remainingChildren: runtime.root.children.length };
        }),
      );

      for (const r of results) {
        expect(r.summary.ok).toBe(true);
        expect(r.bounds).not.toBeNull();
        expect(r.remainingChildren).toBe(0);
      }
    }
  });

  it("supports same-scene editing, workflow chaining, and failure isolation", async () => {
    const plan = makePlan("residential-architecture", "edit");
    const manifest = assembleManifestFromPlan(plan, "chained-villa");
    const added = SceneManifest.parse({
      ...manifest,
      assets: [
        ...manifest.assets,
        { ...structuredClone(manifest.assets[0]), id: "villa-pool", category: "landscape" },
      ],
      environment: { lightingPreset: "golden-hour", backgroundHex: "#f0e6d8", groundPlane: true },
    });
    expect(added.assets).toHaveLength(2);

    const removed = SceneManifest.parse({
      ...added,
      assets: added.assets.filter((a) => a.id !== "villa-pool"),
    });
    expect(removed.assets).toHaveLength(1);

    // Failure isolation: invalid runtime alongside valid runtime
    const goodRuntime = new UnifiedSceneRuntime(createDefaultRegistry(), { textures: false, detail: 2 });
    const badRuntime = new UnifiedSceneRuntime(createDefaultRegistry(), { textures: false, detail: 2 });

    const [goodRes, badRes] = await Promise.all([
      goodRuntime.loadManifest(sceneManifestFromGeometry(baseGeometry, { assetId: "good-1" })),
      badRuntime.loadManifest(assembleManifestFromPlan(makePlan("vehicle", "bad"), "bad-scene")),
    ]);

    expect(goodRes.ok).toBe(true);
    expect(badRes.ok).toBe(false);
    goodRuntime.dispose();
    badRuntime.dispose();
  });

  it("remains deterministic across 5 repeated executions with zero outbound network calls", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const outputs = Array.from({ length: 5 }, () => {
      const plan = makePlan("medieval-castle", "repeat");
      return JSON.stringify(assembleManifestFromPlan(plan, "castle-repeat"));
    });
    expect(new Set(outputs).size).toBe(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
