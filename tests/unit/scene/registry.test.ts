import { describe, expect, it } from "vitest";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { SketchModel, type Geometry } from "@/lib/vision/schemas";
import { buildingFromSketch } from "@/lib/geometry/building";
import {
  IDENTITY_TRANSFORM,
  SCENE_COORDINATE_SYSTEM,
  SCENE_COORDINATE_UNITS,
  SceneManifest,
  UnsupportedRepresentationError,
  sceneManifestFromGeometry,
} from "@/lib/scene/manifest";
import { RepresentationRegistry, createDefaultRegistry } from "@/lib/scene/registry";

const baseGeometry: Geometry = buildingFromSketch(SketchModel.parse(trace.model), [trace.aspect]).geometry!;

describe("Phase 2A — RepresentationRegistry", () => {
  it("registers canonical-geometry by default and rejects unimplemented representations fail-closed", () => {
    const registry = createDefaultRegistry();
    expect(registry.has("canonical-geometry")).toBe(true);
    expect(registry.resolve("canonical-geometry").kind).toBe("canonical-geometry");

    for (const rep of ["glb-mesh", "procedural-terrain", "gaussian-splat", "point-cloud"] as const) {
      expect(registry.has(rep)).toBe(false);
      expect(() => registry.resolve(rep)).toThrow(UnsupportedRepresentationError);
    }
  });

  it("forbids registering an adapter for a runtime-unsupported representation", () => {
    const registry = new RepresentationRegistry();
    expect(() =>
      registry.register({
        kind: "glb-mesh",
        canExport: true,
        load: () => ({ ok: false, assetId: "x", representation: "glb-mesh", errors: ["not supported"] }),
      }),
    ).toThrow(UnsupportedRepresentationError);
  });

  it("loads a valid canonical-geometry asset and isolates unsupported asset errors", async () => {
    const registry = createDefaultRegistry();
    const manifest = sceneManifestFromGeometry(baseGeometry);
    const res = await registry.loadAsset(manifest.assets[0], { textures: false, detail: 2 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.handle.assetId).toBe(manifest.assets[0].id);
      res.handle.dispose();
    }

    const glbManifest = SceneManifest.parse({
      id: "glb-only",
      version: 1,
      coordinateSystem: SCENE_COORDINATE_SYSTEM,
      units: SCENE_COORDINATE_UNITS,
      assets: [
        {
          id: "chair-1",
          category: "furniture",
          representation: "glb-mesh",
          transform: IDENTITY_TRANSFORM,
          bounds: { normalized: { mode: "normalized", min: [0, 0, 0], max: [1, 1, 1], size: [1, 1, 1] } },
          provenance: "mock",
          exportable: true,
          validationStatus: "valid",
          assetUri: "https://example.invalid/chair.glb",
        },
      ],
    });
    const glbRes = await registry.loadAsset(glbManifest.assets[0]);
    expect(glbRes.ok).toBe(false);
  });
});
