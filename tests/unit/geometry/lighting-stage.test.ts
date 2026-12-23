import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { fitProjectedModel } from "@/lib/geometry/camera-views";
import { buildLighting, renderQuality } from "@/lib/geometry/lighting";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { surfaceNormals, surfacePattern } from "@/lib/geometry/pbr";
import { renderModelViews } from "@/lib/geometry/software-render";
import { cloneStillPbr } from "@/lib/geometry/still-scene";
import { exportModelGlb } from "@/features/vision/export/model";
import { resolveSceneStage } from "@/lib/geometry/stage-scene";
import { applyOperations, normaliseOperation } from "@/lib/model/operations";
import { executeArchitecturalTool, type ArchitecturalToolContext } from "@/lib/vision/tools";
import type { Geometry } from "@/lib/vision/schemas";

const BASE_MODEL: Geometry = {
  units: "m",
  floor: [[0, 0], [8, 0], [8, 6], [0, 6]],
  walls: [
    { id: "w-south", a: [0, 0], b: [8, 0], height: 3.4, thickness: 0.25 },
    { id: "w-east", a: [8, 0], b: [8, 6], height: 3.4, thickness: 0.25 },
    { id: "w-north", a: [8, 6], b: [0, 6], height: 3.4, thickness: 0.25 },
    { id: "w-west", a: [0, 6], b: [0, 0], height: 3.4, thickness: 0.25 },
  ],
  openings: [
    { id: "win-1", kind: "window", wallId: "w-south", offset: 3, width: 2.2, height: 1.6, sill: 0.8 },
  ],
  furniture: [],
  ceiling: true,
  slabs: [
    {
      id: "slab-hall",
      spaceId: "hall",
      label: "Main Hall",
      base: 0,
      thickness: 0.2,
      provenance: "confirmed",
      outline: [[0, 0], [8, 0], [8, 6], [0, 6]],
    },
  ],
  roof: { kind: "flat", pitchDeg: 0 },
  materials: { floor: "#c9c0b2", walls: "#ebe6dc", ceiling: "#f4f1ea", roof: "#666b70" },
  revision: 1,
};

