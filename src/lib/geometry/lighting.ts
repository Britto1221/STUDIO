import * as THREE from "three";
import type { Geometry, LightingPreset } from "@/lib/vision/schemas";
import { convertGeometry } from "./units";
import { distanceToSegment, pointInPolygon, polygonArea } from "./validate";

/**
 * A point well inside a room's outline: its centroid when that is inside, else the sampled point farthest from
 * the walls. L-shaped and curved rooms can have their centroid outside, where a light would sit in another room.
 */
export function insidePoint(outline: [number, number][], holes: [number, number][][] = []): [number, number] {
  const centroid: [number, number] = [outline.reduce((s, p) => s + p[0], 0) / outline.length, outline.reduce((s, p) => s + p[1], 0) / outline.length];
  const inside = (p: [number, number]) => pointInPolygon(p, outline) && !holes.some((hole) => pointInPolygon(p, hole));
  const clearance = (p: [number, number]) => Math.min(...[outline, ...holes].flatMap((ring) => ring.map((a, i) => distanceToSegment(p, a, ring[(i + 1) % ring.length]))));
  const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let best: [number, number] | null = inside(centroid) ? centroid : null;
  let score = best ? clearance(best) : -1;
  const steps = 16;
  for (let i = 1; i < steps; i++) for (let j = 1; j < steps; j++) {
    const p: [number, number] = [x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * j) / steps];
    if (!inside(p)) continue;
    const c = clearance(p);
    // The centroid is kept unless a sampled point is clearly farther from the walls.
    if (c > score * 1.5) { best = p; score = c; }
  }
  return best ?? centroid;
}

// Lighting and render quality for the 3D studio. Pure scene construction: the browser-only parts (renderer,
// environment map, post-processing) live in the viewer, which reads the quality chosen here.

export type QualityTier = "low" | "medium" | "high";
export type RenderQuality = {
  tier: QualityTier;
  pixelRatio: number;
  antialias: boolean;
  shadows: boolean;
  shadowMapSize: number;
  /** Interior lights placed in the largest rooms. */
  interiorLights: number;
  ambientOcclusion: boolean;
  textures: boolean;
  /** Normal-mapped surface relief (joints, coursing). Costly on weak or software GPUs, so high tier only. */
  relief: boolean;
};

export type DeviceInfo = {
  width: number;
  devicePixelRatio: number;
  /** navigator.hardwareConcurrency; unknown is treated as modest. */
  cores?: number;
  /** navigator.deviceMemory in GB, where the browser reports it. */
  memoryGb?: number;
  /** A touch-first device (pointer: coarse). */
  coarsePointer: boolean;
  /** The user asked to save data. */
  saveData?: boolean;
  /** WebGL runs on a CPU rasteriser (SwiftShader, llvmpipe, a basic display driver): never above medium. */
  softwareGpu?: boolean;
};

/** Chooses the quality a device can hold: phones and low-memory devices get fewer lights, smaller shadows and no AO. */
export function renderQuality(device: DeviceInfo): RenderQuality {
  const cores = device.cores ?? 4;
  const memory = device.memoryGb ?? 4;
  const mobile = device.coarsePointer || device.width < 768;
  const tier: QualityTier = device.saveData || cores <= 2 || memory <= 2 ? "low"
    : mobile || device.softwareGpu || cores <= 4 || memory <= 4 ? "medium" : "high";
  const ratio = Math.max(1, device.devicePixelRatio || 1);
  if (tier === "low") return { tier, pixelRatio: 1, antialias: false, shadows: false, shadowMapSize: 0, interiorLights: 0, ambientOcclusion: false, textures: false, relief: false };
  if (tier === "medium") return { tier, pixelRatio: Math.min(ratio, 1.5), antialias: true, shadows: true, shadowMapSize: 1024, interiorLights: 4, ambientOcclusion: false, textures: true, relief: false };
  return { tier, pixelRatio: Math.min(ratio, 2), antialias: true, shadows: true, shadowMapSize: 2048, interiorLights: 8, ambientOcclusion: true, textures: true, relief: true };
}

/**
 * Where the sun stands, 50 degrees up by default. The plan's front faces -Y (scene +z), so the default azimuth puts
 * the sun at the front-left, as elevations are conventionally lit; 225 had it behind the drawn front, leaving it flat.
 */
