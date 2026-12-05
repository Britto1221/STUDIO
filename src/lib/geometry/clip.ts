import * as T from "three";

export type ClipPlane = {
  /** Outward normal in scene coordinates [x, y, z] or plan [x, y, z]. */
  normal: [number, number, number];
  /** Half-space bound: keeps points where dot(normal, p) <= offset. */
  offset: number;
};

type Vertex = { pos: T.Vector3; uv: T.Vector2 };

/**
 * Clips a BufferGeometry deterministically against one or more half-spaces (dot(normal, p) <= offset)
 * using Sutherland-Hodgman polygon clipping per triangle. Preserves UVs and recomputes normals when clipped.
 */
export function clipBufferGeometry(geometry: T.BufferGeometry, planes: readonly ClipPlane[]): T.BufferGeometry {
  if (!planes.length) return geometry;
  const posAttr = geometry.getAttribute("position");
  if (!posAttr || posAttr.count < 3) return geometry;
  const uvAttr = geometry.getAttribute("uv");
  const index = geometry.getIndex();

  const normalized = planes
    .map((plane) => {
      const n = new T.Vector3(...plane.normal);
      const len = n.length();
      if (len < 1e-9) return null;
      return { n: n.divideScalar(len), offset: plane.offset / len };
    })
    .filter((p): p is { n: T.Vector3; offset: number } => Boolean(p));
  if (!normalized.length) return geometry;

  const getVertex = (i: number): Vertex => ({
    pos: new T.Vector3(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)),
    uv: uvAttr ? new T.Vector2(uvAttr.getX(i), uvAttr.getY(i)) : new T.Vector2(),
  });

  const triCount = index ? Math.floor(index.count / 3) : Math.floor(posAttr.count / 3);
  const positions: number[] = [];
  const uvs: number[] = [];

  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    let poly: Vertex[] = [getVertex(i0), getVertex(i1), getVertex(i2)];

    for (const { n, offset } of normalized) {
      if (poly.length < 3) break;
      const out: Vertex[] = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const da = n.dot(a.pos) - offset;
        const db = n.dot(b.pos) - offset;
        const ina = da <= 1e-7;
        const inb = db <= 1e-7;
        if (ina && inb) {
          out.push(b);
        } else if (ina && !inb) {
          const alpha = da / (da - db);
          out.push({ pos: a.pos.clone().lerp(b.pos, alpha), uv: a.uv.clone().lerp(b.uv, alpha) });
        } else if (!ina && inb) {
          const alpha = da / (da - db);
          out.push({ pos: a.pos.clone().lerp(b.pos, alpha), uv: a.uv.clone().lerp(b.uv, alpha) });
          out.push(b);
        }
      }
      poly = out;
    }

    for (let k = 1; k + 1 < poly.length; k++) {
      const v0 = poly[0], v1 = poly[k], v2 = poly[k + 1];
      const area2 = v1.pos.clone().sub(v0.pos).cross(v2.pos.clone().sub(v0.pos)).lengthSq();
      if (area2 < 1e-12) continue;
      positions.push(v0.pos.x, v0.pos.y, v0.pos.z, v1.pos.x, v1.pos.y, v1.pos.z, v2.pos.x, v2.pos.y, v2.pos.z);
      uvs.push(v0.uv.x, v0.uv.y, v1.uv.x, v1.uv.y, v2.uv.x, v2.uv.y);
    }
  }

  const out = new T.BufferGeometry();
  out.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  out.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  if (positions.length >= 9) out.computeVertexNormals();
  geometry.dispose();
  return out;
}