describe("lighting presets, scene settings, and shared staging", () => {
  it("fits off-axis instances without changing the model or clipping their corners", () => {
    const camera = new THREE.PerspectiveCamera(45, 1.8, 0.1, 100);
    camera.position.z = 20;
    const array = new THREE.InstancedMesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial(), 2);
    array.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-1, 0, 0));
    array.setMatrixAt(1, new THREE.Matrix4().makeTranslation(9, 0, 0));
    const before = array.instanceMatrix.array.slice();
    fitProjectedModel(camera, array);
    expect(camera.zoom).toBeGreaterThan(1);
    expect(new THREE.Vector3(10, 1, 1).project(camera).x).toBeCloseTo(0.93);
    expect(array.instanceMatrix.array).toEqual(before);
  });

  it("fits directional shadow texels around a long building in light space", () => {
    const quality = renderQuality({ width: 1280, devicePixelRatio: 1, coarsePointer: false, cores: 8, memoryGb: 8 });
    const bounds = new THREE.Box3(new THREE.Vector3(-24, 0, -4), new THREE.Vector3(24, 4, 4));
    const model = { ...BASE_MODEL, sceneSettings: { sunAzimuthDeg: 0, sunElevationDeg: 45 } };
    const camera = buildLighting(model, bounds, quality).sun.shadow.camera;
    expect(camera.top).toBeLessThan(camera.right / 2);
    for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
      const corner = new THREE.Vector3(x, y, z).project(camera);
      expect(Math.max(Math.abs(corner.x), Math.abs(corner.y), Math.abs(corner.z))).toBeLessThan(1);
    }
  });
  it("keeps a full-scale tower visible through the viewport fog", () => {
    const towerSpan = 828;
    const building = resolveSceneStage("realistic", { lightingPreset: "daylight" }, undefined, 60);
    const tower = resolveSceneStage("realistic", { lightingPreset: "daylight" }, undefined, towerSpan);
    expect(tower.fogDensity * towerSpan).toBeCloseTo(building.fogDensity * 60);
    const transmission = Math.exp(-Math.pow(tower.fogDensity * 2 * towerSpan, 2));
    expect(transmission).toBeGreaterThan(0.9);
  });

  it("renders frosted glazing and basin water as distinct dielectrics through draft, still and GLB", async () => {
    const original: Geometry = {
      ...BASE_MODEL,
      forms: [{ id: "basin", label: "Basin", kind: "component", role: "landscape", center: [10, 3], rotation: 0,
        base: 0, provenance: "proposed", component: { type: "landscape", shape: "water-basin", width: 3, depth: 2, height: 0.4 } }],
    };
    const edit = applyOperations(original, [{ kind: "set_element_material", elementId: "w-south", material: "frosted-glass" }]);
    if (!edit.ok) throw new Error(JSON.stringify(edit.refusals));
    expect(edit.model.walls).toEqual(original.walls);
    expect(edit.model.openings).toEqual(original.openings);
    const built = buildReferenceScene(edit.model, { textures: false });
    const frost = built.materials.find((material) => material.userData.surface === "frosted-glass")!;
    const water = built.materials.find((material) => material.userData.surface === "water")!;
    const frostStill = cloneStillPbr(frost);
    const waterStill = cloneStillPbr(water);
    try {
      expect(frost).toMatchObject({ transparent: true, opacity: 0.8, roughness: 0.36 });
      expect(frostStill).toMatchObject({ transparent: false, opacity: 1, ior: 1.52, transmission: 0.65, roughness: 0.36 });
      expect(waterStill).toMatchObject({ transparent: false, opacity: 1, ior: 1.333, transmission: 0.85, roughness: 0.1 });
      const visible = new Set<THREE.Material>();
      built.object.traverse((node) => {
        if (node instanceof THREE.Mesh) for (const material of [node.material].flat()) visible.add(material);
      });
      expect(visible.has(frost) && visible.has(water)).toBe(true);
    } finally {
      frostStill.dispose();
      waterStill.dispose();
      built.object.traverse((node) => { if (node instanceof THREE.Mesh) node.geometry.dispose(); });
      built.materials.forEach((material) => material.dispose());
    }

    vi.stubGlobal("FileReader", class {
      result: ArrayBuffer | null = null;
      onloadend: (() => void) | null = null;
      readAsArrayBuffer(blob: Blob) {
        void blob.arrayBuffer().then((value) => { this.result = value; this.onloadend?.(); });
      }
    });
    try {
      const glb = Buffer.from(await (await exportModelGlb(edit.model)).arrayBuffer());
      expect(glb.toString("ascii", 0, 4)).toBe("glTF");
      const manifest = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)));
      expect(manifest.materials).toEqual(expect.arrayContaining([
        expect.objectContaining({ extras: { surface: "frosted-glass" }, extensions: expect.objectContaining({
          KHR_materials_transmission: { transmissionFactor: 0.65 },
        }) }),
        expect.objectContaining({ extras: { surface: "water" }, extensions: expect.objectContaining({
          KHR_materials_ior: { ior: 1.333 },
        }) }),
      ]));
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("uses a persisted finish's roughness and protects an assigned confirmed element", () => {
    const result = applyOperations(BASE_MODEL, [{ kind: "set_surface_material", surface: "floor", material: "polished-concrete" }]);
    if (!result.ok) throw new Error(JSON.stringify(result.refusals));
    expect(result.model.surfaceMaterials).toEqual({ floor: "polished-concrete" });
    expect(result.model.slabs).toEqual(BASE_MODEL.slabs);
    const built = buildReferenceScene(result.model, { textures: false });
    const slab = built.object.getObjectByName("slab-hall") as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    expect(slab.material.roughness).toBeCloseTo(0.26);
    expect(slab.material.userData.surface).toBe("polished-concrete");
    built.object.traverse((node) => { if (node instanceof THREE.Mesh) node.geometry.dispose(); });
    built.materials.forEach((material) => material.dispose());
    expect(applyOperations({ ...BASE_MODEL, elementMaterials: [{ elementId: "slab-hall", material: "stone", color: "#c9c2b5" }] },
      [{ kind: "set_element_material", elementId: "slab-hall", material: "plywood" }], { provenance: "proposed" }))
      .toMatchObject({ ok: false, refusals: [{ needsConfirmation: true }] });
  });
  it("normalises and applies set_render_settings cleanly", () => {
    const wire = normaliseOperation({
      kind: "set_render_settings",
      lightingPreset: "golden-hour",
      sunAzimuthDeg: 270,
      sunElevationDeg: 18,
      exposure: 1.15,
      preferredView: "axonometric",
    });
    expect(wire.ok).toBe(true);
    if (!wire.ok) return;

    const applied = applyOperations(BASE_MODEL, [wire.operation]);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.model.revision).toBe(2);
    expect(applied.applied[0]?.targets).toEqual(["sceneSettings"]);
    expect(applied.model.sceneSettings).toEqual({
      lightingPreset: "golden-hour",
      sunAzimuthDeg: 270,
      sunElevationDeg: 18,
      exposure: 1.15,
      preferredView: "axonometric",
    });
  });

  it("executes configure_render_settings tool and records applied operations", () => {
    const ctx: ArchitecturalToolContext = { sourceCount: 0, model: BASE_MODEL };
    const result = executeArchitecturalTool("configure_render_settings", {
      lightingPreset: "twilight",
      sunAzimuthDeg: 295,
      sunElevationDeg: 10,
      preferredView: "perspective",
    }, ctx);
    expect(result.ok).toBe(true);
    expect(ctx.model?.sceneSettings?.lightingPreset).toBe("twilight");
    expect(ctx.appliedOperations).toHaveLength(1);
    expect(ctx.appliedOperations?.[0]?.kind).toBe("set_render_settings");
  });

  it("adjusts sun color, sun angle, and interior intensity across lighting presets", () => {
    const quality = renderQuality({ width: 1280, devicePixelRatio: 1, coarsePointer: false, cores: 8, memoryGb: 8 });
    const bounds = new THREE.Box3(new THREE.Vector3(0, 0, -6), new THREE.Vector3(8, 3.4, 0));
    const daylight = buildLighting(BASE_MODEL, bounds, quality);
    const twilight = buildLighting({
      ...BASE_MODEL,
      sceneSettings: { lightingPreset: "twilight", sunAzimuthDeg: 260, sunElevationDeg: 8 },
    }, bounds, quality);

    expect(daylight.sun.intensity).toBeGreaterThan(twilight.sun.intensity);
    expect(twilight.interior[0]?.intensity).toBeGreaterThan(daylight.interior[0]?.intensity ?? 0);
    expect(twilight.sun.position.y).toBeLessThan(daylight.sun.position.y);
  });

  it("caches procedural PBR pattern and normal byte arrays at module scope", () => {
    const a1 = surfacePattern("brick");
    const a2 = surfacePattern("brick");
    expect(a1).toBe(a2);

    const n1 = surfaceNormals("stone");
    const n2 = surfaceNormals("stone");
    expect(n1).not.toBeNull();
    expect(n1).toBe(n2);
    expect(surfaceNormals("plaster")).toBeNull();
  });

  it("reflects sceneSettings preferredView and lightingPreset in software renders", () => {
    const twilightModel: Geometry = {
      ...BASE_MODEL,
      sceneSettings: { lightingPreset: "twilight", preferredView: "axonometric" },
    };
    const dayViews = renderModelViews(BASE_MODEL, ["perspective"], { width: 180, height: 120 });
    const twilightViews = renderModelViews(twilightModel, undefined, { width: 180, height: 120 });

    expect(twilightViews[0]?.view).toBe("axonometric");
    expect(dayViews[0]?.pngBase64).not.toBe(twilightViews[0]?.pngBase64);
  });

  it("resolves shared scene staging defaults consistently", () => {
    const realisticDefault = resolveSceneStage("realistic");
    const realisticTwilight = resolveSceneStage("realistic", { lightingPreset: "twilight" });
    const clayStage = resolveSceneStage("clay", { lightingPreset: "twilight" });

    expect(realisticDefault.background).toBe(0xd6dce0);
    expect(realisticDefault.exposure).toBe(0.8);
    expect(realisticTwilight.background).toBe(0x263447);
    expect(clayStage.exposure).toBe(0.9);
    expect(clayStage.fogDensity).toBe(0);
  });
});
