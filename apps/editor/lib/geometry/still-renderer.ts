import * as THREE from 'three'
import type { MeshBVH } from 'three-mesh-bvh'
import {
  decodeHdrEnvironment,
  ENVIRONMENT_INTENSITY,
  loadBundledEnvironment,
  MAX_HDR_BYTES,
} from '@/lib/geometry/hdr-environment'
import { reduceStillGrainAsync } from '@/lib/geometry/still-grain'
import {
  STILL_LENS_OPTIONS,
  type StillCameraLens,
  type StillPresentationStyle,
  type StillRenderLighting,
  type StillRenderProgress,
  type StillRenderSamples,
  type StillRenderSize,
  stillRenderDimensions,
  stillRenderFrameBudget,
} from '@/lib/geometry/still-render'
import { cloneStillPbr, pruneStillScene } from '@/lib/geometry/still-scene'

type StillRenderInput = {
  sourceScene: THREE.Scene
  sourceCamera: THREE.Camera
  canvas: HTMLCanvasElement
  width: number
  height: number
  samples: StillRenderSamples
  size?: StillRenderSize
  lighting: StillRenderLighting
  presentationStyle?: StillPresentationStyle
  lens?: StillCameraLens
  modelExposure?: number
  hdri?: File
  denoise?: boolean
  coarsePointer: boolean
  memoryGb?: number
  signal: AbortSignal
  onProgress(progress: StillRenderProgress): void
}

export type StillRenderResult = {
  blob: Blob
  width: number
  height: number
  samples: number
  denoised: boolean
  mode: 'path-traced' | 'pbr' | 'pbr-webgl'
}

type BVHGeometry = THREE.BufferGeometry & { boundsTree?: MeshBVH }
type StillGpuAdapter = {
  features: { has(name: string): boolean }
  limits: { maxTextureDimension2D: number; maxStorageBuffersPerShaderStage: number }
  requestDevice(options?: {
    requiredFeatures?: GPUFeatureName[]
    requiredLimits?: Record<string, number>
  }): Promise<StillGpuDevice>
}
type StillGpuDevice = EventTarget & { destroy(): void }
type StillGpu = {
  requestAdapter(options?: {
    powerPreference?: 'high-performance'
    forceFallbackAdapter?: boolean
  }): Promise<StillGpuAdapter | null>
}

function configureShadowPresentation(scene: THREE.Scene) {
  const focusBounds = new THREE.Box3()
  scene.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh &&
      obj.userData.kind !== 'render-ground' &&
      obj.name !== 'render-ground' &&
      !obj.name.toLowerCase().includes('terrain')
    ) {
      focusBounds.expandByObject(obj)
    }
  })
  const sceneBounds = focusBounds.isEmpty() ? new THREE.Box3().setFromObject(scene) : focusBounds
  const center = sceneBounds.isEmpty()
    ? new THREE.Vector3()
    : sceneBounds.getCenter(new THREE.Vector3())
  const extent = Math.max(sceneBounds.getSize(new THREE.Vector3()).length() * 0.85, 10)
  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const isGround =
        obj.userData.kind === 'render-ground' ||
        obj.name === 'render-ground' ||
        obj.name.toLowerCase().includes('terrain')
      obj.castShadow = !isGround
      obj.receiveShadow = true
    } else if (
      obj instanceof THREE.DirectionalLight &&
      obj.name !== 'sky-fill' &&
      obj.intensity > 0.4
    ) {
      if (!obj.target.parent) scene.add(obj.target)
      obj.target.position.copy(center)
      obj.target.updateMatrixWorld(true)
      obj.castShadow = true
      obj.shadow.mapSize.set(2048, 2048)
      obj.shadow.camera.near = 0.5
      obj.shadow.camera.far = Math.max(extent * 8, 80)
      obj.shadow.camera.left = -extent
      obj.shadow.camera.right = extent
      obj.shadow.camera.top = extent
      obj.shadow.camera.bottom = -extent
      obj.shadow.bias = -0.0004
      obj.shadow.normalBias = 0.025
      obj.shadow.camera.updateProjectionMatrix()
    }
  })
}

function canvasToPngBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolvePng, rejectPng) =>
    canvas.toBlob(
      (out) =>
        out
          ? resolvePng(out)
          : rejectPng(new Error('The rendered image could not be exported from this device.')),
      'image/png',
    ),
  )
}

