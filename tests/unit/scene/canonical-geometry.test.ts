import { describe, expect, it } from "vitest";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { SketchModel, type Geometry } from "@/lib/vision/schemas";
import { buildingFromSketch } from "@/lib/geometry/building";
import { sceneManifestFromGeometry } from "@/lib/scene/manifest";
import { canonicalGeometryAdapter } from "@/lib/scene/adapters/canonical-geometry";

const baseGeometry: Geometry = buildingFromSketch(SketchModel.parse(trace.model), [trace.aspect]).geometry!;

describe("Phase 2A — CanonicalGeometryAdapter", () => {
  it("builds a Three.js Group via buildReferenceScene and disposes idempotently", () => {
    const manifest = sceneManifestFromGeometry(baseGeometry);
    const result = canonicalGeometryAdapter.load(manifest.assets[0], { textures: false, detail: 2 });
    expect("then" in result).toBe(false);
    if ("then" in result) return;

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.handle.group.userData).toEqual({
      assetId: manifest.assets[0].id,
      representation: "canonical-geometry",
    });
    expect(result.handle.group.children.length).toBe(1);
    expect(result.handle.bounds).toEqual(manifest.assets[0].bounds.world);

    result.handle.dispose();
    expect(result.handle.group.children.length).toBe(0);
    // Second dispose call must be a safe no-op
    expect(() => result.handle.dispose()).not.toThrow();
  });

  it("returns structured errors when canonicalGeometry fails validateGeometry()", () => {
    const invalidGeometry: Geometry = {
      ...structuredClone(baseGeometry),
      floor: [[0, 0], [2, 2], [2, 0], [0, 2]], // self-intersecting bowtie
    };
    const manifest = sceneManifestFromGeometry(invalidGeometry);
    const result = canonicalGeometryAdapter.load(manifest.assets[0], { textures: false });
    expect("then" in result).toBe(false);
    if ("then" in result) return;

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.length).toBeGreaterThan(0);
    }
  });
});
