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
    fogDensity: presetSpec.fogDensity * 0.45,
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
  const stage = resolveSceneStage(presentation, geometry.sceneSettings, lightingPreset);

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
  const size = bounds.getSize(new THREE.Vector3());
  const span = Math.max(size.x, size.y, size.z, 1);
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
 * Defers synchronous PMREM + bundled HDRI decode until after initial frame paint so opening a 3D model
 * never stalls the main thread before rendering the first interactive frame.
 */
export function scheduleDeferredEnvironment(params: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  presentation: ModelPresentation;
  ready: () => Promise<void>;
  onUpdated: () => void;
}) {
  const { renderer, scene, presentation, ready, onUpdated } = params;
  const controller = new AbortController();
  const pmrem = new THREE.PMREMGenerator(renderer);
  let roomTexture: THREE.Texture | null = null;
  let hdriTexture: THREE.Texture | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  scene.environmentIntensity = ENVIRONMENT_INTENSITY[presentation];

  const upgradeRoom = () => {
    if (controller.signal.aborted) return;
    const roomScene = new RoomEnvironment();
    roomTexture = pmrem.fromScene(roomScene, 0.04).texture;
    roomScene.dispose();
    if (!hdriTexture) {
      scene.environment = roomTexture;
      onUpdated();
    }
  };

  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => {
      if (!controller.signal.aborted) timer = setTimeout(upgradeRoom, 0);
    });
  } else {
    timer = setTimeout(upgradeRoom, 0);
  }

  void Promise.all([
    loadBundledEnvironment(presentation === "realistic" ? "outdoor" : "studio", controller.signal),
    ready(),
  ]).then(([equirect]) => {
    if (controller.signal.aborted) {
      equirect?.dispose();
      return;
    }
    if (equirect) {
      hdriTexture = pmrem.fromEquirectangular(equirect).texture;
      equirect.dispose();
      scene.environment = hdriTexture;
    }
    onUpdated();
  });

  return {
    dispose() {
      controller.abort();
      if (timer !== undefined) clearTimeout(timer);
      roomTexture?.dispose();
      hdriTexture?.dispose();
      pmrem.dispose();
    },
  };
}
