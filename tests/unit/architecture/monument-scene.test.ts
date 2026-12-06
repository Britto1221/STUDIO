/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { Box3, BoxGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3 } from "three";
import { fitMonumentPerspective, indexMonumentScene, loadMonumentScene, monumentPartAtHit, monumentPartBounds } from "@/lib/architecture/monument-scene";
import { buildRedFort } from "@/lib/architecture/vendor/monuments/monuments/red-fort.js";
import { detail } from "@/lib/architecture/vendor/monuments/detail.js";
import { resetParts } from "@/lib/architecture/vendor/monuments/anatomy.js";
import { buildTaj } from "@/lib/architecture/vendor/monuments/monuments/taj-mahal.js";
import { collectParts } from "@/lib/architecture/vendor/monuments/anatomy.js";
import { buildTajDomeAssembly } from "@/lib/architecture/taj-dome-assembly";
import { exportSceneGlb } from "@/features/vision/export/model";

describe("bounded monument scene adapter", () => {
  it("fits all architectural bounds within portrait and landscape perspective views", () => {
    const box = new Box3(new Vector3(-20, 0, -8), new Vector3(20, 15, 8));
    const center = box.getCenter(new Vector3());
    for (const aspect of [0.6, 2]) {
      const camera = new PerspectiveCamera(42, aspect, 0.01, 1000);
      camera.position.copy(center).add(new Vector3(5, 3, 60));
      camera.lookAt(center); camera.updateMatrixWorld();
      fitMonumentPerspective(camera, center, box);
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
        const projected = new Vector3(x, y, z).project(camera);
        expect(Math.abs(projected.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(projected.y)).toBeLessThanOrEqual(1);
      }
    }
  });
  it("fits source part markers after parent transforms, including batched geometry", () => {
    const root = new Group();
    const parent = new Group();
    parent.position.set(10, 2, -3);
    const marker = new Group();
    marker.userData.partMark = { key: "gateway", box: [-1, 0, -2, 1, 4, 2] };
    parent.add(marker); root.add(parent);
    const scene = indexMonumentScene(root);
    const bounds = monumentPartBounds(scene, "gateway");
    expect(bounds?.min.toArray()).toEqual([9, 2, -5]);
    expect(bounds?.max.toArray()).toEqual([11, 6, -1]);
    expect(monumentPartBounds(scene, "missing")).toBeNull();
  });
  it("keeps semantic hierarchy and shared geometry while charging for instances", () => {
    const root = new Group();
    const part = new Group();
    part.userData.part = "gateway";
    const geometry = new BoxGeometry();
    const material = new MeshStandardMaterial();
    const repeated = new InstancedMesh(geometry, material, 3);
    repeated.setMatrixAt(0, new Matrix4());
    part.add(new Mesh(geometry, material), repeated);
    root.add(part);
    const indexed = indexMonumentScene(root);
    expect(indexed.root).toBe(root);
    expect(indexed.components.get("gateway")).toContain(part);
    expect(indexed.stats).toMatchObject({ meshes: 2, triangles: 48, geometries: 1, materials: 1, instances: 3 });
    expect(monumentPartAtHit(indexed, { object: repeated, distance: 1, point: repeated.position })).toBe("gateway");
    geometry.setAttribute("part", new Float32BufferAttribute(new Array(geometry.attributes.position.count).fill(7), 1));
    indexed.partNumbers = new Map([[7, "arch"]]);
    expect(monumentPartAtHit(indexed, { object: repeated, distance: 1, point: repeated.position,
      face: { a: 0, b: 1, c: 2, normal: repeated.position.clone(), materialIndex: 0 } })).toBe("arch");
    expect(() => indexMonumentScene(root, { meshes: 2, triangles: 47, bytes: 1_000_000 })).toThrow(/resource budget/);
  });

  it("rejects unknown builder identifiers", async () => {
    await expect(loadMonumentScene("../../untrusted")).rejects.toThrow("not available");
  });

  it("uses the source subject box for Qutub Minar rather than its larger site", async () => {
    const ctx = new Proxy({}, { get: (_, key) => key === "measureText" ? () => ({ width: 100 }) : () => {} });
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as CanvasRenderingContext2D);
    try {
      const scene = await loadMonumentScene("qutub-minar", "low");
      expect(scene.subjectBounds?.min.toArray()).toEqual([-9, 0, -9]);
      expect(scene.subjectBounds?.max.toArray()).toEqual([9, 73.6, 9]);
      expect(scene.subjectView?.azimuth).toBeCloseTo(35.75, 1);
      expect(new Box3().setFromObject(scene.root).getSize(new Vector3()).x).toBeGreaterThan(18);
    } finally { canvas.mockRestore(); }
  }, 30_000);

  it("indexes the real upstream Red Fort low-detail builder without dropping meshes", () => {
    const ctx = new Proxy({}, { get: (_, key) => key === "measureText" ? () => ({ width: 100 }) : () => {} });
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as CanvasRenderingContext2D);
    try {
      detail.level = "low";
      resetParts();
      const source = buildRedFort();
      const indexed = indexMonumentScene(source.group);
      expect(indexed.stats.meshes).toBe(934);
      expect(indexed.stats.triangles).toBe(293874);
      expect(indexed.components.has("gateway")).toBe(true);
      expect(indexed.components.has("barbican")).toBe(true);
      expect(indexed.stats.instances).toBe(529);
    } finally { canvas.mockRestore(); }
  }, 30_000);

  it("recreates the source Taj dome assembly at its original size and scales it uniformly", () => {
    const ctx = new Proxy({}, { get: (_, key) => key === "measureText" ? () => ({ width: 100 }) : () => {} });
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as CanvasRenderingContext2D);
    try {
      detail.level = "low";
      resetParts();
      const source = collectParts(buildTaj().group);
      resetParts();
      const assembly = buildTajDomeAssembly(14.5);
      const parts = collectParts(assembly);
      expect(source).toBeTruthy();
      expect(parts).toBeTruthy();
      for (const key of ["drum", "dome", "lotus", "finial"]) {
        const actual = parts!.boxes.get(key)![0];
        const original = source!.boxes.get(key)![0];
        expect(actual.min.x).toBeCloseTo(original.min.x, 3);
        expect(actual.max.x).toBeCloseTo(original.max.x, 3);
        expect(actual.min.y).toBeCloseTo(original.min.y - 37.5, 3);
        expect(actual.max.y).toBeCloseTo(original.max.y - 37.5, 3);
      }
      const half = buildTajDomeAssembly(7.25);
      expect(half.scale.x).toBe(0.5);
    } finally { canvas.mockRestore(); }
  }, 20_000);

  it("exports the actual source-built assembly as a binary glTF scene", async () => {
    const assembly = buildTajDomeAssembly(3);
    const glb = await exportSceneGlb(assembly);
    const data = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(glb);
    });
    const bytes = new DataView(data);
    expect(bytes.getUint32(0, true)).toBe(0x46546c67);
    expect(bytes.getUint32(4, true)).toBe(2);
    expect(bytes.getUint32(8, true)).toBe(data.byteLength);
    const jsonLength = bytes.getUint32(12, true);
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, jsonLength)));
    expect(json.meshes.length).toBeGreaterThan(1);
  });
});