export function sunDirection(azimuthDeg = 315, elevationDeg = 50) {
  const a = THREE.MathUtils.degToRad(azimuthDeg), e = THREE.MathUtils.degToRad(elevationDeg);
  return new THREE.Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)).normalize();
}

export type LightingPresetSpec = {
  preset: LightingPreset;
  label: string;
  azimuthDeg: number;
  elevationDeg: number;
  sunColor: number;
  sunIntensity: number;
  fillColor: number;
  fillIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  interiorIntensity: number;
  exposure: number;
  background: number;
  skyTop: number;
  skyHorizon: number;
  fogDensity: number;
  groundColor: number;
};

export const LIGHTING_PRESETS: Record<LightingPreset, LightingPresetSpec> = {
  daylight: {
    preset: "daylight",
    label: "Daylight",
    azimuthDeg: 315,
    elevationDeg: 50,
    sunColor: 0xfff1dc,
    sunIntensity: 2.9,
    fillColor: 0xdbe6f2,
    fillIntensity: 0.65,
    hemiSky: 0xe6eff7,
    hemiGround: 0x9b8f7e,
    hemiIntensity: 0.65,
    interiorIntensity: 6,
    exposure: 1,
    background: 0xe7edf1,
    skyTop: 0xdbe4ea,
    skyHorizon: 0xf0f4f7,
    fogDensity: 0.0045,
    groundColor: 0xd6d0c4,
  },
  "golden-hour": {
    preset: "golden-hour",
    label: "Golden Hour",
    azimuthDeg: 285,
    elevationDeg: 18,
    sunColor: 0xffc88a,
    sunIntensity: 3.1,
    fillColor: 0xb7c9e6,
    fillIntensity: 0.55,
    hemiSky: 0xffdfc2,
    hemiGround: 0x7b6a58,
    hemiIntensity: 0.58,
    interiorIntensity: 9,
    exposure: 1.06,
    background: 0xecdcc9,
    skyTop: 0xd6c4b8,
    skyHorizon: 0xf4dec5,
    fogDensity: 0.0055,
    groundColor: 0xc8bfb0,
  },
  overcast: {
    preset: "overcast",
    label: "Overcast",
    azimuthDeg: 325,
    elevationDeg: 64,
    sunColor: 0xf3f5f8,
    sunIntensity: 1.45,
    fillColor: 0xd9e1ea,
    fillIntensity: 0.95,
    hemiSky: 0xeaf0f6,
    hemiGround: 0xa4a09a,
    hemiIntensity: 1.05,
    interiorIntensity: 7.5,
    exposure: 1.02,
    background: 0xdce2e8,
    skyTop: 0xd0d8df,
    skyHorizon: 0xe4e9ee,
    fogDensity: 0.006,
    groundColor: 0xcdc8be,
  },
  twilight: {
    preset: "twilight",
    label: "Twilight",
    azimuthDeg: 295,
    elevationDeg: 9,
    sunColor: 0xff9f68,
    sunIntensity: 1.2,
    fillColor: 0x6f8fc2,
    fillIntensity: 0.72,
    hemiSky: 0x5c7aa6,
    hemiGround: 0x4b4744,
    hemiIntensity: 0.52,
    interiorIntensity: 15,
    exposure: 1.15,
    background: 0x263447,
    skyTop: 0x1c2838,
    skyHorizon: 0x455873,
    fogDensity: 0.0065,
    groundColor: 0x7d7a74,
  },
  interior: {
    preset: "interior",
    label: "Interior",
    azimuthDeg: 315,
    elevationDeg: 45,
    sunColor: 0xfff5e4,
    sunIntensity: 1.8,
    fillColor: 0xe6edf4,
    fillIntensity: 0.8,
    hemiSky: 0xf1f4f8,
    hemiGround: 0x9b8e7b,
    hemiIntensity: 0.85,
    interiorIntensity: 16,
    exposure: 1.12,
    background: 0xe9e6df,
    skyTop: 0xdedad2,
    skyHorizon: 0xeeebe5,
    fogDensity: 0.003,
    groundColor: 0xd9d3c7,
  },
  studio: {
    preset: "studio",
    label: "Studio",
    azimuthDeg: 320,
    elevationDeg: 52,
    sunColor: 0xffffff,
    sunIntensity: 2.6,
    fillColor: 0xe5ebf2,
    fillIntensity: 0.9,
    hemiSky: 0xf5f7fa,
    hemiGround: 0xa6a39e,
    hemiIntensity: 0.85,
    interiorIntensity: 4,
    exposure: 1,
    background: 0xf1f1ee,
    skyTop: 0xe8e9eb,
    skyHorizon: 0xf5f5f3,
    fogDensity: 0.0025,
    groundColor: 0xe2dfd8,
  },
};

