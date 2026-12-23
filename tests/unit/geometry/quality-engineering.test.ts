import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { measureScenePerformance } from "@/lib/geometry/performance";
import { surfaceFactory, surfaceKind } from "@/lib/geometry/pbr";
import { LIGHTING_PRESETS, lightingPresetSpec } from "@/lib/geometry/lighting";
import { renderModelViews } from "@/lib/geometry/software-render";
import { classifyGeometryTier, summarizeGeometryTiers, verifyProtectedGeometry } from "@/lib/model/protection";
import { compileConstruction } from "@/lib/vision/construction";
import type { Geometry } from "@/lib/vision/schemas";
import { benchmarks } from "../../fixtures/architecture/benchmarks";

const sampleModel = (): Geometry => ({
  units: "m",
  floor: [[0, 0], [10, 0], [10, 8], [0, 8]],
  walls: [
    { id: "w-verified", a: [0, 0], b: [10, 0], thickness: 0.25, height: 3.2, provenance: "confirmed" },
    { id: "w-inferred", a: [10, 0], b: [10, 8], thickness: 0.25, height: 3.2, provenance: "observed" },
    { id: "w-generated", a: [10, 8], b: [0, 8], thickness: 0.25, height: 3.2, provenance: "proposed" },
    { id: "w-4", a: [0, 8], b: [0, 0], thickness: 0.25, height: 3.2, provenance: "proposed" },
  ],
  openings: [
    { id: "d-1", wallId: "w-verified", kind: "door", offset: 4, width: 1.2, height: 2.2, sill: 0, provenance: "confirmed" },
  ],
  furniture: [
    { id: "f-sofa", label: "Sofa", x: 3, y: 3, w: 2.2, d: 0.9, h: 0.85, rotation: 0, color: "#8c7a6b" },
  ],
  ceiling: true,
  roof: { kind: "flat", pitchDeg: 0, provenance: "proposed" },
  materials: { floor: "#d8d2c6", walls: "#ebe6dc", ceiling: "#f4f1ea", roof: "#4c535c" },
  siteEvidence: { source: "survey.pdf", provenance: "confirmed", boundary: [[0, 0], [15, 0], [15, 12], [0, 12]] },
  revision: 1,
});

describe("4-tier geometry protection", () => {
  it("classifies verified, inferred, generated, and decorative elements cleanly", () => {
    expect(classifyGeometryTier("confirmed")).toBe("verified");
    expect(classifyGeometryTier("observed")).toBe("inferred");
    expect(classifyGeometryTier("inferred")).toBe("inferred");
    expect(classifyGeometryTier("proposed")).toBe("generated");
    expect(classifyGeometryTier("proposed", { decorative: true })).toBe("decorative");
    // Confirmed always beats decorative so user-approved placements remain protected.
    expect(classifyGeometryTier("confirmed", { decorative: true })).toBe("verified");

    const summary = summarizeGeometryTiers(sampleModel());
    expect(summary.verified).toEqual(["w-verified", "d-1", "siteEvidence"]);
    expect(summary.inferred).toEqual(["w-inferred"]);
    expect(summary.generated).toEqual(["w-generated", "w-4"]);
    expect(summary.decorative).toEqual(["f-sofa"]);
  });

  it("blocks silent modification or removal of verified geometry and site evidence", () => {
    const before = sampleModel();
    const movedWall: Geometry = {
      ...structuredClone(before),
      walls: before.walls.map((w) => (w.id === "w-verified" ? { ...w, height: 4.0 } : w)),
    };
    const check = verifyProtectedGeometry(before, movedWall);
    expect(check.ok).toBe(false);
    expect(check.modifiedVerified).toContain("w-verified");

    const droppedSite: Geometry = { ...structuredClone(before), siteEvidence: undefined };
    const siteCheck = verifyProtectedGeometry(before, droppedSite);
    expect(siteCheck.ok).toBe(false);
    expect(siteCheck.modifiedSiteEvidence).toBe(true);

    // Changing only generated or decorative geometry passes.
    const safeChange: Geometry = {
      ...structuredClone(before),
      walls: before.walls.map((w) => (w.id === "w-generated" ? { ...w, height: 3.4 } : w)),
    };
    expect(verifyProtectedGeometry(before, safeChange).ok).toBe(true);
  });
});

