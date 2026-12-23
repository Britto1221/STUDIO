import * as THREE from "three";
import type { MeshBVH } from "three-mesh-bvh";
import { stillRenderDimensions, stillRenderFrameBudget, type StillRenderLighting, type StillRenderProgress, type StillRenderSamples, type StillRenderSize } from "@/lib/geometry/still-render";
import { decodeHdrEnvironment, ENVIRONMENT_INTENSITY, loadBundledEnvironment, MAX_HDR_BYTES } from "@/lib/geometry/hdr-environment";
import { cloneStillPbr, pruneStillScene } from "@/lib/geometry/still-scene";

type StillRenderInput = {
  sourceScene: THREE.Scene;
  sourceCamera: THREE.Camera;
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  samples: StillRenderSamples;
  size?: StillRenderSize;
  lighting: StillRenderLighting;
  modelExposure?: number;
  hdri?: File;
  denoise?: boolean;
  coarsePointer: boolean;
  memoryGb?: number;
  signal: AbortSignal;
  onProgress(progress: StillRenderProgress): void;
};

type BVHGeometry = THREE.BufferGeometry & { boundsTree?: MeshBVH };
type BVHWorker = InstanceType<typeof import("three-mesh-bvh/worker").GenerateMeshBVHWorker>;
type StillGpuDevice = EventTarget & { destroy(): void };
type StillGpu = {
  requestAdapter(options: { powerPreference: "high-performance" }): Promise<{
    features: { has(name: string): boolean };
    limits: { maxTextureDimension2D: number; maxStorageBuffersPerShaderStage: number };
    requestDevice(options: { requiredFeatures: string[]; requiredLimits: Record<string, number> }): Promise<StillGpuDevice>;
  } | null>;
};

function abortError() {
  return new DOMException("Still render cancelled.", "AbortError");
}

function checkAborted(signal: AbortSignal) {
  if (signal.aborted) throw abortError();
}

async function filterStill(blob: Blob, signal: AbortSignal) {
  if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") return null;
  let worker: Worker | undefined;
  try {
    worker = new Worker(new URL("./still-grain.worker.ts", import.meta.url), { type: "module" });
    const active = worker;
    return await raceAbort(new Promise<Blob | null>((resolve) => {
      active.onmessage = ({ data }: MessageEvent<Blob | null>) => resolve(data);
      active.onerror = () => resolve(null);
      active.postMessage(blob);
    }), signal);
  } catch (error) {
    if (signal.aborted) throw error;
    return null;
  } finally {
    worker?.terminate();
  }
}

function raceAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    const onAbort = () => {
      signal.removeEventListener("abort", onAbort);
      reject(abortError());
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => { signal.removeEventListener("abort", onAbort); resolve(value); },
      (error: unknown) => { signal.removeEventListener("abort", onAbort); reject(error); },
    );
  });
}

