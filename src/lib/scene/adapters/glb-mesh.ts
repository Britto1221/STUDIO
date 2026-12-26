import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import {
  SCENE_COORDINATE_UNITS,
  type SceneAssetNode,
  type SceneTransform,
  type WorldBounds,
} from "../manifest";
import type { AdapterLoadOptions, AdapterLoadResult, RepresentationAdapter } from "../registry";

/**
 * Configurable GLB loading security & resource limits.
 * Default values are conservative baselines requiring owner approval and Phase 2D browser benchmarking.
 */
export type GlbLoadPolicy = {
  allowedOrigins: string[];
  allowRelativeUrls: boolean;
  maxFileBytes: number;
  maxTriangleCount: number;
  maxTextureDimension: number;
  timeoutMs: number;
  boundsToleranceMetres: number;
};

export const DEFAULT_GLB_POLICY: GlbLoadPolicy = {
  allowedOrigins: typeof window !== "undefined" && window.location?.origin ? [window.location.origin] : [],
  allowRelativeUrls: true,
  maxFileBytes: 50 * 1024 * 1024,
  maxTriangleCount: 500_000,
  maxTextureDimension: 4096,
  timeoutMs: 30_000,
  boundsToleranceMetres: 1e-3,
};

export type GlbFetchFn = (url: string, init: { signal: AbortSignal }) => Promise<Response>;
export type GlbParseFn = (
  buffer: ArrayBuffer,
  basePath: string,
  manager: THREE.LoadingManager,
) => Promise<GLTF>;

export type GlbAdapterOptions = AdapterLoadOptions & {
  policy?: Partial<GlbLoadPolicy>;
  cache?: GlbAssetCache;
  fetcher?: GlbFetchFn;
  parser?: GlbParseFn;
  useMeshopt?: boolean;
};

type CachedGlbEntry = {
  key: string;
  scene: THREE.Group;
  localBounds: WorldBounds;
  geometries: Set<THREE.BufferGeometry>;
  materials: Set<THREE.Material>;
  textures: Set<THREE.Texture>;
  refCount: number;
};

type InflightEntry = {
  promise: Promise<CachedGlbEntry>;
  refCount: number;
  controller: AbortController;
};

function collectResources(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry) geometries.add(obj.geometry);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        materials.add(mat);
        for (const value of Object.values(mat)) {
          if (value instanceof THREE.Texture) {
            textures.add(value);
          }
        }
      }
    }
  });

  return { geometries, materials, textures };
}

function disposeCollected(resources: {
  geometries: Set<THREE.BufferGeometry>;
  materials: Set<THREE.Material>;
  textures: Set<THREE.Texture>;
}) {
  for (const geo of resources.geometries) geo.dispose();
  for (const mat of resources.materials) mat.dispose();
  for (const tex of resources.textures) tex.dispose();
}

function box3ToWorldBounds(box: THREE.Box3): WorldBounds {
  if (box.isEmpty()) {
    return { mode: "world", unit: SCENE_COORDINATE_UNITS, min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0] };
  }
  const min: [number, number, number] = [box.min.x, box.min.y, box.min.z];
  const max: [number, number, number] = [box.max.x, box.max.y, box.max.z];
  return {
    mode: "world",
    unit: SCENE_COORDINATE_UNITS,
    min,
    max,
    size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
  };
}

function applySceneTransform(group: THREE.Group, transform: SceneTransform): void {
  group.position.set(transform.position[0], transform.position[1], transform.position[2]);
  group.rotation.set(
    THREE.MathUtils.degToRad(transform.rotation.euler[0]),
    THREE.MathUtils.degToRad(transform.rotation.euler[1]),
    THREE.MathUtils.degToRad(transform.rotation.euler[2]),
    transform.rotation.order,
  );
  group.scale.set(transform.scale[0], transform.scale[1], transform.scale[2]);
  group.updateMatrixWorld(true);
}

export function validateGlbUrl(rawUrl: string, policy: GlbLoadPolicy): { ok: true; normalizedUrl: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { ok: false, error: "GLB assetUri is empty." };
  if (/^(?:javascript|data|file|vbscript):/i.test(trimmed)) {
    return { ok: false, error: `Disallowed URL scheme in '${trimmed}'.` };
  }
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    if (!policy.allowRelativeUrls) return { ok: false, error: "Relative GLB URLs are disabled by policy." };
    return { ok: true, normalizedUrl: trimmed };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: `Malformed GLB URL '${trimmed}'.` };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: `Unsupported protocol '${parsed.protocol}' for GLB URL.` };
  }
  if (!policy.allowedOrigins.includes(parsed.origin)) {
    return { ok: false, error: `Origin '${parsed.origin}' is not in the GLB allowlist.` };
  }
  return { ok: true, normalizedUrl: parsed.href };
}

