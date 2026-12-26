import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SceneManifest, sceneManifestFromGeometry } from "@/lib/scene/manifest";
import { Geometry } from "@/lib/vision/schemas";
import { validateGeometry } from "@/lib/geometry/validate";
import { renderModelViews } from "@/lib/geometry/software-render";
import { ScenePlan } from "@/lib/3d-engine/scene-plan";
import { evaluateSceneQuality } from "@/lib/3d-engine/quality-evaluator";
import { assembleManifestFromPlan, refineManifestDefects } from "@/lib/3d-engine/pipeline";

const LUNA6_VILLA_PLAN = {
  category: "residential-architecture",
  title: "Luxury Modern Villa with Landscaped Grounds",
  summary: "A spacious modern villa with layered terraces, floor-to-ceiling glazing, a reflecting pool, and lush garden landscaping.",
  environment: { lightingPreset: "golden-hour", backgroundHex: "#f0e6d8", groundPlane: true },
  camera: { preferredView: "perspective", focalLengthMm: 35 },
  objects: [
    {
      id: "villa",
      name: "Luxury modern villa",
      category: "residence",
      modelingStrategy: "canonical-architecture",
      dimensionsMetres: [24, 9, 16],
      position: [0, 4.5, 0],
      material: "warm limestone, glass, dark bronze metal, timber",
      subcomponents: ["two offset storeys", "flat roof with deep overhangs", "floor-to-ceiling windows", "recessed entrance"],
    },
    {
      id: "pool",
      name: "Reflecting pool",
      category: "landscape-feature",
      modelingStrategy: "canonical-architecture",
      dimensionsMetres: [15, 0.35, 4],
      position: [0, 0.18, 11],
      material: "deep turquoise water, pale stone coping",
      subcomponents: ["infinity edge", "submerged entry steps"],
    },
    {
      id: "trees",
      name: "Mature garden trees",
      category: "landscaping",
      modelingStrategy: "glb-asset",
      dimensionsMetres: [12, 8, 10],
      position: [-15, 4, 1],
      material: "olive-green foliage, textured natural trunks",
      subcomponents: ["multi-trunk sculptural forms", "dense canopy"],
    },
    {
      id: "garden",
      name: "Formal planting beds",
      category: "landscaping",
      modelingStrategy: "canonical-architecture",
      dimensionsMetres: [30, 0.8, 18],
      position: [0, 0.4, -13],
      material: "ornamental grasses, clipped shrubs, pale gravel",
      subcomponents: ["layered planting", "low hedges"],
    },
  ],
};

describe("Luna 6 Live Villa Scene Execution & Visual Benchmark", () => {
  it("validates, assembles, refines, renders PNGs, and persists the exact Luna 6 villa ScenePlan", () => {
    const plan = ScenePlan.parse(LUNA6_VILLA_PLAN);
    const manifest = assembleManifestFromPlan(plan, "luna6-villa");
    const report = evaluateSceneQuality(plan, manifest);
    expect(report.accepted).toBe(true);

    const refined = refineManifestDefects(plan, manifest, report);
    const reopened = SceneManifest.parse(JSON.parse(JSON.stringify(refined)));
    expect(reopened).toEqual(refined);

    // Construct canonical architectural Geometry matching the 24x16m villa + pool
    const villaGeometry = Geometry.parse({
      units: "m",
      floor: [[-12, -8], [12, -8], [12, 8], [-12, 8]],
      walls: [
        { id: "w-south", a: [-12, -8], b: [12, -8], thickness: 0.3, height: 6.5, glazed: true },
        { id: "w-east", a: [12, -8], b: [12, 8], thickness: 0.3, height: 6.5 },
        { id: "w-north", a: [12, 8], b: [-12, 8], thickness: 0.3, height: 6.5, glazed: true },
        { id: "w-west", a: [-12, 8], b: [-12, -8], thickness: 0.3, height: 6.5 },
      ],
      openings: [
        { id: "entry-door", wallId: "w-south", kind: "door", offset: 10, width: 2.2, height: 2.8, sill: 0, assembly: "glazed" },
      ],
      furniture: [],
      ceiling: true,
      roof: { kind: "flat", pitchDeg: 0 },
      materials: { floor: "#d9cdb8", walls: "#e6dfd3", ceiling: "#f5f2eb", roof: "#4a4640" },
      sceneSettings: { lightingPreset: "golden-hour", preferredView: "perspective" },
    });
    expect(validateGeometry(villaGeometry).ok).toBe(true);

    const canonicalManifest = sceneManifestFromGeometry(villaGeometry, { assetId: "villa-canonical" });
    expect(canonicalManifest.assets[0].bounds.world?.size[0]).toBeCloseTo(24.3, 2);

    const views = renderModelViews(villaGeometry, ["perspective", "aerial", "human-eye"], { width: 320, height: 240 });
    expect(views).toHaveLength(3);

    const outDir = join(process.cwd(), "test-results", "luna6-villa");
    mkdirSync(outDir, { recursive: true });
    for (const v of views) {
      expect(v.pngBase64.startsWith("iVBORw0KGgo")).toBe(true);
      writeFileSync(join(outDir, `villa-${v.view}.png`), Buffer.from(v.pngBase64, "base64"));
    }
  });
});
