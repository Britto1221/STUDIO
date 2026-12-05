import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { compileConstruction } from "@/lib/vision/construction";
import { benchmarks } from "../../fixtures/architecture/benchmarks";
import { completionBenchmarks } from "../../fixtures/architecture/completion";
import { compositionBenchmarks } from "../../fixtures/architecture/composition";

type Tri = { mesh: number; a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; n: THREE.Vector3; facing: number };

/** Area of the overlap of two coplanar triangles, by clipping one against the other in the plane's 2D frame. */
function overlap(p: THREE.Vector2[], q: THREE.Vector2[]) {
  const cross = (o: THREE.Vector2, a: THREE.Vector2, b: THREE.Vector2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const orient = (t: THREE.Vector2[]) => (cross(t[0], t[1], t[2]) < 0 ? [t[0], t[2], t[1]] : t);
  let out = orient(p);
  const clip = orient(q);
  for (let i = 0; i < 3 && out.length; i++) {
    const a = clip[i], b = clip[(i + 1) % 3];
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const s = input[j], e = input[(j + 1) % input.length];
      const si = cross(a, b, s) >= -1e-9, ei = cross(a, b, e) >= -1e-9;
      const hit = () => { const d = cross(a, b, s) / (cross(a, b, s) - cross(a, b, e)); return s.clone().lerp(e, d); };
      if (ei) { if (!si) out.push(hit()); out.push(e); } else if (si) out.push(hit());
    }
  }
  let area = 0;
  for (let i = 0; i < out.length; i++) area += out[i].x * out[(i + 1) % out.length].y - out[(i + 1) % out.length].x * out[i].y;
  return Math.abs(area) / 2;
}

/**
 * Coplanar, overlapping faces of different meshes: these flicker (z-fighting) because the depth buffer cannot
 * order them. Returns the overlapping area per pair of mesh kinds.
 */
export const where = new Map<string, { area: number; at: number[]; n: number[]; ids: unknown[] }>();
export function coplanarOverlaps(object: THREE.Object3D) {
  object.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  object.traverse((node) => { if (node instanceof THREE.Mesh && node.visible) meshes.push(node); });
  const buckets = new Map<string, Tri[]>();
  meshes.forEach((mesh, index) => {
    const geometry = mesh.geometry as THREE.BufferGeometry;
    const position = geometry.attributes.position;
    const ids = geometry.index ? Array.from(geometry.index.array) : [...Array(position.count).keys()];
    for (let i = 0; i + 2 < ids.length; i += 3) {
      const [a, b, c] = [ids[i], ids[i + 1], ids[i + 2]].map((k) => new THREE.Vector3().fromBufferAttribute(position, k).applyMatrix4(mesh.matrixWorld));
      const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
      if (n.length() < 1e-6) continue;
      n.normalize();
      const sign = Math.abs(n.x) > 1e-6 ? Math.sign(n.x) : Math.abs(n.y) > 1e-6 ? Math.sign(n.y) : Math.sign(n.z);
      const u = n.clone().multiplyScalar(sign);
      const key = `${Math.round(u.x * 200)},${Math.round(u.y * 200)},${Math.round(u.z * 200)},${Math.round(u.dot(a) * 400)}`;
      const list = buckets.get(key) ?? [];
      list.push({ mesh: index, a, b, c, n: u, facing: sign });
      buckets.set(key, list);
    }
  });
  const found = new Map<string, number>();
  where.clear();
  for (const list of buckets.values()) {
    if (new Set(list.map(({ mesh }) => mesh)).size < 2) continue;
    const n = list[0].n;
    const t1 = Math.abs(n.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const e1 = t1.sub(n.clone().multiplyScalar(t1.dot(n))).normalize();
    const e2 = n.clone().cross(e1);
    const flat = list.map((tri) => {
      const pts = [tri.a, tri.b, tri.c].map((p) => new THREE.Vector2(p.dot(e1), p.dot(e2)));
      const box = new THREE.Box2().setFromPoints(pts);
      return { tri, pts, box };
    });
    const capped = flat.slice(0, 3000);
    for (let i = 0; i < capped.length; i++) for (let j = i + 1; j < capped.length; j++) {
      const p = capped[i], q = capped[j];
      if (p.tri.mesh === q.tri.mesh || !p.box.intersectsBox(q.box) || Math.abs(p.tri.n.dot(p.tri.a) - q.tri.n.dot(q.tri.a)) > 0.0005) continue;
      const area = overlap(p.pts, q.pts);
      if (area < 1e-4) continue;
      const kinds = (p.tri.facing === q.tri.facing ? "SAME " : "back ") + [meshes[p.tri.mesh], meshes[q.tri.mesh]].map((m) => `${m.userData.kind ?? m.name ?? "?"}@${m.userData.lod ?? "-"}`).sort().join(" / ");
      found.set(kinds, (found.get(kinds) ?? 0) + area);
      if (!where.has(kinds) || area > where.get(kinds)!.area) where.set(kinds, { area, at: p.tri.a.toArray().map((v) => +v.toFixed(2)), n: p.tri.n.toArray().map((v) => +v.toFixed(2)), ids: [meshes[p.tri.mesh].userData.id, meshes[q.tri.mesh].userData.id] });
    }
  }
  return found;
}

const all = [...benchmarks, ...completionBenchmarks, ...compositionBenchmarks];
/**
 * Regression guard against z-fighting: coplanar, same-facing faces of different meshes. Component internals
 * (stacked parts of one gateway or tower) share a material and normal, so they do not flicker and are not counted.
 */
describe("coplanar overlaps", () => {
  for (const id of ["I-mughal-front", "K-classical", "L-gothic", "R-contemporary-tower", "M-art-deco", "D-organic", "S-composed-institute"]) {
    it(`keeps ${id}'s slabs and façade pieces off shared planes`, () => {
      const item = all.find((b) => b.id === id)!;
      const result = compileConstruction(item.plan, item.sources);
      const { object } = buildReferenceScene(result.geometry!, { detail: 4, textures: false });
      const same = [...coplanarOverlaps(object).entries()].filter(([kinds]) => kinds.startsWith("SAME"));
      const total = (test: (kinds: string) => boolean) => same.filter(([kinds]) => test(kinds)).reduce((sum, [, area]) => sum + area, 0);
      if (process.env.COPLANAR) process.stderr.write(`${id} ${JSON.stringify(same.map(([k, v]) => `${k}: ${v.toFixed(2)} m² ${JSON.stringify(where.get(k))}`), null, 1)}
`);
      expect(total((kinds) => kinds.includes("slab") && kinds.includes("plinth"))).toBe(0);
      if (id === "S-composed-institute") expect(total((kinds) => kinds.includes("slab@- / slab@-"))).toBe(0);
      expect(total((kinds) => kinds.includes("facade") || kinds.includes("glass@"))).toBeLessThan(60);
    }, 120000);
  }
});