function validateLoadedGltf(scene: THREE.Object3D, policy: GlbLoadPolicy): string[] {
  const errors: string[] = [];
  let triangles = 0;
  const { geometries, textures } = collectResources(scene);

  for (const geo of geometries) {
    const pos = geo.getAttribute("position");
    if (!pos || pos.count === 0) {
      errors.push("GLB mesh contains geometry without position attributes.");
      continue;
    }
    const index = geo.getIndex();
    triangles += index ? index.count / 3 : pos.count / 3;
  }
  if (triangles > policy.maxTriangleCount) {
    errors.push(`GLB triangle count (${Math.round(triangles)}) exceeds policy limit (${policy.maxTriangleCount}).`);
  }

  for (const tex of textures) {
    const img = tex.image as { width?: number; height?: number } | undefined;
    if (img && ((img.width ?? 0) > policy.maxTextureDimension || (img.height ?? 0) > policy.maxTextureDimension)) {
      errors.push(`GLB texture dimensions (${img.width}x${img.height}) exceed policy limit (${policy.maxTextureDimension}).`);
    }
  }
  return errors;
}

async function defaultParseGlb(buffer: ArrayBuffer, basePath: string, manager: THREE.LoadingManager): Promise<GLTF> {
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const { MeshoptDecoder } = await import("three/addons/libs/meshopt_decoder.module.js");
  const loader = new GLTFLoader(manager);
  loader.setMeshoptDecoder(MeshoptDecoder);
  return new Promise<GLTF>((resolve, reject) => {
    loader.parse(buffer, basePath, resolve, (err) => reject(err instanceof Error ? err : new Error(String(err))));
  });
}

/**
 * Reference-counted GLB asset cache.
 * Source geometries, materials, and textures are owned by the cache entry and disposed
 * only when the final consumer releases its reference.
 */
export class GlbAssetCache {
  private readonly loaded = new Map<string, CachedGlbEntry>();
  private readonly inflight = new Map<string, InflightEntry>();

  getRefCount(key: string): number {
    return this.loaded.get(key)?.refCount ?? this.inflight.get(key)?.refCount ?? 0;
  }

  has(key: string): boolean {
    return this.loaded.has(key);
  }

  async acquire(
    normalizedUrl: string,
    options: {
      policy: GlbLoadPolicy;
      useMeshopt: boolean;
      fetcher: GlbFetchFn;
      parser: GlbParseFn;
      signal?: AbortSignal;
    },
  ): Promise<CachedGlbEntry> {
    if (options.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }

    const key = JSON.stringify([normalizedUrl, options.useMeshopt]);
    const existing = this.loaded.get(key);
    if (existing) {
      existing.refCount += 1;
      return existing;
    }

    let pending = this.inflight.get(key);
    if (!pending) {
      const controller = new AbortController();
      const promise = (async () => {
        const timeoutId = setTimeout(() => controller.abort(), options.policy.timeoutMs);
        try {
          const response = await options.fetcher(normalizedUrl, { signal: controller.signal });
          if (!response.ok) {
            throw new Error(`Failed to fetch GLB (${response.status}).`);
          }
          // Validate final URL after redirects; synthetic Response objects in tests may have empty url.
          if (response.url) {
            const redirectCheck = validateGlbUrl(response.url, options.policy);
            if (!redirectCheck.ok) {
              throw new Error(`GLB redirect target rejected: ${redirectCheck.error}`);
            }
          }
          const contentLength = Number(response.headers.get("content-length") ?? 0);
          if (contentLength > options.policy.maxFileBytes) {
            throw new Error(`GLB file size (${contentLength} bytes) exceeds policy limit (${options.policy.maxFileBytes}).`);
          }
          const buffer = await response.arrayBuffer();
          if (buffer.byteLength > options.policy.maxFileBytes) {
            throw new Error(`GLB buffer size (${buffer.byteLength} bytes) exceeds policy limit (${options.policy.maxFileBytes}).`);
          }
          if (controller.signal.aborted) {
            throw new DOMException("Aborted", "AbortError");
          }

          const manager = new THREE.LoadingManager();
          manager.setURLModifier((resourceUrl) => {
            if (resourceUrl.startsWith("blob:")) return resourceUrl;
            const check = validateGlbUrl(resourceUrl, options.policy);
            if (!check.ok) {
              throw new Error(`External glTF resource rejected: ${check.error}`);
            }
            return check.normalizedUrl;
          });

          const gltf = await options.parser(buffer, "", manager);
          const resources = collectResources(gltf.scene);

          if (controller.signal.aborted) {
            disposeCollected(resources);
            throw new DOMException("Aborted", "AbortError");
          }

          const validationErrors = validateLoadedGltf(gltf.scene, options.policy);
          if (validationErrors.length > 0) {
            disposeCollected(resources);
            throw new Error(validationErrors.join(" "));
          }

          gltf.scene.updateMatrixWorld(true);
          const localBounds = box3ToWorldBounds(new THREE.Box3().setFromObject(gltf.scene));
          const entry: CachedGlbEntry = {
            key,
            scene: gltf.scene,
            localBounds,
            ...resources,
            refCount: 0,
          };
          return entry;
        } finally {
          clearTimeout(timeoutId);
        }
      })();

      pending = { promise, refCount: 0, controller };
      this.inflight.set(key, pending);
    }

    pending.refCount += 1;
    let pendingReleased = false;
    const releasePending = () => {
      if (pendingReleased) return;
      pendingReleased = true;
      if (this.inflight.get(key) !== pending) return;
      pending.refCount = Math.max(0, pending.refCount - 1);
      if (pending.refCount === 0) {
        if (!this.loaded.has(key)) {
          pending.controller.abort();
        }
        this.inflight.delete(key);
      }
    };

    try {
      const entry = await new Promise<CachedGlbEntry>((resolve, reject) => {
        const onAbort = () => reject(new DOMException("Aborted", "AbortError"));
        options.signal?.addEventListener("abort", onAbort, { once: true });
        pending!.promise.then(
          (res) => {
            options.signal?.removeEventListener("abort", onAbort);
            resolve(res);
          },
          (err) => {
            options.signal?.removeEventListener("abort", onAbort);
            reject(err);
          },
        );
      });

      if (!this.loaded.has(key)) {
        this.loaded.set(key, entry);
      }
      entry.refCount += 1;
      return entry;
    } finally {
      releasePending();
    }
  }