async function prepareWithin<T>(promise: Promise<T>, signal: AbortSignal, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await raceAbort(Promise.race([
      promise,
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); }),
    ]), signal);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function createSky() {
  const width = 128, height = 64;
  const pixels = new Uint8Array(width * height * 4);
  const sky = [146, 179, 207], horizon = [242, 225, 194], ground = [123, 119, 111];
  for (let y = 0; y < height; y++) {
    const t = y / (height - 1);
    const blend = t < 0.62 ? t / 0.62 : (t - 0.62) / 0.38;
    const from = t < 0.62 ? sky : horizon;
    const to = t < 0.62 ? horizon : ground;
    for (let x = 0; x < width; x++) {
      const horizonGlow = Math.max(0, 1 - Math.abs(t - 0.62) * 12) * (0.96 + 0.04 * Math.cos((x / width) * Math.PI * 2));
      const offset = (y * width + x) * 4;
      pixels[offset] = Math.round(from[0] * (1 - blend) + to[0] * blend + horizonGlow * 10);
      pixels[offset + 1] = Math.round(from[1] * (1 - blend) + to[1] * blend + horizonGlow * 8);
      pixels[offset + 2] = Math.round(from[2] * (1 - blend) + to[2] * blend + horizonGlow * 4);
      pixels[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function supportedMaterial(material: THREE.Material, ground: boolean) {
  if (material.type === "MeshStandardMaterial" || material.type === "MeshPhysicalMaterial") return cloneStillPbr(material);
  const color = (material as THREE.Material & { color?: THREE.Color }).color;
  return new THREE.MeshStandardMaterial({
    color: ground ? "#e6e2d8" : color?.clone() ?? "#d8d2c4",
    roughness: 0.82,
    metalness: 0,
    side: material.side,
    transparent: ground ? false : material.transparent,
    opacity: ground ? 1 : material.opacity,
  });
}

/** The path tracer shares the canonical visible model but receives its own disposable mesh buffers and materials. */
function cloneRenderScene(source: THREE.Scene, lighting: StillRenderLighting, hdri: THREE.DataTexture | undefined,
  bundled: THREE.DataTexture | null) {
  const scene = source.clone(true);
  const geometries = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  const ownedMaterials = new Set<THREE.Material>();
  const ownedGeometries = new Set<THREE.BufferGeometry>();
  const originalEnvironment = scene.environment;
  // A student's own HDRI lights the scene alone; otherwise the bundled one the 3D studio uses (sun kept, at the
  // viewer's strength), so the path-traced still matches the preview. The painted sky is the last fallback.
  const environment = hdri ?? bundled ?? createSky();
  scene.environment = environment;
  if (lighting !== "model" || !(scene.background instanceof THREE.Color)) scene.background = new THREE.Color("#f4f2eb");
  scene.environmentIntensity = lighting === "model" && !hdri && source.environment
    ? source.environmentIntensity
    : !hdri && bundled
      ? ENVIRONMENT_INTENSITY.realistic * (lighting === "overcast" ? 2.4 : lighting === "interior" ? 1.2 : lighting === "daylight" ? 1.28 : 1)
      : lighting === "overcast" ? 1.35 : lighting === "interior" ? 0.55 : 0.85;

  pruneStillScene(scene);
  let hasInteriorLight = false;
  scene.traverse((node) => {
    if (node instanceof THREE.DirectionalLight) {
      node.target.updateMatrixWorld(true);
      if (hdri) {
        node.visible = false;
        node.intensity = 0;
      } else if (lighting === "overcast") {
        node.intensity *= 0.28;
        node.color.set("#f7f5ed");
      } else if (lighting === "interior") node.intensity *= 0.12;
      else if (lighting === "daylight") {
        // The HDR environment already contributes diffuse skylight. Avoid a second hard fill shadow.
        node.intensity *= node.name === "sky-fill" ? 0.12 : 0.83;
        node.color.lerp(new THREE.Color("#fffaf2"), 0.55);
      }
    }
    if (node instanceof THREE.PointLight || node instanceof THREE.SpotLight) {
      if (node instanceof THREE.SpotLight) node.target.updateMatrixWorld(true);
      hasInteriorLight ||= node.visible && node.intensity > 0;
      if (lighting !== "model") node.intensity *= lighting === "interior" ? 1.8 : lighting === "daylight" ? 0.45 : 0.65;
    }
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    let geometry = geometries.get(mesh.geometry);
    if (!geometry) {
      geometry = mesh.geometry.clone();
      geometries.set(mesh.geometry, geometry);
      ownedGeometries.add(geometry);
    }
    mesh.geometry = geometry;
    const ground = mesh.userData.kind === "render-ground" || mesh.name === "render-ground";
    const sourceMaterials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const materials = sourceMaterials.map((sourceMaterial) => {
      const material = supportedMaterial(sourceMaterial, ground);
      ownedMaterials.add(material);
      material.clippingPlanes = null;
      material.clipShadows = false;
      return material;
    });
    mesh.material = Array.isArray(mesh.material) ? materials : materials[0];
  });

  if (lighting === "interior" && !hasInteriorLight) {
    const bounds = new THREE.Box3().setFromObject(scene);
    const centre = bounds.getCenter(new THREE.Vector3());
    const span = Math.max(bounds.getSize(new THREE.Vector3()).length(), 1);
    const interior = new THREE.PointLight("#ffd9a8", span * 6, span * 5, 2);
    interior.position.set(centre.x, centre.y + span * 0.12, centre.z);
    scene.add(interior);
  }

  return {
    scene,
    environment,
    originalEnvironment,
    geometries: ownedGeometries,
    materials: ownedMaterials,
  };
}

function sceneGeometries(scene: THREE.Scene) {
  const geometries = new Set<THREE.BufferGeometry>();
  scene.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible || !mesh.geometry.getAttribute("position")?.count) return;
    const geometry = mesh.geometry as BVHGeometry;
    if (!geometry.boundsTree) geometries.add(geometry);
  });
  return [...geometries];
}

async function buildBvhs(geometries: THREE.BufferGeometry[], Worker: typeof import("three-mesh-bvh/worker").GenerateMeshBVHWorker,
  signal: AbortSignal, onProgress: StillRenderInput["onProgress"]) {
  if (!geometries.length) return;
  const maxWorkers = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1, geometries.length));
  const workers: BVHWorker[] = Array.from({ length: maxWorkers }, () => new Worker());
  const triangles = geometries.map((geometry) => {
    const positions = geometry.getAttribute("position");
    return Math.max(1, (geometry.index?.count ?? positions.count) / 3);
  });
  const total = triangles.reduce((sum, count) => sum + count, 0);
  const queue = geometries.map((geometry, index) => ({ geometry, triangles: triangles[index] }));
  let built = 0;
  onProgress({ stage: "building", progress: 0 });
  const build = Promise.all(workers.map(async (worker) => {
    while (queue.length && !signal.aborted) {
      const job = queue.shift();
      if (!job) return;
      let last = 0;
      const bvh = await worker.generate(job.geometry, {
        onProgress: (progress: number) => {
          built += (progress - last) * job.triangles;
          last = progress;
          onProgress({ stage: "building", progress: Math.min(built / total, 1) });
        },
      } as Parameters<BVHWorker["generate"]>[1]);
      (job.geometry as BVHGeometry).boundsTree = bvh;
      built += (1 - last) * job.triangles;
      onProgress({ stage: "building", progress: Math.min(built / total, 1) });
    }
  }));
  try {
    await raceAbort(build, signal);
  } finally {
    workers.forEach((worker) => worker.dispose());
  }
}

