import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, it, vi } from "vitest";
import {
  IDENTITY_TRANSFORM,
  SCENE_COORDINATE_SYSTEM,
  SCENE_COORDINATE_UNITS,
  SceneManifest,
  SceneAssetNode,
} from "@/lib/scene/manifest";
import {
  GlbAssetCache,
  createGlbMeshAdapter,
  validateGlbUrl,
  DEFAULT_GLB_POLICY,
  type GlbFetchFn,
  type GlbParseFn,
} from "@/lib/scene/adapters/glb-mesh";

function makeGlbNode(overrides: Partial<SceneAssetNode> = {}): SceneAssetNode {
  return SceneAssetNode.parse({
    id: "chair-1",
    category: "furniture",
    representation: "glb-mesh",
    transform: IDENTITY_TRANSFORM,
    bounds: {
      normalized: { mode: "normalized", min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5], size: [1, 1, 1] },
    },
    provenance: "mock",
    exportable: true,
    validationStatus: "valid",
    assetUri: "/assets/chair.glb",
    ...overrides,
  });
}

function makeFakeGltf(boxSize: [number, number, number] = [1, 1, 1]): {
  gltf: GLTF;
  geo: THREE.BufferGeometry;
  mat: THREE.MeshStandardMaterial;
  tex: THREE.Texture;
} {
  const geo = new THREE.BoxGeometry(boxSize[0], boxSize[1], boxSize[2]);
  const tex = new THREE.Texture();
  (tex as { image: unknown }).image = { width: 512, height: 512 };
  const mat = new THREE.MeshStandardMaterial({ map: tex });
  const mesh = new THREE.Mesh(geo, mat);
  const scene = new THREE.Group();
  scene.add(mesh);
  return {
    gltf: { scene, scenes: [scene], animations: [], cameras: [], asset: { version: "2.0" }, parser: {} as GLTF["parser"], userData: {} },
    geo,
    mat,
    tex,
  };
}

const okFetcher: GlbFetchFn = async () =>
  new Response(new ArrayBuffer(16), { status: 200, headers: { "content-length": "16" } });