  release(key: string): void {
    const entry = this.loaded.get(key);
    if (!entry) return;
    entry.refCount = Math.max(0, entry.refCount - 1);
    if (entry.refCount === 0) {
      disposeCollected(entry);
      this.loaded.delete(key);
    }
  }
}

export const defaultGlbCache = new GlbAssetCache();

export function createGlbMeshAdapter(defaults: Partial<GlbAdapterOptions> = {}): RepresentationAdapter {
  return {
    kind: "glb-mesh",
    canExport: true,

    async load(node: SceneAssetNode, options: GlbAdapterOptions = {}): Promise<AdapterLoadResult> {
      if (node.representation !== "glb-mesh" || !node.assetUri) {
        return {
          ok: false,
          assetId: node.id,
          representation: node.representation,
          errors: ["Asset node does not contain a valid glb-mesh assetUri."],
        };
      }

      const policy: GlbLoadPolicy = { ...DEFAULT_GLB_POLICY, ...defaults.policy, ...options.policy };
      const urlCheck = validateGlbUrl(node.assetUri, policy);
      if (!urlCheck.ok) {
        return { ok: false, assetId: node.id, representation: node.representation, errors: [urlCheck.error] };
      }

      const cache = options.cache ?? defaults.cache ?? defaultGlbCache;
      const fetcher = options.fetcher ?? defaults.fetcher ?? ((url, init) => fetch(url, init));
      const parser = options.parser ?? defaults.parser ?? defaultParseGlb;
      const useMeshopt = options.useMeshopt ?? defaults.useMeshopt ?? true;

      let entry: CachedGlbEntry;
      try {
        entry = await cache.acquire(urlCheck.normalizedUrl, {
          policy,
          useMeshopt,
          fetcher,
          parser,
          signal: options.signal,
        });
      } catch (cause) {
        return {
          ok: false,
          assetId: node.id,
          representation: node.representation,
          errors: [cause instanceof Error ? cause.message : "Failed to load GLB asset."],
        };
      }

      let hasSkinned = false;
      entry.scene.traverse((obj) => {
        if (obj instanceof THREE.SkinnedMesh) hasSkinned = true;
      });
      const clonedScene = (hasSkinned ? SkeletonUtils.clone(entry.scene) : entry.scene.clone(true)) as THREE.Group;
      const group = new THREE.Group();
      group.name = node.id;
      group.userData = {
        assetId: node.id,
        representation: "glb-mesh",
        localBounds: entry.localBounds,
      };
      group.add(clonedScene);
      applySceneTransform(group, node.transform);

      const worldBounds = box3ToWorldBounds(new THREE.Box3().setFromObject(group));
      if (node.bounds.world) {
        const declared = node.bounds.world;
        const mismatch = [0, 1, 2].some(
          (i) =>
            Math.abs(declared.min[i] - worldBounds.min[i]) > policy.boundsToleranceMetres ||
            Math.abs(declared.max[i] - worldBounds.max[i]) > policy.boundsToleranceMetres,
        );
        if (mismatch) {
          group.clear();
          cache.release(entry.key);
          return {
            ok: false,
            assetId: node.id,
            representation: node.representation,
            errors: ["Computed GLB world bounds disagree with declared bounds.world."],
          };
        }
      }

      let disposed = false;
      const dispose = () => {
        if (disposed) return;
        disposed = true;
        group.clear();
        cache.release(entry.key);
      };

      return {
        ok: true,
        handle: {
          assetId: node.id,
          representation: "glb-mesh",
          group,
          bounds: worldBounds,
          dispose,
        },
      };
    },
  };
}

export const glbMeshAdapter = createGlbMeshAdapter();
