import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { Geometry, LightingPreset } from "@/lib/vision/schemas";
import { ENVIRONMENT_INTENSITY, loadBundledEnvironment } from "./hdr-environment";
import { buildLighting, lightingPresetSpec, type LightingPresetSpec, type RenderQuality } from "./lighting";
import { MODEL_PRESENTATIONS, type ModelPresentation } from "./presentation";

let softwareGpuCached: boolean | undefined;

/** Whether WebGL is rasterised on the CPU; probed once on a throwaway context. */
export function detectSoftwareGpu(): boolean {
  if (softwareGpuCached !== undefined) return softwareGpuCached;
  if (typeof document === "undefined") {
    softwareGpuCached = false;
    return false;
  }
  try {
    const gl = document.createElement("canvas").getContext("webgl2") ?? document.createElement("canvas").getContext("webgl");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    const name = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    softwareGpuCached = /swiftshader|llvmpipe|softpipe|basic render driver/i.test(name);
  } catch {
    softwareGpuCached = false;
  }
  return softwareGpuCached;
}

export type ResolvedSceneStage = {
  background: number;
  exposure: number;
  fogDensity: number;
  presetSpec: LightingPresetSpec;
};

/** Resolve shared backdrop, exposure, and fog intensity from presentation + model sceneSettings. */
export function resolveSceneStage(
  presentation: ModelPresentation,
  sceneSettings?: Geometry["sceneSettings"],
  overridePreset?: LightingPreset,
  span = 1,
): ResolvedSceneStage {
  const presetSpec = lightingPresetSpec(sceneSettings, overridePreset);
  const basePresentation = MODEL_PRESENTATIONS[presentation];
  if (presentation !== "realistic") {
    return {
      background: new THREE.Color(basePresentation.background).getHex(),
      exposure: basePresentation.exposure,
      fogDensity: 0,
      presetSpec,
    };
  }
  const hasExplicitPreset = Boolean(overridePreset || sceneSettings?.lightingPreset);
  const background = hasExplicitPreset ? presetSpec.background : new THREE.Color(basePresentation.background).getHex();
  const exposure = sceneSettings?.exposure !== undefined
    ? sceneSettings.exposure
    : hasExplicitPreset && presetSpec.preset !== "daylight"
      ? Number((basePresentation.exposure * presetSpec.exposure).toFixed(3))
      : basePresentation.exposure;
  return {
    background,
    exposure,
    // Keep the same atmospheric perspective at architectural scale and at tower scale.
    fogDensity: presetSpec.fogDensity * 0.45 / Math.max(1, span / 60),
    presetSpec,
  };
}

/**
 * Apply shared renderer settings, sky backdrop, distance-attenuated fog, solar/interior lighting,
 * and a shadow-receiving architectural ground plane.
 */
export function stageArchitectureScene(params: {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  geometry: Geometry;
  bounds: THREE.Box3;
  quality: RenderQuality;
  presentation: ModelPresentation;
  lightingPreset?: LightingPreset;
  groundMode?: "apron" | "shadow-only";
}) {
  const { scene, renderer, geometry, bounds, quality, presentation, lightingPreset, groundMode = "apron" } = params;
  const size = bounds.getSize(new THREE.Vector3());
  const span = Math.max(size.x, size.y, size.z, 1);
  const stage = resolveSceneStage(presentation, geometry.sceneSettings, lightingPreset, span);

  renderer.setClearColor(stage.background, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = stage.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene.background = new THREE.Color(stage.background);
  scene.fog = quality.tier !== "low" && stage.fogDensity > 0
    ? new THREE.FogExp2(stage.background, stage.fogDensity)
    : null;

  const lighting = buildLighting(geometry, bounds, quality, { preset: lightingPreset });
  scene.add(lighting.group);

  const centre = bounds.getCenter(new THREE.Vector3());
  const groundGeom = new THREE.PlaneGeometry(span * 6, span * 6);
  const groundMat = groundMode === "apron" && presentation === "realistic" && quality.tier !== "low"
    ? new THREE.MeshStandardMaterial({ color: stage.presetSpec.groundColor, roughness: 0.94, metalness: 0 })
    : new THREE.ShadowMaterial({ opacity: 0.22 });
  const ground = new THREE.Mesh(groundGeom, groundMat);
  ground.name = "render-ground";
  ground.userData.kind = "render-ground";
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(centre.x, bounds.min.y - 0.015, centre.z);
  ground.receiveShadow = true;
  ground.visible = groundMode === "apron" ? (presentation === "realistic" ? quality.tier !== "low" : quality.shadows) : quality.shadows;
  scene.add(ground);

  return {
    stage,
    lighting,
    ground,
    dispose() {
      scene.remove(lighting.group);
      scene.remove(ground);
      groundGeom.dispose();
      groundMat.dispose();
    },
  };
}

/**
 * Upgrade the viewport once after its first frame. CPU rasterizers keep the direct
 * lighting and shadows rather than compiling environment shaders on the main thread.
 */
export function scheduleDeferredEnvironment(params: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  presentation: ModelPresentation;
  ready: () => Promise<void>;
  onUpdated: () => void;
  environment?: boolean;
}) {
  const { renderer, scene, presentation, ready, onUpdated, environment = true } = params;
  const controller = new AbortController();
  let target: THREE.WebGLRenderTarget | undefined;
  const firstPaint = new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

  void Promise.all([
    environment ? loadBundledEnvironment(presentation === "realistic" ? "outdoor" : "studio", controller.signal) : null,
    ready(),
    firstPaint,
  ]).then(([equirect]) => {
    try {
      if (controller.signal.aborted) return;
      if (environment) {
        const pmrem = new THREE.PMREMGenerator(renderer);
        const room = equirect ? null : new RoomEnvironment();
        try {
          target = equirect ? pmrem.fromEquirectangular(equirect) : pmrem.fromScene(room!, 0.04);
          scene.environment = target.texture;
          scene.environmentIntensity = ENVIRONMENT_INTENSITY[presentation];
        } finally {
          room?.dispose();
          pmrem.dispose();
        }
      }
    } finally {
      equirect?.dispose();
      if (!controller.signal.aborted) onUpdated();
    }
  }).catch(() => { /* Direct lighting remains usable if the environment cannot be prepared. */ });

  return {
    dispose() {
      controller.abort();
      if (target && scene.environment === target.texture) scene.environment = null;
      target?.dispose();
    },
  };
}