describe("PBR material calibration, lighting presets, performance profiler, and grounded renders", () => {
  it("applies calibrated per-material normalScale instead of a flat global value", () => {
    const factory = surfaceFactory({ textures: true, relief: true });
    const brick = factory.get(surfaceKind("brick"), "#b5654a") as THREE.MeshStandardMaterial;
    const concrete = factory.get(surfaceKind("exposed-concrete"), "#a5a299") as THREE.MeshStandardMaterial;
    const timber = factory.get(surfaceKind("timber"), "#b08a5a") as THREE.MeshStandardMaterial;
    expect(brick.normalScale.x).toBeGreaterThan(concrete.normalScale.x);
    expect(brick.normalScale.x).toBeGreaterThan(timber.normalScale.x);
    expect(concrete.roughness).toBeGreaterThan(0.75);
    expect(brick.roughness).toBeGreaterThan(0.8);
    for (const m of factory.materials) m.dispose();
    for (const t of factory.textures) t.dispose();
  });

  it("supports all core architectural lighting presets consistently", () => {
    for (const key of ["daylight", "golden-hour", "overcast", "twilight", "interior", "studio"] as const) {
      expect(LIGHTING_PRESETS[key]).toBeDefined();
      const spec = lightingPresetSpec({ lightingPreset: key });
      expect(spec.preset).toBe(key);
      expect(spec.exposure).toBeGreaterThan(0.5);
    }
    expect(LIGHTING_PRESETS["golden-hour"].elevationDeg).toBeLessThan(LIGHTING_PRESETS.daylight.elevationDeg);
    expect(LIGHTING_PRESETS.twilight.interiorIntensity).toBeGreaterThan(LIGHTING_PRESETS.daylight.interiorIntensity);
  });

  it("profiles draw calls, triangles, materials, textures, and flags budget overruns", () => {
    const fixture = benchmarks[0];
    const compiled = compileConstruction(fixture.plan, fixture.sources);
    expect(compiled.geometry).not.toBeNull();
    const built = buildReferenceScene(compiled.geometry!, { textures: true, relief: true, detail: 3 });
    const desktop = measureScenePerformance(built.object, { target: "desktop" });
    expect(desktop.meshCount).toBeGreaterThan(10);
    expect(desktop.triangles).toBeGreaterThan(200);
    expect(desktop.uniqueMaterials).toBeGreaterThan(2);
    expect(desktop.maxTextureSize).toBeLessThanOrEqual(2048);

    const tight = measureScenePerformance(built.object, { budget: { maxDrawCalls: 5, maxTriangles: 100 } });
    expect(tight.warnings.length).toBeGreaterThanOrEqual(2);
    built.object.traverse((n) => {
      if (n instanceof THREE.Mesh) n.geometry.dispose();
    });
    for (const m of built.materials) m.dispose();
    for (const t of built.textures) t.dispose();
  });

  it("renders grounded software PNG views across daylight and twilight presets", () => {
    const fixture = benchmarks[0];
    const compiled = compileConstruction(fixture.plan, fixture.sources);
    const model = { ...compiled.geometry!, sceneSettings: { lightingPreset: "daylight" as const } };
    const daylight = renderModelViews(model, ["perspective", "front"], { width: 320, height: 220 });
    expect(daylight).toHaveLength(2);
    expect(daylight[0].pngBase64.length).toBeGreaterThan(500);

    const twilight = renderModelViews({ ...model, sceneSettings: { lightingPreset: "twilight" } }, ["perspective"], { width: 320, height: 220 });
    expect(twilight[0].pngBase64).not.toBe(daylight[0].pngBase64);
  });
});
