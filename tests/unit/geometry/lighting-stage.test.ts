import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildLighting, renderQuality } from "@/lib/geometry/lighting";
import { surfaceNormals, surfacePattern } from "@/lib/geometry/pbr";
import { renderModelViews } from "@/lib/geometry/software-render";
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
