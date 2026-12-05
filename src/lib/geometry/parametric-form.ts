import * as T from "three";
import type { Form, FormSpine } from "./form-schema";
import { arcPoints, bulgeThrough } from "@/lib/vision/layout-schema";

type Point = [number, number];
type Vertex = [number, number, number];
const STEPS = 64;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const lengthBetween = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const vector = ([x, y]: Point) => new T.Vector2(x, y);
const MAX_CURVE_STEPS = 192;

function sampleCurve(curve: T.Curve<T.Vector2>): Point[] {
  const length = curve.getLength();
  // Reserve at least twelve samples for a small radius and increase density for longer, curved spans.
  const segments = Math.min(MAX_CURVE_STEPS, Math.max(12, Math.ceil(Math.sqrt(length / 0.005) * 2)));
  return curve.getSpacedPoints(segments).map((point) => point.toArray());
}

/** No arbitrary source code: each spine maps to a fixed, bounded curve evaluator. */
export function sampleSpine({ curve, points }: FormSpine): Point[] {
  const [a, b, c, d] = points;
  if (curve === "polyline") return points;
  if (curve === "arc") return c && points.length === 3 ? arcPoints(a, c, bulgeThrough(a, c, b), STEPS) : [];
  if (curve === "bezier")
    return d && points.length === 4 ? sampleCurve(new T.CubicBezierCurve(vector(a), vector(b), vector(c), vector(d))) : [];
  if (curve === "spline")
    return points.length >= 3 ? sampleCurve(new T.SplineCurve(points.map(vector))) : [];
  if (!c || points.length !== 3) return [];
  const rx = lengthBetween(a, b), ry = lengthBetween(a, c);
  const rotation = Math.atan2(b[1] - a[1], b[0] - a[0]);
  if (rx < 1e-6 || ry < 1e-6) return [];
  return sampleCurve(new T.EllipseCurve(a[0], a[1], rx, ry, 0, Math.PI * 2, false, rotation));
}

export function measurePath(points: Point[]) {
  const stations = [0];
  for (let i = 1; i < points.length; i++) stations.push(stations[i - 1] + lengthBetween(points[i - 1], points[i]));
  const length = stations.at(-1) ?? 0;
  const closed = points.length > 2 && lengthBetween(points[0], points.at(-1)!) < 1e-6;
  return {
    length, stations, closed,
    frame(station: number) {
      const i = Math.min(points.length - 2, Math.max(0, stations.findIndex((d) => d >= station) - 1));
      const span = stations[i + 1] - stations[i];
      const t = span ? (station - stations[i]) / span : 0;
      const [a, b] = [points[i], points[i + 1]];
      return { point: [mix(a[0], b[0], t), mix(a[1], b[1], t)] as Point, angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
    },
  };
}

const point3 = (xyz: Vertex) => new T.Vector3(...xyz);

/** Preserve profile creases. Subdivide twisted loft panels as ruled surfaces using their exact boundary edges. */
function surface(rings: Vertex[][], closed: boolean, textureTile: number, loft = false) {
  const rows = rings.map((ring) => ring.map(point3));
  const n = rows[0].length;
  const vertices: number[] = [], indices: number[] = [], uvs: number[] = [];
  const tile = Math.max(textureTile, 1e-6);
  const center = (row: T.Vector3[]) => row.reduce((sum, p) => sum.add(p), new T.Vector3()).multiplyScalar(1 / n);
  const centerline = rows.map(center);
  const ringNormal = (row: T.Vector3[]) => {
    const origin = row[0];
    return row.slice(1, -1).reduce((sum, p, i) =>
      sum.add(p.clone().sub(origin).cross(row[i + 2].clone().sub(origin))), new T.Vector3());
  };
  const forward = centerline[1].clone().sub(centerline[0]);
  const reverse = ringNormal(rows[0]).dot(forward) > 0;
  const add = (position: T.Vector3, u: number, v: number) => {
    const index = vertices.length / 3;
    vertices.push(position.x, position.y, position.z);
    uvs.push(u / tile, v / tile);
    return index;
  };
  const triangle = (a: number, b: number, c: number, flip = reverse) => indices.push(a, flip ? c : b, flip ? b : c);
  const grid = (start: number, width: number, xCount: number, yCount: number) => {
    for (let y = 0; y < yCount; y++) for (let x = 0; x < xCount; x++) {
      const a = start + y * width + x, b = a + width;
      triangle(a, b, b + 1);
      triangle(a, b + 1, a + 1);
    }
  };
  const chain = closed ? [...rows, rows[0]] : rows;
  let maxTwist = 0;
  if (loft) for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < n; i++) {
    const k = (i + 1) % n;
    const [a, b, c, d] = [rows[j][i], rows[j][k], rows[j + 1][i], rows[j + 1][k]];
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    maxTwist = Math.max(maxTwist, Math.abs(d.clone().sub(a).dot(normal)));
  }
  // Use the same subdivision at adjoining edges so they meet with identical samples.
  const steps = Math.min(12, Math.max(1, Math.ceil(Math.sqrt(maxTwist / 0.02))));
  const distance = [0];
  for (let j = 1; j < chain.length; j++) {
    distance.push(distance[j - 1] + centerline[(j - 1) % rows.length].distanceTo(centerline[j % rows.length]));
  }
  for (let edge = 0; edge < n; edge++) {
    const next = (edge + 1) % n;
    if (!loft) {
      const start = vertices.length / 3;
      for (const [j, row] of chain.entries()) {
        add(row[edge], distance[j], 0);
        add(row[next], distance[j], row[edge].distanceTo(row[next]));
      }
      grid(start, 2, 1, chain.length - 1);
      continue;
    }
    let vOrigin = 0;
    for (let j = 0; j + 1 < rows.length; j++) {
      const [a, b, c, d] = [rows[j][edge], rows[j][next], rows[j + 1][edge], rows[j + 1][next]];
      const start = vertices.length / 3;
      for (let y = 0; y <= steps; y++) {
        const t = y / steps;
        const left = a.clone().lerp(c, t), right = b.clone().lerp(d, t);
        const width = left.distanceTo(right);
        for (let x = 0; x <= steps; x++) {
          const s = x / steps;
          add(left.clone().lerp(right, s), s * width, vOrigin + t * a.distanceTo(c));
        }
      }
      grid(start, steps + 1, steps, steps);
      vOrigin += a.distanceTo(c);
    }
  }
  if (!closed) for (const end of [0, rows.length - 1]) {
    const row = rows[end], normal = ringNormal(row).normalize();
    const tangent = row[1].clone().sub(row[0]).normalize();
    const bitangent = normal.clone().cross(tangent);
    const plane = row.map((p) => new T.Vector2(p.dot(tangent), p.dot(bitangent)));
    const start = vertices.length / 3;
    row.forEach((point, i) => add(point, plane[i].x, plane[i].y));
    const inward = centerline[end === 0 ? 1 : end - 1].clone().sub(centerline[end]);
    for (const [a, b, c] of T.ShapeUtils.triangulateShape(plane, [])) {
      const face = row[b].clone().sub(row[a]).cross(row[c].clone().sub(row[a]));
      triangle(start + a, start + b, start + c, face.dot(inward) > 0);
    }
  }
  const mesh = new T.BufferGeometry();
  mesh.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  mesh.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}

