import { describe, expect, it } from "vitest";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { SketchModel, type Geometry } from "@/lib/vision/schemas";
import { buildingFromSketch } from "@/lib/geometry/building";
import {
  IDENTITY_TRANSFORM,
  REPRESENTATION_KINDS,
  RUNTIME_SUPPORTED_REPRESENTATIONS,
  SCENE_COORDINATE_SYSTEM,
  SCENE_COORDINATE_UNITS,
  SceneManifest,
  UnsupportedRepresentationError,
  assertSupportedRepresentation,
  geometryFromSceneManifest,
  isSupportedRepresentation,
  sceneManifestFromGeometry,
  validateSceneManifest,
} from "@/lib/scene/manifest";

const baseGeometry: Geometry = buildingFromSketch(SketchModel.parse(trace.model), [trace.aspect]).geometry!;

function makeGlbManifest(overrides: Partial<SceneManifest> = {}): SceneManifest {
  return SceneManifest.parse({
    id: "scene-glb-1",
    version: 1,
    coordinateSystem: SCENE_COORDINATE_SYSTEM,
    units: SCENE_COORDINATE_UNITS,
    assets: [
      {
        id: "chair-1",
        category: "furniture",
        representation: "glb-mesh",
        transform: IDENTITY_TRANSFORM,
        bounds: {
          normalized: { mode: "normalized", min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5], size: [1, 1, 1] },
          world: { mode: "world", unit: "m", min: [-0.4, 0, -0.4], max: [0.4, 0.9, 0.4], size: [0.8, 0.9, 0.8] },
        },
        provenance: "mock",
        exportable: true,
        assetMetadata: { name: "Lounge Chair" },
        validationStatus: "valid",
        assetUri: "https://example.invalid/assets/chair.glb",
      },
    ],
    ...overrides,
  });
}