function captureCanvas(canvas: HTMLCanvasElement, tracer: import("three-gpu-pathtracer/webgpu").WebGPUPathTracer,
  signal: AbortSignal, deviceLost: Promise<never>, onProgress: StillRenderInput["onProgress"], samples: StillRenderSamples) {
  return new Promise<Blob>((resolve, reject) => {
    let frame = 0;
    let settled = false;
    let stage: "compiling" | "rendering" = "compiling";
    const started = performance.now();
    let lastAdvance = started;
    let bestSamples = -1;
    const removeListeners = () => {
      tracer.removeEventListener("progress", progress);
      tracer.removeEventListener("complete", complete);
      signal.removeEventListener("abort", abort);
      if (frame) cancelAnimationFrame(frame);
    };
    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      removeListeners();
      reject(error);
    };
    const complete = () => {
      if (settled) return;
      settled = true;
      removeListeners();
      const exportPng = new Promise<Blob>((resolvePng, rejectPng) => canvas.toBlob((blob) => blob
        ? resolvePng(blob) : rejectPng(new Error("The rendered image could not be exported from this device.")), "image/png"));
      void prepareWithin(exportPng, signal, 25_000, "The finished image could not be encoded in time.").then(resolve, reject);
    };
    const progress = (event: { stage: "building" | "compiling" | "rendering" | "denoising"; progress: number | null; samples?: { avg: number } }) => {
      const samplesDone = event.samples ? Math.min(samples, Math.round(event.samples.avg)) : undefined;
      if (event.stage === "rendering") {
        stage = "rendering";
        const average = event.samples?.avg ?? -1;
        if (average > bestSamples) {
          bestSamples = average;
          lastAdvance = performance.now();
        }
      }
      onProgress({ stage: event.stage === "denoising" ? "rendering" : event.stage, progress: event.progress, samples: samplesDone });
    };
    const abort = () => fail(abortError());
    tracer.addEventListener("progress", progress);
    tracer.addEventListener("complete", complete);
    signal.addEventListener("abort", abort, { once: true });
    void deviceLost.catch(fail);
    const draw = () => {
      if (settled) return;
      try {
        const now = performance.now();
        if (stage === "compiling" && now - started >= 90_000) {
          fail(new Error("This graphics device did not prepare the path tracing shaders in time. Try a hardware-accelerated browser or export the preview PNG."));
          return;
        }
        if (stage === "rendering" && (now - lastAdvance >= 90_000 || now - started >= 15 * 60_000)) {
          fail(new Error("The path traced still could not finish on this device. Try Quick quality or export the preview PNG."));
          return;
        }
        tracer.renderSample();
        frame = requestAnimationFrame(draw);
      } catch (error) {
        fail(error);
      }
    };
    frame = requestAnimationFrame(draw);
    if (signal.aborted) abort();
  });
}