async function renderWebGlPbrFallback(
  scene: THREE.Scene,
  camera: THREE.Camera,
  size: { width: number; height: number },
  exposure: number,
  onProgress: StillRenderInput['onProgress'],
  signal: AbortSignal,
) {
  checkAborted(signal)
  onProgress({ stage: 'rendering', progress: 0.5, samples: 1 })
  const glCanvas = document.createElement('canvas')
  glCanvas.width = size.width
  glCanvas.height = size.height
  const glRenderer = new THREE.WebGLRenderer({
    canvas: glCanvas,
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  })
  let pmrem: THREE.PMREMGenerator | undefined
  let envTarget: THREE.WebGLRenderTarget | undefined
  const previousEnv = scene.environment
  try {
    glRenderer.setPixelRatio(1)
    glRenderer.setSize(size.width, size.height, false)
    glRenderer.toneMapping = THREE.ACESFilmicToneMapping
    glRenderer.toneMappingExposure = exposure
    glRenderer.outputColorSpace = THREE.SRGBColorSpace
    glRenderer.shadowMap.enabled = true
    glRenderer.shadowMap.type = THREE.PCFSoftShadowMap
    if (previousEnv) {
      pmrem = new THREE.PMREMGenerator(glRenderer)
      pmrem.compileEquirectangularShader()
      envTarget = pmrem.fromEquirectangular(previousEnv)
      scene.environment = envTarget.texture
    }
    configureShadowPresentation(scene)
    glRenderer.render(scene, camera)
    checkAborted(signal)
    return await raceAbort(canvasToPngBlob(glCanvas), signal)
  } finally {
    scene.environment = previousEnv
    envTarget?.dispose()
    pmrem?.dispose()
    glRenderer.dispose()
    glCanvas.remove()
  }
}

function abortError() {
  return new DOMException('Still render cancelled.', 'AbortError')
}

function checkAborted(signal: AbortSignal) {
  if (signal.aborted) throw abortError()
}

async function filterStill(blob: Blob, signal: AbortSignal) {
  checkAborted(signal)
  const bitmap = await raceAbort(createImageBitmap(blob), signal)
  try {
    checkAborted(signal)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return null
    context.drawImage(bitmap, 0, 0)
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
    // Yield once before running bilateral filtering so the UI status updates cleanly.
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    checkAborted(signal)
    pixels.data.set(await reduceStillGrainAsync(pixels.data, canvas.width, canvas.height, signal))
    context.putImageData(pixels, 0, 0)
    return await raceAbort(
      new Promise<Blob | null>((resolve) => canvas.toBlob((out) => resolve(out), 'image/png')),
      signal,
    )
  } catch (error) {
    if (signal.aborted) throw error
    return null
  } finally {
    bitmap.close()
  }
}

function raceAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError())
      return
    }
    const onAbort = () => {
      signal.removeEventListener('abort', onAbort)
      reject(abortError())
    }
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort)
        reject(error)
      },
    )
  })
}

async function prepareWithin<T>(
  promise: Promise<T>,
  signal: AbortSignal,
  ms: number,
  message: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await raceAbort(
      Promise.race([
        promise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(message)), ms)
        }),
      ]),
      signal,
    )
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

function createSky() {
  const width = 128,
    height = 64
  const pixels = new Uint8Array(width * height * 4)
  const sky = [146, 179, 207],
    horizon = [242, 225, 194],
    ground = [123, 119, 111]
  for (let y = 0; y < height; y++) {
    const t = y / (height - 1)
    const blend = t < 0.62 ? t / 0.62 : (t - 0.62) / 0.38
    const from = t < 0.62 ? sky : horizon
    const to = t < 0.62 ? horizon : ground
    for (let x = 0; x < width; x++) {
      const horizonGlow =
        Math.max(0, 1 - Math.abs(t - 0.62) * 12) *
        (0.96 + 0.04 * Math.cos((x / width) * Math.PI * 2))
      const offset = (y * width + x) * 4
      pixels[offset] = Math.round(from[0]! * (1 - blend) + to[0]! * blend + horizonGlow * 10)
      pixels[offset + 1] = Math.round(from[1]! * (1 - blend) + to[1]! * blend + horizonGlow * 8)
      pixels[offset + 2] = Math.round(from[2]! * (1 - blend) + to[2]! * blend + horizonGlow * 4)
      pixels[offset + 3] = 255
    }
  }
  const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat)
  texture.mapping = THREE.EquirectangularReflectionMapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