describe("Phase 1.1 — SceneManifest contract & audit corrections", () => {
  describe("Schema validation", () => {
    it("accepts a valid canonical-geometry manifest", () => {
      const manifest = sceneManifestFromGeometry(baseGeometry);
      const result = validateSceneManifest(manifest, { requireRuntimeSupport: true });
      expect(result.ok).toBe(true);
      expect(manifest.version).toBe(1);
      expect(manifest.coordinateSystem).toBe("right-handed-y-up");
      expect(manifest.units).toBe("m");
    });

    it("accepts a valid GLB mesh manifest at schema level", () => {
      const manifest = makeGlbManifest();
      expect(SceneManifest.safeParse(manifest).success).toBe(true);
      expect(validateSceneManifest(manifest).ok).toBe(true);
    });

    it("accepts valid future extension representations at schema level", () => {
      for (const rep of ["procedural-terrain", "gaussian-splat", "point-cloud"] as const) {
        const parsed = SceneManifest.safeParse({
          id: `scene-${rep}`,
          version: 1,
          coordinateSystem: "right-handed-y-up",
          units: "m",
          assets: [
            {
              id: `asset-${rep}`,
              category: "environment",
              representation: rep,
              transform: IDENTITY_TRANSFORM,
              bounds: { world: { mode: "world", unit: "m", min: [0, 0, 0], max: [10, 2, 10], size: [10, 2, 10] } },
              provenance: "procedural",
              exportable: false,
              validationStatus: "unverified",
            },
          ],
        });
        expect(parsed.success).toBe(true);
      }
    });

    it("rejects unknown representation types", () => {
      const parsed = SceneManifest.safeParse({
        id: "scene-unknown",
        version: 1,
        coordinateSystem: "right-handed-y-up",
        units: "m",
        assets: [
          {
            id: "a1",
            category: "prop",
            representation: "voxel-grid",
            transform: IDENTITY_TRANSFORM,
            bounds: { normalized: { mode: "normalized", min: [0, 0, 0], max: [1, 1, 1], size: [1, 1, 1] } },
            provenance: "mock",
            exportable: true,
            validationStatus: "valid",
          },
        ],
      });
      expect(parsed.success).toBe(false);
    });

    it("rejects invalid manifest versions or coordinate systems", () => {
      const parsed = SceneManifest.safeParse({
        id: "bad-manifest",
        version: 2,
        coordinateSystem: "left-handed-z-up",
        units: "m",
        assets: [],
      });
      expect(parsed.success).toBe(false);
    });
  });

  describe("Runtime representation support", () => {
    it("marks only canonical-geometry as runtime-supported until GLB loader is implemented", () => {
      expect(REPRESENTATION_KINDS).toEqual([
        "canonical-geometry",
        "glb-mesh",
        "procedural-terrain",
        "gaussian-splat",
        "point-cloud",
      ]);
      expect([...RUNTIME_SUPPORTED_REPRESENTATIONS]).toEqual(["canonical-geometry"]);
      expect(isSupportedRepresentation("canonical-geometry")).toBe(true);
      expect(isSupportedRepresentation("glb-mesh")).toBe(false);
      expect(isSupportedRepresentation("procedural-terrain")).toBe(false);
      expect(isSupportedRepresentation("gaussian-splat")).toBe(false);
      expect(isSupportedRepresentation("point-cloud")).toBe(false);
    });

    it("fails closed when runtime support is required for unimplemented representations including glb-mesh", () => {
      const glbRes = validateSceneManifest(makeGlbManifest(), { requireRuntimeSupport: true });
      expect(glbRes.ok).toBe(false);

      for (const rep of ["glb-mesh", "procedural-terrain", "gaussian-splat", "point-cloud"] as const) {
        expect(() => assertSupportedRepresentation(rep)).toThrow(UnsupportedRepresentationError);
        const res = validateSceneManifest(
          {
            id: "scene-ext",
            version: 1,
            coordinateSystem: "right-handed-y-up",
            units: "m",
            assets: [
              {
                id: "ext-1",
                category: "environment",
                representation: rep,
                transform: IDENTITY_TRANSFORM,
                bounds: { world: { mode: "world", unit: "m", min: [0, 0, 0], max: [1, 1, 1], size: [1, 1, 1] } },
                provenance: "procedural",
                exportable: false,
                validationStatus: "unverified",
                ...(rep === "glb-mesh" ? { assetUri: "https://example.invalid/model.glb" } : {}),
              },
            ],
          },
          { requireRuntimeSupport: true },
        );
        expect(res.ok).toBe(false);
      }
    });
  });

  describe("Transform validation", () => {
    it("accepts valid finite transforms", () => {
      const m = makeGlbManifest();
      m.assets[0].transform = {
        position: [1.5, 0, -2.25],
        rotation: { order: "XYZ", unit: "deg", euler: [0, 45, 0] },
        scale: [1, 1.2, 1],
      };
      expect(SceneManifest.safeParse(m).success).toBe(true);
    });

    it("rejects non-identity transforms on canonical-geometry assets to keep world bounds consistent", () => {
      const manifest = sceneManifestFromGeometry(baseGeometry);
      const nonIdentity = structuredClone(manifest);
      nonIdentity.assets[0].transform = {
        position: [2, 0, 0],
        rotation: { order: "XYZ", unit: "deg", euler: [0, 90, 0] },
        scale: [1, 1, 1],
      };
      expect(SceneManifest.safeParse(nonIdentity).success).toBe(false);
    });

    it("rejects malformed position, rotation, scale, and non-finite values", () => {
      const base = makeGlbManifest();
      const badTransforms: unknown[] = [
        { ...IDENTITY_TRANSFORM, position: [0, 0] },
        { ...IDENTITY_TRANSFORM, position: [Number.NaN, 0, 0] },
        { ...IDENTITY_TRANSFORM, rotation: { order: "ZYX", unit: "deg", euler: [0, 0, 0] } },
        { ...IDENTITY_TRANSFORM, rotation: { order: "XYZ", unit: "rad", euler: [0, 0, 0] } },
        { ...IDENTITY_TRANSFORM, rotation: { order: "XYZ", unit: "deg", euler: [0, Number.POSITIVE_INFINITY, 0] } },
        { ...IDENTITY_TRANSFORM, scale: [1, 0, 1] },
        { ...IDENTITY_TRANSFORM, scale: [-1, 1, 1] },
        { ...IDENTITY_TRANSFORM, scale: [1, 1] },
      ];
      for (const transform of badTransforms) {
        const candidate = structuredClone(base) as unknown as Record<string, unknown>;
        ((candidate.assets as Record<string, unknown>[])[0]).transform = transform;
        expect(SceneManifest.safeParse(candidate).success).toBe(false);
      }
    });
  });

  describe("Bounds & metadata validation", () => {
    it("accepts valid normalized, world, and zero-thickness planar bounds", () => {
      const manifest = makeGlbManifest();
      expect(manifest.assets[0].bounds.normalized?.mode).toBe("normalized");
      expect(manifest.assets[0].bounds.world?.mode).toBe("world");
      expect(manifest.assets[0].bounds.world?.unit).toBe("m");

      const planar = makeGlbManifest();
      planar.assets[0].bounds = {
        normalized: { mode: "normalized", min: [-2, 0, -2], max: [2, 0, 2], size: [4, 0, 4] },
      };
      expect(SceneManifest.safeParse(planar).success).toBe(true);
    });

    it("rejects invalid min/max ordering, mismatched sizes, unsupported sourceUnits, or non-finite values", () => {
      const base = makeGlbManifest();
      const badBounds: unknown[] = [
        {},
        { normalized: { mode: "normalized", min: [2, 0, 0], max: [1, 1, 1], size: [1, 1, 1] } },
        { normalized: { mode: "normalized", min: [0, 0], max: [1, 1, 1], size: [1, 1, 1] } },
        { world: { mode: "world", unit: "m", min: [0, 0, 0], max: [Number.NaN, 1, 1], size: [1, 1, 1] } },
        { world: { mode: "world", unit: "cm", min: [0, 0, 0], max: [1, 1, 1], size: [1, 1, 1] } },
        { world: { mode: "world", unit: "m", min: [0, 0, 0], max: [2, 2, 2], size: [1, 2, 2] } },
      ];
      for (const bounds of badBounds) {
        const candidate = structuredClone(base) as unknown as Record<string, unknown>;
        ((candidate.assets as Record<string, unknown>[])[0]).bounds = bounds;
        expect(SceneManifest.safeParse(candidate).success).toBe(false);
      }

      const badUnits = structuredClone(base) as unknown as Record<string, unknown>;
      ((badUnits.assets as Record<string, unknown>[])[0]).assetMetadata = { sourceUnits: "parsecs" };
      expect(SceneManifest.safeParse(badUnits).success).toBe(false);
    });
  });

  describe("Representation payload validation", () => {
    it("requires canonicalGeometry for canonical-geometry and assetUri for glb-mesh, and rejects mismatches", () => {
      const validCanonical = sceneManifestFromGeometry(baseGeometry).assets[0];
      const missingCanonical = { ...validCanonical, canonicalGeometry: undefined };
      const mixedCanonical = { ...validCanonical, assetUri: "https://example.invalid/x.glb" };

      const validGlb = makeGlbManifest().assets[0];
      const missingGlbUri = { ...validGlb, assetUri: undefined };
      const mixedGlb = { ...validGlb, canonicalGeometry: baseGeometry };

      for (const badAsset of [missingCanonical, mixedCanonical, missingGlbUri, mixedGlb]) {
        expect(
          SceneManifest.safeParse({
            id: "payload-check",
            version: 1,
            coordinateSystem: "right-handed-y-up",
            units: "m",
            assets: [badAsset],
          }).success,
        ).toBe(false);
      }
    });
  });

  describe("Scene integrity & cycle detection", () => {
    function twoAssetManifest(extra: Record<string, unknown> = {}) {
      const a = makeGlbManifest().assets[0];
      const b = { ...structuredClone(a), id: "table-1" };
      const c = { ...structuredClone(a), id: "lamp-1" };
      return {
        id: "multi-asset",
        version: 1 as const,
        coordinateSystem: SCENE_COORDINATE_SYSTEM,
        units: SCENE_COORDINATE_UNITS,
        assets: [a, b, c],
        ...extra,
      };
    }

    it("accepts valid acyclic dependencies and unique relationships", () => {
      const valid = twoAssetManifest({
        relationships: [{ id: "rel-1", fromAssetId: "lamp-1", toAssetId: "table-1", kind: "supported-by" }],
        dependencies: [
          { assetId: "lamp-1", dependsOnAssetId: "table-1" },
          { assetId: "table-1", dependsOnAssetId: "chair-1" },
        ],
      });
      expect(SceneManifest.safeParse(valid).success).toBe(true);
    });

    it("rejects duplicate asset IDs, duplicate relationship IDs, duplicate dependencies, and dangling references", () => {
      const a = makeGlbManifest().assets[0];
      expect(SceneManifest.safeParse(twoAssetManifest({ assets: [a, { ...a }] })).success).toBe(false);

      expect(
        SceneManifest.safeParse(
          twoAssetManifest({
            relationships: [
              { id: "r1", fromAssetId: "chair-1", toAssetId: "table-1", kind: "adjacent-to" },
              { id: "r1", fromAssetId: "lamp-1", toAssetId: "table-1", kind: "supported-by" },
            ],
          }),
        ).success,
      ).toBe(false);

      expect(
        SceneManifest.safeParse(
          twoAssetManifest({
            dependencies: [
              { assetId: "lamp-1", dependsOnAssetId: "table-1" },
              { assetId: "lamp-1", dependsOnAssetId: "table-1" },
            ],
          }),
        ).success,
      ).toBe(false);

      expect(
        SceneManifest.safeParse(
          twoAssetManifest({
            relationships: [{ id: "r1", fromAssetId: "chair-1", toAssetId: "missing", kind: "supported-by" }],
          }),
        ).success,
      ).toBe(false);
    });

    it("rejects self-dependencies, direct cycles, and indirect cycles", () => {
      expect(
        SceneManifest.safeParse(
          twoAssetManifest({ dependencies: [{ assetId: "chair-1", dependsOnAssetId: "chair-1" }] }),
        ).success,
      ).toBe(false);

      expect(
        SceneManifest.safeParse(
          twoAssetManifest({
            dependencies: [
              { assetId: "chair-1", dependsOnAssetId: "table-1" },
              { assetId: "table-1", dependsOnAssetId: "chair-1" },
            ],
          }),
        ).success,
      ).toBe(false);

      expect(
        SceneManifest.safeParse(
          twoAssetManifest({
            dependencies: [
              { assetId: "chair-1", dependsOnAssetId: "table-1" },
              { assetId: "table-1", dependsOnAssetId: "lamp-1" },
              { assetId: "lamp-1", dependsOnAssetId: "chair-1" },
            ],
          }),
        ).success,
      ).toBe(false);
    });

    it("does not collide dependency edge keys when asset IDs contain '->'", () => {
      const template = makeGlbManifest().assets[0];
      const assets = ["a->b", "c", "a", "b->c"].map((id) => ({ ...structuredClone(template), id }));
      const manifest = {
        id: "delimiter-ids",
        version: 1 as const,
        coordinateSystem: SCENE_COORDINATE_SYSTEM,
        units: SCENE_COORDINATE_UNITS,
        assets,
        dependencies: [
          { assetId: "a->b", dependsOnAssetId: "c" },
          { assetId: "a", dependsOnAssetId: "b->c" },
        ],
      };
      expect(SceneManifest.safeParse(manifest).success).toBe(true);
    });

    it("handles large dependency chains and cycles iteratively without stack overflow", () => {
      const template = makeGlbManifest().assets[0];
      const count = 400;
      const assets = Array.from({ length: count }, (_, i) => ({ ...structuredClone(template), id: `n-${i}` }));
      const dependencies = Array.from({ length: count - 1 }, (_, i) => ({
        assetId: `n-${i}`,
        dependsOnAssetId: `n-${i + 1}`,
      }));
      const acyclic = {
        id: "large-acyclic",
        version: 1 as const,
        coordinateSystem: SCENE_COORDINATE_SYSTEM,
        units: SCENE_COORDINATE_UNITS,
        assets,
        dependencies,
      };
      expect(SceneManifest.safeParse(acyclic).success).toBe(true);

      const cyclic = {
        ...acyclic,
        id: "large-cyclic",
        dependencies: [...dependencies, { assetId: `n-${count - 1}`, dependsOnAssetId: "n-0" }],
      };
      expect(SceneManifest.safeParse(cyclic).success).toBe(false);
    });
  });

  describe("Backward-compatible Geometry adapter & bounds completeness", () => {
    it("wraps valid Geometry into a schema-valid SceneManifest without mutating input", () => {
      const snapshot = structuredClone(baseGeometry);
      const manifest = sceneManifestFromGeometry(baseGeometry, {
        name: "School Plan A",
        provenance: "canonical",
      });
      expect(baseGeometry).toEqual(snapshot);
      expect(validateSceneManifest(manifest, { requireRuntimeSupport: true }).ok).toBe(true);
      expect(manifest.assets[0].assetMetadata.sourceUnits).toBe(baseGeometry.units);

      const reconstructed = geometryFromSceneManifest(manifest);
      expect(reconstructed).toEqual(baseGeometry);
      if (reconstructed) {
        reconstructed.walls[0].height = 99;
        expect(manifest.assets[0].canonicalGeometry?.walls[0].height).not.toBe(99);
      }
    });

    it("includes wall thickness, furniture, parametric forms, footprints, and pitched roof rise in world bounds", () => {
      const extended: Geometry = {
        ...structuredClone(baseGeometry),
        units: "m",
        floor: [[0, 0], [4, 0], [4, 4], [0, 4]],
        walls: [{ id: "w1", a: [0, 0], b: [4, 0], thickness: 0.4, height: 3 }],
        openings: [],
        slabs: [],
        stairs: [],
        pergolas: [],
        columns: [],
        levels: [{ id: "l0", name: "Ground", base: 0, height: 3 }],
        furniture: [{ id: "f1", label: "Desk", x: 6, y: 1, w: 2, d: 1, h: 1.5, rotation: 0, color: "#8a6a50" }],
        forms: [{
          id: "canopy-1",
          label: "Entry canopy",
          role: "canopy",
          kind: "extrude",
          outline: [[-2, 0], [0, 0], [0, 2], [-2, 2]],
          base: 0,
          height: 2,
          provenance: "proposed",
        }],
        roof: { kind: "gable", pitchDeg: 45, slopeAxis: "y" },
      };

      const world = sceneManifestFromGeometry(extended).assets[0].bounds.world!;
      // Wall thickness 0.4 expands x=4 to 4.2, furniture extends x to 7, canopy extends x to -2
      expect(world.min[0]).toBeCloseTo(-2, 4);
      expect(world.max[0]).toBeCloseTo(7, 4);
      // Gable roof over 4m span at 45 deg adds 2m above 3m wall/level top -> 5m
      expect(world.max[1]).toBeCloseTo(5, 4);
      // Wall thickness 0.4 at y=0 extends z (= -y) to +0.2
      expect(world.max[2]).toBeCloseTo(0.2, 4);
    });

    it("expands form.instances with positive/negative offsets, rotation, and scale without including un-instanced origin", () => {
      const instanced: Geometry = {
        ...structuredClone(baseGeometry),
        units: "m",
        floor: [[0, 0], [2, 0], [2, 2], [0, 2]],
        walls: [],
        openings: [],
        slabs: [],
        stairs: [],
        pergolas: [],
        columns: [],
        levels: [],
        furniture: [],
        roof: { kind: "none", pitchDeg: 0 },
        forms: [{
          id: "post-1",
          label: "Instanced post",
          role: "colonnade",
          kind: "extrude",
          // Base outline at [50..52, 50..52] is distant from instances; flushInstances() replaces it.
          outline: [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]],
          base: 0,
          height: 2,
          provenance: "proposed",
          instances: [
            { id: "i1", at: [10, 0, 1], rotation: 0, scale: 2 },
            { id: "i2", at: [-8, -4, -0.5], rotation: 45, scale: 1 },
          ],
        }],
      };
      const world = sceneManifestFromGeometry(instanced).assets[0].bounds.world!;
      // i1 at x=10 with scale=2 -> [9, 11], y: [1, 5]
      expect(world.max[0]).toBeCloseTo(11, 4);
      expect(world.max[1]).toBeCloseTo(5, 4);
      // i2 at x=-8, y=-4 with 45 deg rotation -> half-diagonal ~0.7071
      expect(world.min[0]).toBeCloseTo(-8 - Math.SQRT1_2, 4);
      expect(world.min[1]).toBeCloseTo(-0.5, 4);
      expect(world.max[2]).toBeCloseTo(4 + Math.SQRT1_2, 4);

      // Verify distant base outline is not included when instances are present
      const distant = structuredClone(instanced);
      (distant.forms![0] as Extract<NonNullable<Geometry["forms"]>[number], { kind: "extrude" }>).outline = [
        [50, 50], [52, 50], [52, 52], [50, 52],
      ];
      const distantWorld = sceneManifestFromGeometry(distant).assets[0].bounds.world!;
      // Instance i1 at [10,0,1] with scale=2 places [50..52] at [110..114], distinct from [50..52]
      expect(distantWorld.min[0]).toBeCloseTo(-8 - Math.SQRT2, 4);
      expect(distantWorld.max[0]).toBeCloseTo(114, 4);
    });

    it("accounts for flat roof thickness, asymmetric shed/gable roofs, and differently oriented wall openings", () => {
      const flatRoof: Geometry = {
        ...structuredClone(baseGeometry),
        units: "m",
        floor: [[0, 0], [4, 0], [4, 4], [0, 4]],
        walls: [
          { id: "w-x", a: [0, 0], b: [4, 0], thickness: 0.2, height: 3 },
          { id: "w-y", a: [4, 0], b: [4, 4], thickness: 0.2, height: 3 },
        ],
        openings: [
          { id: "d1", wallId: "w-x", kind: "door", offset: 1, width: 1, height: 2.2, sill: 0, recess: 0.3 },
          { id: "w1", wallId: "w-y", kind: "window", offset: 1, width: 1.2, height: 1.2, sill: 1, recess: -0.25 },
          { id: "p1", wallId: "w-x", kind: "passage", offset: 2.5, width: 1, height: 2.5, sill: 0 },
        ],
        slabs: [],
        stairs: [],
        pergolas: [],
        columns: [],
        levels: [],
        furniture: [],
        forms: [],
        roof: { kind: "flat", pitchDeg: 0, drainage: [{ label: "East gutter", path: [[0, 0], [5, 0]] }] },
      };
      const flatWorld = sceneManifestFromGeometry(flatRoof).assets[0].bounds.world!;
      expect(flatWorld.max[1]).toBeCloseTo(3.12, 4);
      expect(flatWorld.max[0]).toBeCloseTo(5, 4);

      const shedRoof: Geometry = {
        ...flatRoof,
        roof: { kind: "shed", pitchDeg: 45, slopeAxis: "x", outline: [[0, 0], [6, 0], [4, 4], [0, 4]] },
      };
      const shedWorld = sceneManifestFromGeometry(shedRoof).assets[0].bounds.world!;
      expect(shedWorld.max[0]).toBeCloseTo(6, 4);
      expect(shedWorld.max[1]).toBeCloseTo(9, 4);
    });

    it("preserves non-metre source units while reporting world bounds in metres", () => {
      const mmGeometry: Geometry = {
        ...structuredClone(baseGeometry),
        units: "mm",
        floor: [[0, 0], [10000, 0], [10000, 8000], [0, 8000]],
        walls: [{ id: "w1", a: [0, 0], b: [10000, 0], thickness: 200, height: 3000 }],
        openings: [],
        slabs: [],
        stairs: [],
        pergolas: [],
        columns: [],
        levels: [],
        furniture: [],
        forms: [],
        roof: { kind: "flat", pitchDeg: 0 },
        revision: 4,
      };
      const manifest = sceneManifestFromGeometry(mmGeometry);
      expect(manifest.units).toBe("m");
      expect(manifest.assets[0].assetMetadata.sourceUnits).toBe("mm");
      expect(manifest.assets[0].assetMetadata.revision).toBe(4);
      expect(manifest.assets[0].bounds.world?.unit).toBe("m");
      expect(manifest.assets[0].bounds.world?.size[0]).toBeCloseTo(10.2, 4);
      expect(manifest.assets[0].bounds.world?.size[1]).toBeCloseTo(3.12, 4);
      expect(manifest.assets[0].bounds.world?.size[2]).toBeCloseTo(8.1, 4);
      expect(geometryFromSceneManifest(manifest)?.units).toBe("mm");
    });
  });
});