/** Repeated rectangular sections keep all architectural elements tied to one editable spine. */
export function buildFormMesh(form: Form, material: T.Material, textureTile = 1): T.Group {
  const object = new T.Group();
  object.name = form.label;
  function add(geometry: T.BufferGeometry, position?: Vertex, angle = 0) {
    const mesh = new T.Mesh(geometry, material);
    if (position) mesh.position.set(...position);
    mesh.rotation.y = angle;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData = { kind: form.role, id: form.id, sectionSolid: form.kind !== "revolve" || form.angle === 360 };
    object.add(mesh);
  }
  if (form.kind === "revolve") {
    const radians = form.angle * Math.PI / 180;
    const radius = Math.max(...form.profile.map(([r]) => r));
    const tolerance = 0.003;
    const stepAngle = radius > tolerance ? 2 * Math.acos(1 - tolerance / radius) : radians / 12;
    const steps = Math.max(12, Math.min(MAX_CURVE_STEPS, Math.ceil(radians / stepAngle)));
    add(new T.LatheGeometry(form.profile.map(vector), steps, 0, radians), [form.center[0], form.base, -form.center[1]]);
    return object;
  }
  if (form.kind === "loft") {
    add(surface(form.profiles.map(({ elevation, outline }) =>
      outline.map(([x, y]): Vertex => [x, form.base + elevation, -y])), false, textureTile, true));
    return object;
  }
  const points = sampleSpine(form.spine);
  const path = measurePath(points);
  if (points.length < 2 || path.length < 1e-6) return object;
  const last = points.length - 1;
  const rings = points.slice(0, path.closed ? -1 : undefined).map(([x, y], i): Vertex[] => {
    const before = points[i ? i - 1 : path.closed ? last - 1 : i];
    const after = points[Math.min(i + 1, last)];
    const angle = Math.atan2(after[1] - before[1], after[0] - before[0]);
    const t = path.stations[i] / path.length;
    const width = mix(form.width, form.endWidth ?? form.width, t) / 2;
    const high = mix(form.height, form.endHeight ?? form.height, t);
    const u = -Math.sin(angle) * width, v = Math.cos(angle) * width;
    return [[x - u, form.base, -y + v], [x + u, form.base, -y - v], [x + u, form.base + high, -y - v], [x - u, form.base + high, -y + v]];
  });
  if (!form.repeat) {
    add(surface(rings, path.closed, textureTile));
    return object;
  }
  const count = Math.min(128, Math.max(1, Math.ceil(path.length / form.repeat)));
  for (let i = 0; i <= count - Number(path.closed); i++) {
    const t = i / count;
    const { point, angle } = path.frame(t * path.length);
    const width = mix(form.width, form.endWidth ?? form.width, t);
    const height = mix(form.height, form.endHeight ?? form.height, t);
    const depth = Math.min(0.10, path.length / count * 0.6);
    add(new T.BoxGeometry(depth, height, width), [point[0], form.base + height / 2, -point[1]], angle);
  }
  return object;
}
