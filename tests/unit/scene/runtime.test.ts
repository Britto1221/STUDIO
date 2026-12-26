import { describe, expect, it, vi } from "vitest";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { SketchModel, type Geometry } from "@/lib/vision/schemas";
import { buildingFromSketch } from "@/lib/geometry/building";
import {
  IDENTITY_TRANSFORM,
  SCENE_COORDINATE_SYSTEM,
  SCENE_COORDINATE_UNITS,
  SceneManifest,
  sceneManifestFromGeometry,
} from "@/lib/scene/manifest";
import { RepresentationRegistry, createDefaultRegistry } from "@/lib/scene/registry";
import { canonicalGeometryAdapter } from "@/lib/scene/adapters/canonical-geometry";
import { UnifiedSceneRuntime } from "@/lib/scene/runtime";

const baseGeometry: Geometry = buildingFromSketch(SketchModel.parse(trace.model), [trace.aspect]).geometry!;

function makeCanonicalAsset(id: string, geometry: Geometry = baseGeometry) {
  return sceneManifestFromGeometry(geometry, { assetId: id }).assets[0];
}

describe("Phase 2B — UnifiedSceneRuntime (canonical-geometry only)", () => {
  it("loads a valid canonical-geometry manifest and computes combined bounds", async () => {
    const runtime = new UnifiedSceneRuntime(createDefaultRegistry(), { textures: false, detail: 2 });
    const manifest = sceneManifestFromGeometry(baseGeometry, { manifestId: "scene-1", assetId: "bldg-1" });
    const summary = await runtime.loadManifest(manifest);

    expect(summary.ok).toBe(true);
    expect(summary.loadedIds).toEqual(["bldg-1"]);
    expect(summary.failedIds).toEqual([]);
    expect(runtime.getAsset("bldg-1")?.status).toBe("ready");
    expect(runtime.root.children.length).toBe(1);
    expect(runtime.getSceneBounds()).toEqual(manifest.assets[0].bounds.world);

    const readyEntry = runtime.getAsset("bldg-1");
    expect(readyEntry?.status).toBe("ready");

    runtime.dispose();
    expect(runtime.root.children.length).toBe(0);
    expect(runtime.getAsset("bldg-1")).toBeUndefined();
    expect(() => runtime.dispose()).not.toThrow();
  });

  it("disposes every ready asset exactly once on repeated runtime.dispose()", async () => {
    const runtime = new UnifiedSceneRuntime(createDefaultRegistry(), { textures: false, detail: 2 });
    const e1 = await runtime.addAsset(makeCanonicalAsset("bldg-1"));
    const e2 = await runtime.addAsset(makeCanonicalAsset("bldg-2"));
    expect(e1.status === "ready" && e2.status === "ready").toBe(true);

    const spy1 = vi.spyOn(e1.handle!, "dispose");
    const spy2 = vi.spyOn(e2.handle!, "dispose");

    runtime.dispose();
    runtime.dispose();

    expect(spy1).toHaveBeenCalledTimes(1);
    expect(spy2).toHaveBeenCalledTimes(1);
    expect(runtime.root.children.length).toBe(0);
    expect(runtime.getAsset("bldg-1")).toBeUndefined();
    expect(runtime.getAsset("bldg-2")).toBeUndefined();
  });

  it("supports multiple canonical assets, independent visibility, and combined bounds", async () => {
    const g2: Geometry = {
      ...structuredClone(baseGeometry),
      units: "m",
      floor: [[20, 0], [24, 0], [24, 4], [20, 4]],
      walls: [
        { id: "w2-1", a: [20, 0], b: [24, 0], thickness: 0.2, height: 6 },
        { id: "w2-2", a: [24, 0], b: [24, 4], thickness: 0.2, height: 6 },
        { id: "w2-3", a: [24, 4], b: [20, 4], thickness: 0.2, height: 6 },
        { id: "w2-4", a: [20, 4], b: [20, 0], thickness: 0.2, height: 6 },
      ],
      openings: [],
      slabs: [],
      stairs: [],
      pergolas: [],
      columns: [],
      levels: [],
      furniture: [],
      forms: [],
      rooms: undefined,
      footprints: undefined,
      editableMasses: undefined,
      roof: { kind: "none", pitchDeg: 0 },
    };
    const a1 = makeCanonicalAsset("bldg-1", baseGeometry);
    const a2 = makeCanonicalAsset("bldg-2", g2);
    const manifest = SceneManifest.parse({
      id: "multi-canonical",
      version: 1,
      coordinateSystem: SCENE_COORDINATE_SYSTEM,
      units: SCENE_COORDINATE_UNITS,
      assets: [a1, a2],
    });

    const runtime = new UnifiedSceneRuntime(createDefaultRegistry(), { textures: false, detail: 2 });
    const summary = await runtime.loadManifest(manifest);
    expect(summary.ok).toBe(true);
    expect(runtime.root.children.length).toBe(2);

    expect(runtime.setVisibility("bldg-1", false)).toBe(true);
    expect(runtime.getAsset("bldg-1")?.handle?.group.visible).toBe(false);
    expect(runtime.getAsset("bldg-2")?.handle?.group.visible).toBe(true);
    expect(runtime.setVisibility("missing", true)).toBe(false);

    const combined = runtime.getSceneBounds()!;
    expect(combined.max[0]).toBeCloseTo(a1.bounds.world!.max[0], 4);
    expect(combined.max[1]).toBeCloseTo(6, 4);

    runtime.dispose();
  });

  it("supports asset removal, replacement, duplicate ID rejection, and repeated disposal", async () => {
    const runtime = new UnifiedSceneRuntime(createDefaultRegistry(), { textures: false, detail: 2 });
    const a1 = makeCanonicalAsset("bldg-1");
    const first = await runtime.addAsset(a1);
    expect(first.status).toBe("ready");

    const dup = await runtime.addAsset(a1);
    expect(dup.status).toBe("error");

    const disposeSpy = vi.spyOn(first.handle!, "dispose");
    const replaced = await runtime.replaceAsset(makeCanonicalAsset("bldg-1"));
    expect(replaced.status).toBe("ready");
    expect(disposeSpy).toHaveBeenCalledTimes(1);

    expect(runtime.removeAsset("bldg-1")).toBe(true);
    expect(runtime.removeAsset("bldg-1")).toBe(false);
    expect(runtime.getSceneBounds()).toBeNull();

    runtime.dispose();
    expect(() => runtime.dispose()).not.toThrow();
  });

  it("isolates partial failures and rejects unsupported glb-mesh without breaking sibling assets", async () => {
    const valid = makeCanonicalAsset("bldg-1");
    const invalidCanonical = makeCanonicalAsset("bad-1", {
      ...structuredClone(baseGeometry),
      floor: [[0, 0], [2, 2], [2, 0], [0, 2]],
    });
    const glbAsset = SceneManifest.parse({
      id: "glb-helper",
      version: 1,
      coordinateSystem: SCENE_COORDINATE_SYSTEM,
      units: SCENE_COORDINATE_UNITS,
      assets: [{
        id: "glb-1",
        category: "furniture",
        representation: "glb-mesh",
        transform: IDENTITY_TRANSFORM,
        bounds: { normalized: { mode: "normalized", min: [0, 0, 0], max: [1, 1, 1], size: [1, 1, 1] } },
        provenance: "mock",
        exportable: true,
        validationStatus: "valid",
        assetUri: "https://example.invalid/chair.glb",
      }],
    }).assets[0];

    const manifest = SceneManifest.parse({
      id: "partial-fail",
      version: 1,
      coordinateSystem: SCENE_COORDINATE_SYSTEM,
      units: SCENE_COORDINATE_UNITS,
      assets: [valid, invalidCanonical, glbAsset],
    });

    const runtime = new UnifiedSceneRuntime(createDefaultRegistry(), { textures: false, detail: 2 });
    const summary = await runtime.loadManifest(manifest);
    expect(summary.ok).toBe(false);
    expect(summary.loadedIds).toEqual(["bldg-1"]);
    expect(summary.failedIds).toEqual(["bad-1", "glb-1"]);
    expect(runtime.getAsset("bldg-1")?.status).toBe("ready");
    expect(runtime.root.children.length).toBe(1);

    runtime.dispose();
  });

  it("cleans up stale results when an asset is removed or replaced while loading", async () => {
    let resolveLoad!: (res: ReturnType<typeof canonicalGeometryAdapter.load>) => void;
    const delayedRegistry = new RepresentationRegistry().register({
      kind: "canonical-geometry",
      canExport: true,
      load: () => new Promise((resolve) => { resolveLoad = resolve; }),
    });

    const runtime = new UnifiedSceneRuntime(delayedRegistry);
    const pending = runtime.addAsset(makeCanonicalAsset("async-1"));
    expect(runtime.getAsset("async-1")?.status).toBe("loading");

    // Remove while still loading
    expect(runtime.removeAsset("async-1")).toBe(true);

    const realResult = canonicalGeometryAdapter.load(makeCanonicalAsset("async-1"), { textures: false, detail: 2 });
    expect("then" in realResult).toBe(false);
    const disposeSpy = !("then" in realResult) && realResult.ok ? vi.spyOn(realResult.handle, "dispose") : null;
    resolveLoad(realResult);

    await pending;
    expect(disposeSpy).toHaveBeenCalledTimes(1);
    expect(runtime.root.children.length).toBe(0);

    runtime.dispose();
  });
});