/** Runs the optional path tracer only after the user asks; no Vercel/server rendering is involved. */
export async function renderStillOnDevice(input: StillRenderInput) {
  const { signal, canvas, onProgress } = input;
  let renderer: import("three/webgpu").WebGPURenderer | undefined;
  let device: StillGpuDevice | undefined;
  let gpuFailed: ((event: Event) => void) | undefined;
  let tracer: import("three-gpu-pathtracer/webgpu").WebGPUPathTracer | undefined;
  let sceneCopy: ReturnType<typeof cloneRenderScene> | undefined;
  onProgress({ stage: "preparing", progress: null });
  try {
    const gpu = (navigator as Navigator & { gpu?: StillGpu }).gpu;
    if (!gpu) throw new Error("This device does not expose WebGPU. The interactive 3D preview remains available.");
    const adapter = await prepareWithin(gpu.requestAdapter({ powerPreference: "high-performance" }), signal, 15_000, "WebGPU did not respond in time.");
    if (!adapter) throw new Error("WebGPU could not start on this device. The interactive 3D preview remains available.");
    checkAborted(signal);
    const trackTimestamp = adapter.features.has("timestamp-query");
    const requiredFeatures: string[] = [];
    if (trackTimestamp) requiredFeatures.push("timestamp-query");
    if (adapter.features.has("float32-filterable")) requiredFeatures.push("float32-filterable");

    const [webgpu, pathtracer, bvhWorkers] = await Promise.all([
      import("three/webgpu"),
      import("three-gpu-pathtracer/webgpu"),
      import("three-mesh-bvh/worker"),
    ]);
    checkAborted(signal);
    const size = stillRenderDimensions({
      width: input.width,
      height: input.height,
      samples: input.samples,
      size: input.size,
      coarsePointer: input.coarsePointer,
      memoryGb: input.memoryGb,
      maxTextureDimension: adapter.limits?.maxTextureDimension2D,
    });
    canvas.width = size.width;
    canvas.height = size.height;
    canvas.style.cssText = "display:block;width:100%;height:100%;object-fit:contain;background:#f4f2eb";
    const requestDevice = adapter.requestDevice({
      requiredFeatures,
      requiredLimits: { maxStorageBuffersPerShaderStage: Math.min(24, adapter.limits.maxStorageBuffersPerShaderStage) },
    });
    try {
      device = await prepareWithin(requestDevice, signal, 20_000, "The WebGPU adapter did not open a device in time.");
    } catch (error) {
      void requestDevice.then((lateDevice) => lateDevice.destroy(), () => {});
      throw error;
    }
    renderer = new webgpu.WebGPURenderer({ canvas, device, antialias: false, trackTimestamp });
    renderer.setPixelRatio(1);
    renderer.toneMapping = webgpu.ACESFilmicToneMapping;
    renderer.toneMappingExposure = input.lighting === "model" ? input.modelExposure ?? 1 : 1;
    renderer.outputColorSpace = webgpu.SRGBColorSpace;
    let reportLost: (error: Error) => void = () => {};
    const deviceLost = new Promise<never>((_, reject) => { reportLost = reject; });
    void deviceLost.catch(() => {}); // Capture may not have started when initialization loses the device.
    renderer.onDeviceLost = () => reportLost(new Error("The graphics device stopped during rendering. Reopen the render or export the preview PNG."));
    gpuFailed = (event) => {
      const error = (event as Event & { error?: { message: string } }).error;
      console.warn("WebGPU rejected the path tracing pipeline:", error?.message.slice(0, 1000));
      reportLost(new Error("WebGPU rejected the path tracing pipeline on this device. You can export the preview PNG."));
    };
    device.addEventListener("uncapturederror", gpuFailed);
    await prepareWithin(Promise.race([renderer.init(), deviceLost]), signal, 25_000, "The graphics device did not initialize in time.");
    if (!(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) {
      throw new Error("Path tracing requires a working WebGPU device. The preview PNG can still be exported.");
    }
    checkAborted(signal);

    let hdri: THREE.DataTexture | undefined;
    if (input.hdri) {
      if (input.hdri.size > MAX_HDR_BYTES) throw new Error("Choose a Radiance HDR environment under 24 MB.");
      const constrained = input.coarsePointer || (input.memoryGb !== undefined && input.memoryGb <= 4);
      const maxEdge = Math.min(adapter.limits?.maxTextureDimension2D ?? Infinity, constrained ? 2048 : 4096);
      const bytes = await raceAbort(input.hdri.arrayBuffer(), signal);
      hdri = decodeHdrEnvironment(bytes, maxEdge);
    }
    const bundled = hdri ? null : await raceAbort(loadBundledEnvironment(input.lighting === "interior" ? "studio" : "outdoor", signal), signal);
    try {
      sceneCopy = cloneRenderScene(input.sourceScene, input.lighting, hdri, bundled);
    } catch (error) {
      hdri?.dispose();
      bundled?.dispose();
      throw error;
    }
    const camera = input.sourceCamera.clone();
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.aspect = size.width / size.height;
      camera.updateProjectionMatrix();
    } else if (camera instanceof THREE.OrthographicCamera) camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const geometries = sceneGeometries(sceneCopy.scene);
    await buildBvhs(geometries, bvhWorkers.GenerateMeshBVHWorker, signal, onProgress);
    checkAborted(signal);

    onProgress({ stage: "compiling", progress: null });
    tracer = new pathtracer.WebGPUPathTracer(renderer);
    tracer.adaptiveFrameBudget = trackTimestamp;
    tracer.frameBudget = stillRenderFrameBudget({ coarsePointer: input.coarsePointer, memoryGb: input.memoryGb });
    tracer.maxSamples = input.samples;
    tracer.renderScale = 1;
    tracer.dynamicLowRes = false;
    tracer.renderDelay = 0;
    tracer.setScene(sceneCopy.scene, camera);
    const blob = await captureCanvas(canvas, tracer, signal, deviceLost, onProgress, input.samples);
    let cleaned: Blob | null = null;
    if (input.denoise) {
      onProgress({ stage: "denoising", progress: null });
      const filterTimeout = AbortSignal.timeout(30_000);
      try {
        cleaned = await filterStill(blob, AbortSignal.any([signal, filterTimeout]));
      } catch (error) {
        if (!filterTimeout.aborted || signal.aborted) throw error;
      }
    }
    return { blob: cleaned ?? blob, ...size, samples: input.samples, denoised: Boolean(cleaned) };
  } finally {
    if (gpuFailed) device?.removeEventListener("uncapturederror", gpuFailed);
    tracer?.dispose();
    renderer?.dispose();
    device?.destroy();
    sceneCopy?.geometries.forEach((geometry) => geometry.dispose());
    sceneCopy?.materials.forEach((material) => material.dispose());
    sceneCopy?.environment.dispose();
    canvas.remove();
  }
}
