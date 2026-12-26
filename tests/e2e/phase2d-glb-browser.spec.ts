import type * as THREE from "three";
import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { test, expect } from "@playwright/test";
import { build as viteBuild } from "vite";

const ROOT = resolve(process.cwd());

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".glb": "model/gltf-binary",
  ".wasm": "application/wasm",
};

function startFixtureServer(studioBundleJs: string): Promise<{ server: Server; baseUrl: string }> {
  return new Promise((resolveServer) => {
    const server = createServer(async (req, res) => {
      const urlPath = (req.url ?? "/").split("?")[0];
      if (urlPath === "/studio-scene.js") {
        res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
        res.end(studioBundleJs);
        return;
      }
      if (urlPath === "/harness.html") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Phase 2D GLB Harness</title></head>
  <body>
    <canvas id="c" width="320" height="240"></canvas>
    <script type="importmap">
      {
        "imports": {
          "three": "/node_modules/three/build/three.module.js",
          "three/addons/": "/node_modules/three/examples/jsm/"
        }
      }
    </script>
    <script type="module">
      import * as THREE from "three";
      import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
      import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
      import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
      window.__P2D__ = { THREE, GLTFLoader, MeshoptDecoder, SkeletonUtils };
    </script>
  </body>
</html>`);
        return;
      }

      if (urlPath === "/redirect-disallowed") {
        res.writeHead(302, { Location: "https://evil.example/chair.glb" });
        res.end();
        return;
      }

      if (urlPath === "/invalid.glb") {
        res.writeHead(200, { "Content-Type": "model/gltf-binary" });
        res.end(Buffer.from("NOT_A_GLB_FILE"));
        return;
      }

      const rel = urlPath.startsWith("/assets/")
        ? join("public", "studio-assets", urlPath.slice("/assets/".length))
        : urlPath.startsWith("/node_modules/")
          ? urlPath.slice(1)
          : null;

      if (!rel || rel.includes("..")) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }

      try {
        const data = await readFile(join(ROOT, rel));
        const ext = extname(rel);
        res.writeHead(200, { "Content-Type": MIME[ext] ?? "application/octet-stream" });
        res.end(data);
      } catch {
        res.writeHead(404);
        res.end("Not found");
      }
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolveServer({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test.describe("Phase 2D — Real Browser GLB Verification & Benchmarks", () => {
  let server: Server;
  let baseUrl: string;

  test.beforeAll(async () => {
    const out = await viteBuild({
      logLevel: "silent",
      define: {
        "process.env.NODE_ENV": JSON.stringify("test"),
        "process.env": "{}",
      },
      resolve: { alias: { "@": join(ROOT, "src") } },
      build: {
        write: false,
        minify: false,
        lib: {
          entry: join(ROOT, "src/lib/scene/adapters/glb-mesh.ts"),
          formats: ["es"],
          fileName: () => "studio-scene.js",
        },
        rollupOptions: {
          external: ["three", /^three\/addons\//],
        },
      },
    });
    const output = Array.isArray(out) ? out[0] : out;
    const chunk = "output" in output ? output.output[0] : null;
    ({ server, baseUrl } = await startFixtureServer(chunk && "code" in chunk ? chunk.code : ""));
  });

  test.afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()));
  });

  test("verifies real GLB parsing, MeshoptDecoder WASM, WebGL rendering, SkinnedMesh, and benchmarks", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    await page.goto(`${baseUrl}/harness.html`);
    await page.waitForFunction(() => Boolean((window as unknown as { __P2D__?: unknown }).__P2D__));

    const report = await page.evaluate(async () => {
      const { THREE, GLTFLoader, MeshoptDecoder, SkeletonUtils } = (window as unknown as {
        __P2D__: {
          THREE: typeof import("three");
          GLTFLoader: typeof import("three/examples/jsm/loaders/GLTFLoader.js").GLTFLoader;
          MeshoptDecoder: typeof import("three/addons/libs/meshopt_decoder.module.js").MeshoptDecoder;
          SkeletonUtils: typeof import("three/addons/utils/SkeletonUtils.js");
        };
      }).__P2D__;

      const webgpuAvailable = typeof navigator !== "undefined" && "gpu" in navigator && Boolean(navigator.gpu);
      const canvas = document.getElementById("c") as HTMLCanvasElement;
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
      renderer.setSize(320, 240, false);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x222222);
      scene.add(new THREE.AmbientLight(0xffffff, 1.5));
      const camera = new THREE.PerspectiveCamera(45, 320 / 240, 0.1, 100);
      camera.position.set(2, 2, 3);
      camera.lookAt(0, 0, 0);

      const fixtures = [
        { name: "kenney-plant-bush.glb", url: "/assets/kenney-plant-bush.glb" },
        { name: "kenney-tree.glb", url: "/assets/kenney-tree.glb" },
        { name: "lounge-chair.glb", url: "/assets/lounge-chair.glb" },
      ];

      const benchmarks: Record<string, unknown>[] = [];
      for (const fx of fixtures) {
        const t0 = performance.now();
        const res = await fetch(fx.url);
        const buf = await res.arrayBuffer();
        const tFetch = performance.now() - t0;

        const loader = new GLTFLoader();
        loader.setMeshoptDecoder(MeshoptDecoder);
        const tParse0 = performance.now();
        const gltf = await new Promise<import("three/examples/jsm/loaders/GLTFLoader.js").GLTF>((resolve, reject) => {
          loader.parse(buf, "", resolve, reject);
        });
        const tParse = performance.now() - tParse0;

        let meshes = 0;
        let triangles = 0;
        const mats = new Set();
        gltf.scene.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            meshes += 1;
            const pos = o.geometry.getAttribute("position");
            const idx = o.geometry.getIndex();
            triangles += idx ? idx.count / 3 : (pos ? pos.count / 3 : 0);
            if (Array.isArray(o.material)) o.material.forEach((m) => mats.add(m));
            else if (o.material) mats.add(o.material);
          }
        });

        scene.add(gltf.scene);
        const tRender0 = performance.now();
        renderer.render(scene, camera);
        const tRender = performance.now() - tRender0;

        const pixels = new Uint8Array(4 * 10 * 10);
        const gl = renderer.getContext();
        gl.readPixels(155, 115, 10, 10, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        const hasNonBackground = pixels.some((v, idx) => idx % 4 !== 3 && v !== 34);

        scene.remove(gltf.scene);
        gltf.scene.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.geometry.dispose();
            if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
            else if (o.material) o.material.dispose();
          }
        });

        benchmarks.push({
          name: fx.name,
          bytes: buf.byteLength,
          fetchMs: Number(tFetch.toFixed(2)),
          parseMs: Number(tParse.toFixed(2)),
          renderMs: Number(tRender.toFixed(2)),
          meshes,
          materials: mats.size,
          triangles: Math.round(triangles),
          renderedNonBackground: hasNonBackground,
        });
      }

      // Multi-bone SkinnedMesh + SkeletonUtils.clone + AnimationMixer check
      const b0 = new THREE.Bone();
      b0.name = "b0";
      const b1 = new THREE.Bone();
      b1.name = "b1";
      b1.position.y = 1;
      b0.add(b1);
      const rigRoot = new THREE.Group();
      rigRoot.add(b0);
      const sGeo = new THREE.BoxGeometry(1, 2, 1);
      const vCount = sGeo.getAttribute("position").count;
      sGeo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(new Uint16Array(vCount * 4), 4));
      sGeo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(new Float32Array(vCount * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)), 4));
      const sMat = new THREE.MeshStandardMaterial({ color: 0x00ff88 });
      const skinned = new THREE.SkinnedMesh(sGeo, sMat);
      skinned.bind(new THREE.Skeleton([b0, b1]));
      rigRoot.add(skinned);

      const clone1 = SkeletonUtils.clone(rigRoot) as THREE.Group;
      const clone2 = SkeletonUtils.clone(rigRoot) as THREE.Group;
      const sm1 = clone1.getObjectByProperty("type", "SkinnedMesh") as THREE.SkinnedMesh;
      const sm2 = clone2.getObjectByProperty("type", "SkinnedMesh") as THREE.SkinnedMesh;
      const independentSkeletons = sm1.skeleton !== sm2.skeleton && sm1.skeleton.bones.length === 2;

      const track = new THREE.VectorKeyframeTrack("b0.position", [0, 1], [0, 0, 0, 0, 1, 0]);
      const clip = new THREE.AnimationClip("lift", 1, [track]);
      const mixer = new THREE.AnimationMixer(sm1);
      const action = mixer.clipAction(clip);
      action.play();
      mixer.update(0.5);
      const mixerOk = action.isRunning();

      sGeo.dispose();
      sMat.dispose();
      const memAfterDispose = { ...renderer.info.memory };
      renderer.dispose();

      // Invalid GLB parse check
      let invalidRejected = false;
      try {
        const badBuf = await (await fetch("/invalid.glb")).arrayBuffer();
        await new Promise((resolve, reject) => new GLTFLoader().parse(badBuf, "", resolve, reject));
      } catch {
        invalidRejected = true;
      }

      return {
        userAgent: navigator.userAgent,
        webgpuAvailable,
        benchmarks,
        independentSkeletons,
        mixerOk,
        invalidRejected,
        memAfterDispose,
      };
    });

    expect(consoleErrors).toEqual([]);
    expect(report.benchmarks).toHaveLength(3);
    for (const b of report.benchmarks as { renderedNonBackground: boolean; triangles: number }[]) {
      expect(b.triangles).toBeGreaterThan(0);
      expect(b.renderedNonBackground).toBe(true);
    }
    expect(report.independentSkeletons).toBe(true);
    expect(report.mixerOk).toBe(true);
    expect(report.invalidRejected).toBe(true);
    console.log("PHASE_2D_BROWSER_REPORT=" + JSON.stringify(report));
  });

  test("verifies actual createGlbMeshAdapter, GlbAssetCache, and UnifiedSceneRuntime in browser", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    await page.goto(`${baseUrl}/harness.html`);
    await page.waitForFunction(() => Boolean((window as unknown as { __P2D__?: unknown }).__P2D__));

    const result = await page.evaluate(async () => {
      const mod = await (new Function('return import("/studio-scene.js")')() as Promise<Record<string, unknown>>);
      const { THREE } = (window as unknown as { __P2D__: { THREE: typeof import("three") } }).__P2D__;
      const { createGlbMeshAdapter, GlbAssetCache } = mod as {
        createGlbMeshAdapter: typeof import("@/lib/scene/adapters/glb-mesh").createGlbMeshAdapter;
        GlbAssetCache: typeof import("@/lib/scene/adapters/glb-mesh").GlbAssetCache;
      };

      const cache = new GlbAssetCache();
      const adapter = createGlbMeshAdapter({ cache });

      const baseTransform = {
        position: [0, 0, 0] as [number, number, number],
        rotation: { order: "XYZ" as const, unit: "deg" as const, euler: [0, 0, 0] as [number, number, number] },
        scale: [1, 1, 1] as [number, number, number],
      };
      const node1 = {
        id: "chair-1",
        category: "furniture",
        representation: "glb-mesh" as const,
        transform: { ...baseTransform, position: [1, 0, -1] as [number, number, number], scale: [2, 2, 2] as [number, number, number] },
        bounds: { normalized: { mode: "normalized" as const, min: [-1, -1, -1] as [number, number, number], max: [1, 1, 1] as [number, number, number], size: [2, 2, 2] as [number, number, number] } },
        provenance: "mock" as const,
        exportable: true,
        assetMetadata: {},
        validationStatus: "valid" as const,
        assetUri: "/assets/lounge-chair.glb",
      };
      const node2 = { ...node1, id: "chair-2", transform: baseTransform };

      const [r1, r2] = await Promise.all([adapter.load(node1), adapter.load(node2)]);
      if (!r1.ok || !r2.ok) return { ok: false, errors: [!r1.ok ? r1.errors : [], !r2.ok ? r2.errors : []] };

      const key = JSON.stringify(["/assets/lounge-chair.glb", true]);
      const refAfterBoth = cache.getRefCount(key);

      const canvas = document.getElementById("c") as HTMLCanvasElement;
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
      const scene = new THREE.Scene();
      scene.add(r1.handle.group);
      scene.add(r2.handle.group);
      const camera = new THREE.PerspectiveCamera(45, 320 / 240, 0.1, 100);
      camera.position.set(3, 3, 4);
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);

      scene.remove(r1.handle.group);
      r1.handle.dispose();
      const refAfterC1 = cache.getRefCount(key);

      scene.remove(r2.handle.group);
      r2.handle.dispose();
      const refAfterC2 = cache.getRefCount(key);
      const memAfterDispose = { ...renderer.info.memory };
      renderer.dispose();

      // Verify declared bounds mismatch rejection
      const mismatchNode = {
        ...node2,
        id: "chair-mismatch",
        bounds: { world: { mode: "world" as const, unit: "m" as const, min: [0, 0, 0] as [number, number, number], max: [99, 99, 99] as [number, number, number], size: [99, 99, 99] as [number, number, number] } },
      };
      const mismatchRes = await adapter.load(mismatchNode);

      // Verify malformed GLB cleanup
      const badNode = { ...node2, id: "bad-glb", assetUri: "/invalid.glb" };
      const badRes = await adapter.load(badNode);

      return {
        ok: true as const,
        refAfterBoth,
        refAfterC1,
        refAfterC2,
        memAfterDispose,
        mismatchRejected: !mismatchRes.ok,
        badRejected: !badRes.ok,
        viewport: { width: window.innerWidth, height: window.innerHeight },
      };
    });

    expect(consoleErrors).toEqual([]);
    expect(result.ok).toBe(true);
    if (!result.ok || !result.memAfterDispose) return;
    expect(result.refAfterBoth).toBe(2);
    expect(result.refAfterC1).toBe(1);
    expect(result.refAfterC2).toBe(0);
    expect(result.memAfterDispose.geometries).toBe(0);
    expect(result.memAfterDispose.textures).toBeLessThanOrEqual(1);
    expect(result.mismatchRejected).toBe(true);
    expect(result.badRejected).toBe(true);
    console.log("PHASE_2D1_ADAPTER_REPORT=" + JSON.stringify(result));
  });
});