function supportedMaterial(
  material: THREE.Material,
  ground: boolean,
  style: StillPresentationStyle = 'realistic',
  nodeKind?: string,
) {
  const mat = material as THREE.Material & {
    isMeshStandardMaterial?: boolean
    isMeshPhysicalMaterial?: boolean
    isMeshLambertMaterial?: boolean
    color?: THREE.Color
  }
  const isGlass =
    material.userData?.surface === 'glass' ||
    material.userData?.surfaceRole === 'glazing' ||
    (material.transparent && material.opacity > 0.05 && material.opacity < 0.78)
  if (!ground && style !== 'realistic') {
    if (isGlass) {
      return new THREE.MeshPhysicalMaterial({
        color: style === 'miniature' ? '#7ea1a8' : '#c4d1d9',
        roughness: 0.14,
        metalness: 0,
        transmission: 0.55,
        thickness: 0.02,
        side: material.side,
      })
    }
    const isSlabOrRoof =
      nodeKind === 'slab' ||
      nodeKind === 'roof' ||
      nodeKind === 'roof-segment' ||
      nodeKind === 'ceiling'
    const isTrim =
      nodeKind === 'frame' || nodeKind === 'stair' || nodeKind === 'fence' || nodeKind === 'door'
    const swatch =
      style === 'miniature'
        ? isSlabOrRoof
          ? '#9a8d7d'
          : isTrim
            ? '#6e5544'
            : '#d4b99d'
        : isSlabOrRoof
          ? '#cfcdc6'
          : isTrim
            ? '#b4b6b5'
            : '#dfdcd5'
    return new THREE.MeshStandardMaterial({
      color: swatch,
      roughness: 0.9,
      metalness: 0,
      side: material.side,
    })
  }
  const isPbrOrGlass =
    material.type === 'MeshStandardMaterial' ||
    material.type === 'MeshPhysicalMaterial' ||
    material.type === 'MeshStandardNodeMaterial' ||
    material.type === 'MeshPhysicalNodeMaterial' ||
    mat.isMeshStandardMaterial ||
    mat.isMeshPhysicalMaterial ||
    isGlass
  if (isPbrOrGlass && !ground) return cloneStillPbr(material)
  return new THREE.MeshStandardMaterial({
    color: ground ? '#dedad0' : (mat.color?.clone() ?? '#d8d2c4'),
    roughness: ground ? 0.94 : 0.82,
    metalness: 0,
    side: material.side,
    transparent: ground ? false : material.transparent,
    opacity: ground ? 1 : material.opacity,
  })
}

const STILL_LIGHTING_CONFIG: Record<
  Exclude<StillRenderLighting, 'model'>,
  {
    env: 'outdoor' | 'morning' | 'sunset' | 'studio' | 'loft'
    envIntensity: number
    sunColor: string
    sunIntensity: number
    sunDir: [number, number, number]
    bg: string
    exposure: number
    groundColor: string
  }
> = {
  daylight: {
    env: 'outdoor',
    envIntensity: 0.62,
    sunColor: '#fff4e2',
    sunIntensity: 2.8,
    sunDir: [-12, 18, 14],
    bg: '#eef2f6',
    exposure: 1.0,
    groundColor: '#dbd6ca',
  },
  morning: {
    env: 'morning',
    envIntensity: 0.68,
    sunColor: '#ffe4c4',
    sunIntensity: 2.4,
    sunDir: [18, 10, 12],
    bg: '#edf1f4',
    exposure: 1.04,
    groundColor: '#d8d4c8',
  },
  'golden-hour': {
    env: 'sunset',
    envIntensity: 0.75,
    sunColor: '#ffbc76',
    sunIntensity: 3.1,
    sunDir: [-20, 7, 10],
    bg: '#f2e3d4',
    exposure: 1.08,
    groundColor: '#cfc6b6',
  },
  overcast: {
    env: 'outdoor',
    envIntensity: 1.15,
    sunColor: '#f3f6fa',
    sunIntensity: 0.75,
    sunDir: [-8, 22, 10],
    bg: '#e9edf2',
    exposure: 1.02,
    groundColor: '#d5d3cc',
  },
  evening: {
    env: 'sunset',
    envIntensity: 0.42,
    sunColor: '#9fb5d9',
    sunIntensity: 0.65,
    sunDir: [-16, 6, 12],
    bg: '#cad3df',
    exposure: 1.12,
    groundColor: '#9f9b93',
  },
  night: {
    env: 'studio',
    envIntensity: 0.22,
    sunColor: '#9bb3e6',
    sunIntensity: 0.45,
    sunDir: [-10, 18, 12],
    bg: '#1f2633',
    exposure: 1.15,
    groundColor: '#585a60',
  },
  interior: {
    env: 'loft',
    envIntensity: 0.58,
    sunColor: '#fff2dd',
    sunIntensity: 0.55,
    sunDir: [-12, 16, 12],
    bg: '#eceae4',
    exposure: 1.08,
    groundColor: '#d6d1c6',
  },
  studio: {
    env: 'studio',
    envIntensity: 0.85,
    sunColor: '#fffaf0',
    sunIntensity: 1.85,
    sunDir: [-10, 14, 12],
    bg: '#f4f2eb',
    exposure: 1.02,
    groundColor: '#e4e0d6',
  },
}