export function lightingPresetSpec(
  sceneSettings?: Geometry["sceneSettings"],
  overridePreset?: LightingPreset,
): LightingPresetSpec {
  const preset = overridePreset ?? sceneSettings?.lightingPreset ?? "daylight";
  const base = LIGHTING_PRESETS[preset] ?? LIGHTING_PRESETS.daylight;
  return {
    ...base,
    azimuthDeg: sceneSettings?.sunAzimuthDeg ?? base.azimuthDeg,
    elevationDeg: sceneSettings?.sunElevationDeg ?? base.elevationDeg,
    exposure: sceneSettings?.exposure ?? base.exposure,
  };
}

export type Lighting = { group: THREE.Group; sun: THREE.DirectionalLight; interior: THREE.PointLight[]; spec: LightingPresetSpec };

/**
 * Daylight (sky and ground bounce, a directional sun whose shadow camera fits the building) and warm interior
 * lights in the largest rooms. Everything is added to one group, so the viewer can remove and dispose it.
 */
export function buildLighting(
  input: Geometry,
  bounds: THREE.Box3,
  quality: RenderQuality,
  options: { preset?: LightingPreset } = {},
): Lighting {
  const geometry = convertGeometry(input, "m");
  const spec = lightingPresetSpec(geometry.sceneSettings, options.preset);
  const group = new THREE.Group();
  group.name = "lighting";
  group.add(new THREE.HemisphereLight(spec.hemiSky, spec.hemiGround, spec.hemiIntensity));

  const centre = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const radius = Math.max(size.length() / 2, 1);
  const sun = new THREE.DirectionalLight(spec.sunColor, spec.sunIntensity);
  sun.name = "sun";
  sun.position.copy(centre).addScaledVector(sunDirection(spec.azimuthDeg, spec.elevationDeg), radius * 2.5);
  sun.target.position.copy(centre);
  const skyFill = new THREE.DirectionalLight(spec.fillColor, spec.fillIntensity);
  skyFill.name = "sky-fill";
  skyFill.position.copy(centre).addScaledVector(sunDirection((spec.azimuthDeg + 180) % 360, Math.max(20, spec.elevationDeg * 0.65)), radius * 2.5);
  skyFill.target.position.copy(centre);
  group.add(sun, sun.target, skyFill, skyFill.target);
  if (quality.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    // The shadow camera covers the building's bounding sphere and nothing more, so shadow texels stay small.
    const camera = sun.shadow.camera;
    camera.left = camera.bottom = -radius;
    camera.right = camera.top = radius;
    camera.near = radius * 0.5;
    camera.far = radius * 4.5;
    camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0003;
    // A normal bias fixed at 3 cm lifted shadows off every moulding and plinth, so contact shadows went missing.
    // It now follows the shadow texel size, which is what acne actually depends on.
    sun.shadow.normalBias = Math.max(0.006, (radius * 2 / quality.shadowMapSize) * 0.9);
    sun.shadow.radius = 4;
  }

  // Interior lights: the largest rooms first, one each, near the ceiling of their storey.
  const levelHeight = (base: number) => geometry.levels?.find((level) => Math.abs(level.base - base) < 1e-6)?.height ?? 3;
  const rooms = (geometry.slabs ?? [])
    .map((slab) => ({ slab, area: Math.abs(polygonArea(slab.outline)) }))
    .sort((a, b) => b.area - a.area)
    .slice(0, quality.interiorLights);
  const interior = rooms.map(({ slab, area }) => {
    const [cx, cy] = insidePoint(slab.outline, slab.holes);
    const light = new THREE.PointLight(0xffd9a8, spec.interiorIntensity, Math.sqrt(area) * 2.4, 2);
    light.name = `interior:${slab.spaceId}`;
    light.position.set(cx, slab.base + levelHeight(slab.base) * 0.8, -cy);
    group.add(light);
    return light;
  });
  return { group, sun, interior, spec };
}