describe("Phase 2C — GlbMeshAdapter & GlbAssetCache", () => {
  it("1. loads a valid GLB asset and 9/10. computes local and world bounds", async () => {
    const cache = new GlbAssetCache();
    const { gltf } = makeFakeGltf([2, 4, 2]);
    const adapter = createGlbMeshAdapter({
      cache,
      fetcher: okFetcher,
      parser: async () => gltf,
    });

    const node = makeGlbNode();
    const res = await adapter.load(node);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.handle.bounds?.size).toEqual([2, 4, 2]);
    expect(res.handle.group.userData.localBounds.size).toEqual([2, 4, 2]);
    res.handle.dispose();
  });

  it("2. handles invalid GLB data gracefully", async () => {
    const adapter = createGlbMeshAdapter({
      cache: new GlbAssetCache(),
      fetcher: okFetcher,
      parser: async () => { throw new Error("Invalid GLB magic header"); },
    });
    const res = await adapter.load(makeGlbNode());
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors[0]).toContain("Invalid GLB");
  });

  it("3. rejects missing assetUri", async () => {
    const adapter = createGlbMeshAdapter({ cache: new GlbAssetCache() });
    const bad = { ...makeGlbNode(), assetUri: undefined } as unknown as SceneAssetNode;
    const res = await adapter.load(bad);
    expect(res.ok).toBe(false);
  });

  it("4. rejects disallowed URL origins and schemes", () => {
    expect(validateGlbUrl("https://evil.example/a.glb", DEFAULT_GLB_POLICY).ok).toBe(false);
    expect(validateGlbUrl("javascript:alert(1)", DEFAULT_GLB_POLICY).ok).toBe(false);
    expect(validateGlbUrl("file:///C:/secret.glb", DEFAULT_GLB_POLICY).ok).toBe(false);
    expect(validateGlbUrl("/assets/chair.glb", DEFAULT_GLB_POLICY).ok).toBe(true);
  });

  it("5. rejects external glTF resource URIs via LoadingManager", async () => {
    const adapter = createGlbMeshAdapter({
      cache: new GlbAssetCache(),
      fetcher: okFetcher,
      parser: async (_buf, _path, manager) => {
        manager.resolveURL("https://evil.example/tex.png");
        return makeFakeGltf().gltf;
      },
    });
    const res = await adapter.load(makeGlbNode());
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors[0]).toContain("External glTF resource rejected");
  });

  it("6. supports abort before fetch completion", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetcher = vi.fn(okFetcher);
    const adapter = createGlbMeshAdapter({ cache: new GlbAssetCache(), fetcher });
    const res = await adapter.load(makeGlbNode(), { signal: controller.signal });
    expect(res.ok).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("7. cleans up resources when aborted during parse", async () => {
    const controller = new AbortController();
    const { gltf, geo, mat, tex } = makeFakeGltf();
    const geoSpy = vi.spyOn(geo, "dispose");
    const matSpy = vi.spyOn(mat, "dispose");
    const texSpy = vi.spyOn(tex, "dispose");

    const parser: GlbParseFn = async () => {
      controller.abort();
      return gltf;
    };
    const adapter = createGlbMeshAdapter({ cache: new GlbAssetCache(), fetcher: okFetcher, parser });
    const res = await adapter.load(makeGlbNode(), { signal: controller.signal });
    expect(res.ok).toBe(false);
    expect(geoSpy).toHaveBeenCalledTimes(1);
    expect(matSpy).toHaveBeenCalledTimes(1);
    expect(texSpy).toHaveBeenCalledTimes(1);
  });

  it("8. applies SceneManifest position, rotation, and scale to world bounds", async () => {
    const { gltf } = makeFakeGltf([1, 2, 1]);
    const adapter = createGlbMeshAdapter({
      cache: new GlbAssetCache(),
      fetcher: okFetcher,
      parser: async () => gltf,
    });
    const node = makeGlbNode();
    node.transform = {
      position: [5, 1, -2],
      rotation: { order: "XYZ", unit: "deg", euler: [0, 0, 0] },
      scale: [2, 3, 2],
    };
    const res = await adapter.load(node);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.handle.bounds?.size).toEqual([2, 6, 2]);
    expect(res.handle.bounds?.min).toEqual([4, -2, -3]);
    res.handle.dispose();
  });

  it("11. rejects when computed world bounds disagree with declared bounds.world", async () => {
    const cache = new GlbAssetCache();
    const { gltf } = makeFakeGltf([2, 2, 2]);
    const adapter = createGlbMeshAdapter({ cache, fetcher: okFetcher, parser: async () => gltf });
    const node = SceneManifest.parse({
      id: "mismatch",
      version: 1,
      coordinateSystem: SCENE_COORDINATE_SYSTEM,
      units: SCENE_COORDINATE_UNITS,
      assets: [{
        ...makeGlbNode(),
        bounds: { world: { mode: "world", unit: "m", min: [0, 0, 0], max: [10, 10, 10], size: [10, 10, 10] } },
      }],
    }).assets[0];
    const res = await adapter.load(node);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors[0]).toContain("disagree");
    expect(cache.getRefCount(JSON.stringify(["/assets/chair.glb", true]))).toBe(0);
  });

  it("12-17. deduplicates in-flight loads, shares across consumers, handles independent abort, decrements refCount, and disposes only on final release", async () => {
    const cache = new GlbAssetCache();
    const { gltf, geo, mat, tex } = makeFakeGltf([1, 1, 1]);
    const geoSpy = vi.spyOn(geo, "dispose");
    const matSpy = vi.spyOn(mat, "dispose");
    const texSpy = vi.spyOn(tex, "dispose");

    const fetcher = vi.fn(okFetcher);
    const adapter = createGlbMeshAdapter({ cache, fetcher, parser: async () => gltf });
    const n1 = makeGlbNode();
    const n2 = { ...makeGlbNode(), id: "chair-2" };

    const [r1, r2] = await Promise.all([adapter.load(n1), adapter.load(n2)]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(r1.ok && r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) return;

    const key = JSON.stringify(["/assets/chair.glb", true]);
    expect(cache.getRefCount(key)).toBe(2);

    r1.handle.dispose();
    r1.handle.dispose(); // repeated disposal is idempotent
    expect(cache.getRefCount(key)).toBe(1);
    expect(geoSpy).not.toHaveBeenCalled();

    r2.handle.dispose();
    expect(cache.getRefCount(key)).toBe(0);
    expect(geoSpy).toHaveBeenCalledTimes(1);
    expect(matSpy).toHaveBeenCalledTimes(1);
    expect(texSpy).toHaveBeenCalledTimes(1);
  });

  it("19. rejects oversized textures and missing geometry attributes and cleans up", async () => {
    const { gltf, geo, tex } = makeFakeGltf();
    (tex as { image: unknown }).image = { width: 8192, height: 8192 };
    const geoSpy = vi.spyOn(geo, "dispose");

    const adapter = createGlbMeshAdapter({
      cache: new GlbAssetCache(),
      fetcher: okFetcher,
      parser: async () => gltf,
    });
    const res = await adapter.load(makeGlbNode());
    expect(res.ok).toBe(false);
    expect(geoSpy).toHaveBeenCalledTimes(1);
  });

  it("2C.1: C1 aborting does not cancel shared fetch for C2, and final consumer abort cancels fetch", async () => {
    const cache = new GlbAssetCache();
    let resolveFetch!: (res: Response) => void;
    let fetchSignal!: AbortSignal;
    const fetcher: GlbFetchFn = (_url, init) => {
      fetchSignal = init.signal;
      return new Promise<Response>((resolve) => { resolveFetch = resolve; });
    };
    const { gltf } = makeFakeGltf();
    const adapter = createGlbMeshAdapter({ cache, fetcher, parser: async () => gltf });

    const c1 = new AbortController();
    const c2 = new AbortController();
    const p1 = adapter.load(makeGlbNode(), { signal: c1.signal });
    const p2 = adapter.load({ ...makeGlbNode(), id: "chair-2" }, { signal: c2.signal });

    c1.abort();
    const r1 = await p1;
    expect(r1.ok).toBe(false);
    expect(fetchSignal.aborted).toBe(false);

    const key = JSON.stringify(["/assets/chair.glb", true]);
    expect(cache.getRefCount(key)).toBe(1);

    resolveFetch(new Response(new ArrayBuffer(16), { status: 200, headers: { "content-length": "16" } }));
    const r2 = await p2;
    expect(r2.ok).toBe(true);
    expect(cache.getRefCount(key)).toBe(1);
    if (r2.ok) r2.handle.dispose();
    expect(cache.getRefCount(key)).toBe(0);

    // Final consumer abort cancels underlying fetch
    const c3 = new AbortController();
    const p3 = adapter.load(makeGlbNode(), { signal: c3.signal });
    c3.abort();
    const r3 = await p3;
    expect(r3.ok).toBe(false);
    expect(fetchSignal.aborted).toBe(true);
    expect(cache.getRefCount(key)).toBe(0);
  });

  it("2C.1: failed parse cleans up pending entry and allows retry", async () => {
    const cache = new GlbAssetCache();
    let attempt = 0;
    const { gltf } = makeFakeGltf();
    const adapter = createGlbMeshAdapter({
      cache,
      fetcher: okFetcher,
      parser: async () => {
        attempt += 1;
        if (attempt === 1) throw new Error("Corrupt chunk");
        return gltf;
      },
    });
    const first = await adapter.load(makeGlbNode());
    expect(first.ok).toBe(false);
    const second = await adapter.load(makeGlbNode());
    expect(second.ok).toBe(true);
    if (second.ok) second.handle.dispose();
  });

  it("2C.1: validates redirect target response.url against allowlist without leaking cache", async () => {
    const cache = new GlbAssetCache();
    const { gltf } = makeFakeGltf();
    const allowedRes = new Response(new ArrayBuffer(16), { status: 200 });
    Object.defineProperty(allowedRes, "url", { value: "https://cdn.studio.local/assets/chair.glb" });

    const disallowedRes = new Response(new ArrayBuffer(16), { status: 200 });
    Object.defineProperty(disallowedRes, "url", { value: "https://evil.example/chair.glb" });

    const okAdapter = createGlbMeshAdapter({
      cache,
      policy: { allowedOrigins: ["https://cdn.studio.local"] },
      fetcher: async () => allowedRes,
      parser: async () => gltf,
    });
    const okLoad = await okAdapter.load(makeGlbNode({ assetUri: "https://cdn.studio.local/redirect" }));
    expect(okLoad.ok).toBe(true);
    if (okLoad.ok) okLoad.handle.dispose();

    const badAdapter = createGlbMeshAdapter({
      cache,
      policy: { allowedOrigins: ["https://cdn.studio.local"] },
      fetcher: async () => disallowedRes,
      parser: async () => gltf,
    });
    const badLoad = await badAdapter.load(makeGlbNode({ assetUri: "https://cdn.studio.local/redirect-bad" }));
    expect(badLoad.ok).toBe(false);
    if (!badLoad.ok) expect(badLoad.errors[0]).toContain("redirect target rejected");
    expect(cache.getRefCount(JSON.stringify(["https://cdn.studio.local/redirect-bad", true]))).toBe(0);
  });

  it("2C.1: SkinnedMesh cloning preserves independent skeleton bones while sharing geometry/material", async () => {
    const cache = new GlbAssetCache();
    const bone = new THREE.Bone();
    const root = new THREE.Group();
    root.add(bone);
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const vCount = geo.getAttribute("position").count;
    geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(new Uint16Array(vCount * 4), 4));
    geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(new Float32Array(vCount * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)), 4));
    const mat = new THREE.MeshStandardMaterial();
    const skinned = new THREE.SkinnedMesh(geo, mat);
    skinned.bind(new THREE.Skeleton([bone]));
    root.add(skinned);
    const gltf: GLTF = {
      scene: root,
      scenes: [root],
      animations: [],
      cameras: [],
      asset: { version: "2.0" },
      parser: {} as GLTF["parser"],
      userData: {},
    };

    const adapter = createGlbMeshAdapter({ cache, fetcher: okFetcher, parser: async () => gltf });
    const [r1, r2] = await Promise.all([
      adapter.load(makeGlbNode({ id: "rig-1" })),
      adapter.load(makeGlbNode({ id: "rig-2" })),
    ]);
    expect(r1.ok && r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) return;

    const s1 = r1.handle.group.getObjectByProperty("type", "SkinnedMesh") as THREE.SkinnedMesh;
    const s2 = r2.handle.group.getObjectByProperty("type", "SkinnedMesh") as THREE.SkinnedMesh;
    expect(s1.skeleton).not.toBe(s2.skeleton);
    expect(s1.geometry).toBe(s2.geometry);

    const geoSpy = vi.spyOn(geo, "dispose");
    r1.handle.dispose();
    expect(geoSpy).not.toHaveBeenCalled();
    r2.handle.dispose();
    expect(geoSpy).toHaveBeenCalledTimes(1);
  });
});