/** The path tracer shares the canonical visible model but receives its own disposable mesh buffers and materials. */
function cloneRenderScene(
  source: THREE.Scene,
  lighting: StillRenderLighting,
  hdri: THREE.DataTexture | undefined,
  bundled: THREE.DataTexture | null,
  presentationStyle: StillPresentationStyle = 'realistic',
) {
  const scene = source.clone(true)
  const geometries = new Map<THREE.BufferGeometry, THREE.BufferGeometry>()
  const ownedMaterials = new Set<THREE.Material>()
  const ownedGeometries = new Set<THREE.BufferGeometry>()
  const originalEnvironment = scene.environment
  const environment = hdri ?? bundled ?? createSky()
  scene.environment = environment
  const preset = lighting === 'model' ? null : STILL_LIGHTING_CONFIG[lighting]
  if (lighting !== 'model' || !(scene.background instanceof THREE.Color)) {
    scene.background = new THREE.Color(preset?.bg ?? '#f4f2eb')
  }
  scene.environmentIntensity =
    lighting === 'model' && !hdri && source.environment
      ? source.environmentIntensity
      : hdri
        ? 0.95
        : bundled
          ? (preset?.envIntensity ?? ENVIRONMENT_INTENSITY.realistic)
          : (preset?.envIntensity ?? 0.85) * 1.1

  pruneStillScene(scene)
  let hasInteriorLight = false
  let hasDirectional = false
  let hasGround = false
  scene.traverse((node) => {
    if (node instanceof THREE.DirectionalLight) {
      hasDirectional = true
      node.target.updateMatrixWorld(true)
      if (hdri) {
        node.visible = false
        node.intensity = 0
      } else if (preset) {
        if (node.name === 'sky-fill') {
          node.intensity *= 0.15
        } else {
          node.color.set(preset.sunColor)
          node.intensity = preset.sunIntensity
          node.position.set(...preset.sunDir)
        }
      }
    }
    if (node instanceof THREE.PointLight || node instanceof THREE.SpotLight) {
      if (node instanceof THREE.SpotLight) node.target.updateMatrixWorld(true)
      hasInteriorLight ||= node.visible && node.intensity > 0
      if (lighting !== 'model') {
        node.intensity *=
          lighting === 'interior' || lighting === 'night' || lighting === 'evening'
            ? 2.2
            : lighting === 'daylight'
              ? 0.55
              : 0.75
      }
    }
    const mesh = node as THREE.Mesh
    if (!mesh.isMesh) return
    let geometry = geometries.get(mesh.geometry)
    if (!geometry) {
      geometry = mesh.geometry.clone()
      geometries.set(mesh.geometry, geometry)
      ownedGeometries.add(geometry)
    }
    mesh.geometry = geometry
    const ground =
      mesh.userData.kind === 'render-ground' ||
      mesh.name === 'render-ground' ||
      mesh.name.toLowerCase().includes('terrain')
    hasGround ||= ground
    const sourceMaterials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const nodeKind = typeof mesh.userData?.kind === 'string' ? mesh.userData.kind : undefined
    const materials = sourceMaterials.map((sourceMaterial) => {
      const material = supportedMaterial(sourceMaterial, ground, presentationStyle, nodeKind)
      ownedMaterials.add(material)
      material.clippingPlanes = null
      material.clipShadows = false
      return material
    })
    mesh.material = Array.isArray(mesh.material) ? materials : materials[0]!
  })

  const bounds = new THREE.Box3().setFromObject(scene)
  const centre = bounds.isEmpty() ? new THREE.Vector3() : bounds.getCenter(new THREE.Vector3())
  const size = bounds.isEmpty() ? new THREE.Vector3(10, 4, 10) : bounds.getSize(new THREE.Vector3())
  const span = Math.max(size.x, size.y, size.z, 6)

  if (!hdri && preset && !hasDirectional) {
    const sun = new THREE.DirectionalLight(preset.sunColor, preset.sunIntensity)
    sun.position.set(
      centre.x + preset.sunDir[0] * (span / 12),
      bounds.min.y + preset.sunDir[1] * (span / 12),
      centre.z + preset.sunDir[2] * (span / 12),
    )
    sun.target.position.copy(centre)
    sun.target.updateMatrixWorld(true)
    scene.add(sun)
    scene.add(sun.target)
  } else if (preset) {
    scene.traverse((node) => {
      if (node instanceof THREE.DirectionalLight && node.name !== 'sky-fill') {
        node.position.set(
          centre.x + preset.sunDir[0] * (span / 12),
          bounds.min.y + preset.sunDir[1] * (span / 12),
          centre.z + preset.sunDir[2] * (span / 12),
        )
        node.target.position.copy(centre)
        node.target.updateMatrixWorld(true)
      }
    })
  }

  if (!hasGround && !bounds.isEmpty()) {
    const apronGeom = new THREE.PlaneGeometry(span * 8, span * 8)
    const apronMat = new THREE.MeshStandardMaterial({
      color: preset?.groundColor ?? '#dedad0',
      roughness: 0.94,
      metalness: 0,
    })
    const apron = new THREE.Mesh(apronGeom, apronMat)
    apron.name = 'render-ground'
    apron.userData.kind = 'render-ground'
    apron.rotation.x = -Math.PI / 2
    apron.position.set(centre.x, bounds.min.y - 0.015, centre.z)
    apron.receiveShadow = true
    scene.add(apron)
    ownedGeometries.add(apronGeom)
    ownedMaterials.add(apronMat)
  }

  if (
    (lighting === 'interior' || lighting === 'night' || lighting === 'evening') &&
    !hasInteriorLight
  ) {
    const interior = new THREE.PointLight('#ffd6a1', span * 5.5, span * 4.5, 2)
    interior.position.set(centre.x, centre.y + span * 0.08, centre.z)
    scene.add(interior)
  }

  return {
    scene,
    environment,
    originalEnvironment,
    geometries: ownedGeometries,
    materials: ownedMaterials,
  }
}

