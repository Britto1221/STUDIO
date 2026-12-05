import * as T from "three";
import type { Form, FormSpine } from "./form-schema";
import { arcPoints, bulgeThrough } from "@/lib/vision/layout-schema";
import { ruledSurface as surface } from "./ruled-surface";
import { buildComponentMeshes, type ComponentSlot } from "./components";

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

/** Repeated rectangular sections keep all architectural elements tied to one editable spine. */
export function buildFormMesh(form: Form, material: T.Material, textureTile = 1,
  slots?: (slot: ComponentSlot) => T.Material): T.Group {
  if (form.kind === "component") {
    const group = buildComponentMeshes(form.component, { center: form.center, base: form.base, rotation: form.rotation },
      (slot) => slots?.(slot) ?? material, textureTile, form.id, form.role);
    group.name = form.label;
    return group;
  }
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