function sceneGeometries(scene: THREE.Scene) {
  const geometries = new Set<THREE.BufferGeometry>()
  scene.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (!mesh.isMesh || !mesh.visible || !mesh.geometry.getAttribute('position')?.count) return
    const geometry = mesh.geometry as BVHGeometry
    if (!geometry.boundsTree) geometries.add(geometry)
  })
  return [...geometries]
}

async function buildBvhs(
  geometries: THREE.BufferGeometry[],
  MeshBVHCtor: typeof import('three-mesh-bvh').MeshBVH,
  signal: AbortSignal,
  onProgress: StillRenderInput['onProgress'],
) {
  if (!geometries.length) return
  const triangles = geometries.map((geometry) => {
    const positions = geometry.getAttribute('position')
    return Math.max(1, (geometry.index?.count ?? positions.count) / 3)
  })
  const total = triangles.reduce((sum, count) => sum + count, 0)
  let built = 0
  onProgress({ stage: 'building', progress: 0 })
  for (let i = 0; i < geometries.length; i++) {
    checkAborted(signal)
    const geometry = geometries[i]!
    ;(geometry as BVHGeometry).boundsTree = new MeshBVHCtor(geometry)
    built += triangles[i]!
    onProgress({ stage: 'building', progress: Math.min(built / total, 1) })
    if (i + 1 < geometries.length) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
    }
  }
}

function captureCanvas(
  canvas: HTMLCanvasElement,
  tracer: import('three-gpu-pathtracer/webgpu').WebGPUPathTracer,
  signal: AbortSignal,
  deviceLost: Promise<never>,
  onProgress: StillRenderInput['onProgress'],
  samples: StillRenderSamples,
) {
  return new Promise<Blob>((resolve, reject) => {
    let frame = 0
    let settled = false
    let stage: 'compiling' | 'rendering' = 'compiling'
    const started = performance.now()
    let lastAdvance = started
    let bestSamples = -1
    const removeListeners = () => {
      tracer.removeEventListener('progress', progress)
      tracer.removeEventListener('complete', complete)
      signal.removeEventListener('abort', abort)
      if (frame) cancelAnimationFrame(frame)
    }
    const fail = (error: unknown) => {
      if (settled) return
      settled = true
      removeListeners()
      reject(error)
    }
    const complete = () => {
      if (settled) return
      settled = true
      removeListeners()
      const exportPng = new Promise<Blob>((resolvePng, rejectPng) =>
        canvas.toBlob(
          (blob) =>
            blob
              ? resolvePng(blob)
              : rejectPng(new Error('The rendered image could not be exported from this device.')),
          'image/png',
        ),
      )
      void prepareWithin(
        exportPng,
        signal,
        25_000,
        'The finished image could not be encoded in time.',
      ).then(resolve, reject)
    }
    const progress = (event: {
      stage: 'building' | 'compiling' | 'rendering' | 'denoising'
      progress: number | null
      samples?: { avg: number }
    }) => {
      const samplesDone = event.samples
        ? Math.min(samples, Math.round(event.samples.avg))
        : undefined
      if (event.stage === 'rendering') {
        stage = 'rendering'
        const average = event.samples?.avg ?? -1
        if (average > bestSamples) {
          bestSamples = average
          lastAdvance = performance.now()
        }
      }
      onProgress({
        stage: event.stage === 'denoising' ? 'rendering' : event.stage,
        progress: event.progress,
        samples: samplesDone,
      })
    }
    const abort = () => fail(abortError())
    tracer.addEventListener('progress', progress)
    tracer.addEventListener('complete', complete)
    signal.addEventListener('abort', abort, { once: true })
    void deviceLost.catch(fail)
    const draw = () => {
      if (settled) return
      try {
        const now = performance.now()
        if (stage === 'compiling' && now - started >= 90_000) {
          fail(
            new Error(
              'This graphics device did not prepare the path tracing shaders in time. Try a hardware-accelerated browser or export the preview PNG.',
            ),
          )
          return
        }
        if (
          stage === 'rendering' &&
          (now - lastAdvance >= 90_000 || now - started >= 15 * 60_000)
        ) {
          fail(
            new Error(
              'The path traced still could not finish on this device. Try Quick quality or export the preview PNG.',
            ),
          )
          return
        }
        tracer.renderSample()
        frame = requestAnimationFrame(draw)
      } catch (error) {
        fail(error)
      }
    }
    frame = requestAnimationFrame(draw)
    if (signal.aborted) abort()
  })
}

/** Runs the optional path tracer only after the user asks; no Vercel/server rendering is involved. */
export async function renderStillOnDevice(input: StillRenderInput) {
  const { signal, canvas, onProgress } = input
  let renderer: import('three/webgpu').WebGPURenderer | undefined
  let device: StillGpuDevice | undefined
  let gpuFailed: ((event: Event) => void) | undefined
  let tracer: import('three-gpu-pathtracer/webgpu').WebGPUPathTracer | undefined
  let sceneCopy: ReturnType<typeof cloneRenderScene> | undefined
  onProgress({ stage: 'preparing', progress: null })
  try {
    const gpu = (navigator as Navigator & { gpu?: StillGpu }).gpu
    let adapter: StillGpuAdapter | null = null
    if (gpu) {
      adapter = await prepareWithin(
        gpu.requestAdapter({ powerPreference: 'high-performance' }),
        signal,
        15_000,
        'WebGPU did not respond in time.',
      ).catch(() => null)
      if (!adapter && !signal.aborted) {
        adapter = await prepareWithin(
          gpu.requestAdapter({ forceFallbackAdapter: true }),
          signal,
          10_000,
          'WebGPU did not respond in time.',
        ).catch(() => null)
      }
    }
    checkAborted(signal)

    const size = stillRenderDimensions({
      width: input.width,
      height: input.height,
      samples: input.samples,
      size: input.size,
      coarsePointer: input.coarsePointer,
      memoryGb: input.memoryGb,
      maxTextureDimension: adapter?.limits?.maxTextureDimension2D ?? 4096,
    })
    const exposure =
      input.lighting === 'model'
        ? (input.modelExposure ?? 1)
        : STILL_LIGHTING_CONFIG[input.lighting].exposure

    let hdri: THREE.DataTexture | undefined
    if (input.hdri) {
      if (input.hdri.size > MAX_HDR_BYTES)
        throw new Error('Choose a Radiance HDR environment under 24 MB.')
      const constrained =
        input.coarsePointer || (input.memoryGb !== undefined && input.memoryGb <= 4)
      const maxEdge = Math.min(
        adapter?.limits?.maxTextureDimension2D ?? 4096,
        constrained ? 2048 : 4096,
      )
      const bytes = await raceAbort(input.hdri.arrayBuffer(), signal)
      hdri = decodeHdrEnvironment(bytes, maxEdge)
    }
    const envName =
      input.lighting === 'model' ? 'outdoor' : STILL_LIGHTING_CONFIG[input.lighting].env
    const bundled = hdri ? null : await raceAbort(loadBundledEnvironment(envName, signal), signal)
    try {
      sceneCopy = cloneRenderScene(
        input.sourceScene,
        input.lighting,
        hdri,
        bundled,
        input.presentationStyle ?? 'realistic',
      )
    } catch (error) {
      hdri?.dispose()
      bundled?.dispose()
      throw error
    }
    const camera = input.sourceCamera.clone()
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.aspect = size.width / size.height
      const focalFov = STILL_LENS_OPTIONS.find((item) => item.id === input.lens)?.fov
      if (focalFov) camera.fov = focalFov
      camera.updateProjectionMatrix()
    } else if (camera instanceof THREE.OrthographicCamera) camera.updateProjectionMatrix()
    camera.updateMatrixWorld(true)

    let blob: Blob
    let renderMode: 'path-traced' | 'pbr' | 'pbr-webgl' = 'path-traced'

    if (!adapter) {
      renderMode = 'pbr-webgl'
      blob = await renderWebGlPbrFallback(
        sceneCopy.scene,
        camera,
        size,
        exposure,
        onProgress,
        signal,
      )
    } else {
      // Disable timestamp-query polling so async GPUBuffer.mapAsync cannot reject after cancel/dispose.
      const trackTimestamp = false
      const requiredFeatures: GPUFeatureName[] = []
      if (adapter.features.has('float32-filterable')) requiredFeatures.push('float32-filterable')

      const [webgpu, pathtracer, bvh] = await Promise.all([
        import('three/webgpu'),
        import('three-gpu-pathtracer/webgpu'),
        import('three-mesh-bvh'),
      ])
      checkAborted(signal)
      canvas.width = size.width
      canvas.height = size.height
      canvas.style.cssText =
        'display:block;width:100%;height:100%;object-fit:contain;background:#f4f2eb'
      const requestDevice = adapter.requestDevice({
        requiredFeatures,
        requiredLimits: {
          maxStorageBuffersPerShaderStage: Math.min(
            24,
            adapter.limits.maxStorageBuffersPerShaderStage,
          ),
        },
      })
      try {
        device = await prepareWithin(
          requestDevice,
          signal,
          20_000,
          'The WebGPU adapter did not open a device in time.',
        )
      } catch (error) {
        void requestDevice.then(
          (lateDevice) => lateDevice.destroy(),
          () => {},
        )
        if (signal.aborted) throw error
        device = undefined
      }

      if (!device) {
        renderMode = 'pbr-webgl'
        blob = await renderWebGlPbrFallback(
          sceneCopy.scene,
          camera,
          size,
          exposure,
          onProgress,
          signal,
        )
      } else {
        renderer = new webgpu.WebGPURenderer({ canvas, device, antialias: true, trackTimestamp })
        renderer.setPixelRatio(1)
        renderer.toneMapping = webgpu.ACESFilmicToneMapping
        renderer.toneMappingExposure = exposure
        renderer.outputColorSpace = webgpu.SRGBColorSpace
        let reportLost: (error: Error) => void = () => {}
        const deviceLost = new Promise<never>((_, reject) => {
          reportLost = reject
        })
        void deviceLost.catch(() => {}) // Capture may not have started when initialization loses the device.
        renderer.onDeviceLost = () =>
          reportLost(
            new Error(
              'The graphics device stopped during rendering. Reopen the render or export the preview PNG.',
            ),
          )
        gpuFailed = (event) => {
          const error = (event as Event & { error?: { message: string } }).error
          console.warn('WebGPU rejected the path tracing pipeline:', error?.message.slice(0, 1000))
          reportLost(
            new Error(
              'WebGPU rejected the path tracing pipeline on this device. You can export the preview PNG.',
            ),
          )
        }
        device.addEventListener('uncapturederror', gpuFailed)
        await prepareWithin(
          Promise.race([renderer.init(), deviceLost]),
          signal,
          25_000,
          'The graphics device did not initialize in time.',
        )
        if (!(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) {
          renderMode = 'pbr-webgl'
          blob = await renderWebGlPbrFallback(
            sceneCopy.scene,
            camera,
            size,
            exposure,
            onProgress,
            signal,
          )
        } else {
          checkAborted(signal)
          const geometries = sceneGeometries(sceneCopy.scene)
          await buildBvhs(geometries, bvh.MeshBVH, signal, onProgress)
          checkAborted(signal)

          try {
            onProgress({ stage: 'compiling', progress: null })
            tracer = new pathtracer.WebGPUPathTracer(renderer)
            tracer.adaptiveFrameBudget = false
            tracer.frameBudget = stillRenderFrameBudget({
              coarsePointer: input.coarsePointer,
              memoryGb: input.memoryGb,
            })
            tracer.maxSamples = input.samples
            tracer.renderScale = 1
            tracer.dynamicLowRes = false
            tracer.renderDelay = 0
            tracer.setScene(sceneCopy.scene, camera)
            blob = await captureCanvas(
              canvas,
              tracer,
              signal,
              deviceLost,
              onProgress,
              input.samples,
            )
          } catch (traceError) {
            if (signal.aborted) throw traceError
            // Tear down the failed path-tracer cleanly and fall back to WebGPU HDRI + soft-shadow PBR, or WebGL PBR if unavailable.
            if (gpuFailed) device.removeEventListener('uncapturederror', gpuFailed)
            gpuFailed = undefined
            tracer?.dispose()
            tracer = undefined
            renderer.dispose()
            device.destroy()
            device = undefined

            try {
              renderMode = 'pbr'
              onProgress({ stage: 'rendering', progress: 0.5, samples: 1 })
              const pbrCanvas = document.createElement('canvas')
              pbrCanvas.width = size.width
              pbrCanvas.height = size.height
              device = await prepareWithin(
                adapter.requestDevice({
                  requiredLimits: {
                    maxStorageBuffersPerShaderStage: Math.min(
                      24,
                      adapter.limits.maxStorageBuffersPerShaderStage,
                    ),
                  },
                }),
                signal,
                15_000,
                'The graphics device could not reopen for PBR presentation.',
              )
              renderer = new webgpu.WebGPURenderer({
                canvas: pbrCanvas,
                device,
                antialias: true,
                trackTimestamp: false,
              })
              renderer.setPixelRatio(1)
              renderer.toneMapping = webgpu.ACESFilmicToneMapping
              renderer.toneMappingExposure = exposure
              renderer.outputColorSpace = webgpu.SRGBColorSpace
              renderer.shadowMap.enabled = true
              await prepareWithin(
                renderer.init(),
                signal,
                20_000,
                'The PBR renderer did not initialize in time.',
              )
              configureShadowPresentation(sceneCopy.scene)
              await renderer.renderAsync(sceneCopy.scene, camera)
              blob = await canvasToPngBlob(pbrCanvas)
              pbrCanvas.remove()
            } catch (webgpuPbrError) {
              if (signal.aborted) throw webgpuPbrError
              renderMode = 'pbr-webgl'
              blob = await renderWebGlPbrFallback(
                sceneCopy.scene,
                camera,
                size,
                exposure,
                onProgress,
                signal,
              )
            }
          }
        }
      }
    }

    let cleaned: Blob | null = null
    if (input.denoise && renderMode === 'path-traced') {
      onProgress({ stage: 'denoising', progress: null })
      const filterTimeout = AbortSignal.timeout(30_000)
      try {
        cleaned = await filterStill(blob, AbortSignal.any([signal, filterTimeout]))
      } catch (error) {
        if (!filterTimeout.aborted || signal.aborted) throw error
      }
    }
    return {
      blob: cleaned ?? blob,
      ...size,
      samples: renderMode === 'path-traced' ? input.samples : 1,
      denoised: Boolean(cleaned),
      mode: renderMode,
    } satisfies StillRenderResult
  } finally {
    if (gpuFailed) device?.removeEventListener('uncapturederror', gpuFailed)
    tracer?.dispose()
    renderer?.dispose()
    device?.destroy()
    sceneCopy?.geometries.forEach((geometry) => {
      geometry.dispose()
    })
    sceneCopy?.materials.forEach((material) => {
      material.dispose()
    })
    sceneCopy?.environment.dispose()
    canvas.remove()
  }
}
