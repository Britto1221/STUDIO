import * as T from "three";
import type { Form, FormSpine } from "./form-schema";
import { arcPoints, bulgeThrough } from "@/lib/vision/layout-schema";
import { ruledSurface as surface } from "./ruled-surface";
import { buildComponentMeshes, type ComponentSlot } from "./components";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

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
  slots?: (slot: ComponentSlot) => T.Material, detail = 0): T.Group {
  // Members (ribs, rings, mullions, frames) from detail 3; intermediate members only at 4.
  const articulate = detail >= 3;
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
    if (articulate) {
      // Structural expression of a shell: meridian ribs and horizontal rings standing just proud of the surface,
      // with edge arches where a partial revolution is cut open.
      const lines: Vertex[][] = [];
      const reach = Math.max(...form.profile.map(([r]) => r));
      const at = ([r, y]: Point, a: number): Vertex => [form.center[0] + (r + 0.08) * Math.cos(a), form.base + y, -form.center[1] - (r + 0.08) * Math.sin(a)];
      const ribs = Math.max(6, Math.min(72, Math.round(radians * reach / 2.6)));
      for (let k = 0; k <= ribs - Number(form.angle === 360); k++) lines.push(form.profile.map((p) => at(p, radians * k / ribs)));
      const top = Math.max(...form.profile.map(([, y]) => y)), bottom = Math.min(...form.profile.map(([, y]) => y));
      for (let y = bottom + 3; y < top - 0.5; y += 3) {
        const i = form.profile.findIndex(([, py], j) => j > 0 && (form.profile[j - 1][1] - y) * (py - y) <= 0);
        if (i < 1) continue;
        const [r0, y0] = form.profile[i - 1], [r1, y1] = form.profile[i];
        const r = y1 === y0 ? r1 : r0 + (r1 - r0) * (y - y0) / (y1 - y0);
        lines.push(Array.from({ length: Math.max(8, Math.ceil(ribs * 2)) + 1 }, (_, k) => at([r, y], radians * k / Math.max(8, Math.ceil(ribs * 2)))));
      }
      addStruts(lines, Math.max(0.12, reach * 0.012));
    }
    return object;
  }
  if (form.kind === "loft") {
    add(surface(form.profiles.map(({ elevation, outline }) =>
      outline.map(([x, y]): Vertex => [x, form.base + elevation, -y])), false, textureTile, true));
    const expressedFrame = form.role === "shell" || material.userData.surface === "glass";
    if (articulate && expressedFrame && form.profiles.every(({ outline }) => outline.length === form.profiles[0].outline.length)) {
      // Floor rings at storey intervals and mullions along the surface: a curtain wall or gridshell that follows the
      // loft exactly, interpolated as the ruled surface is between its profiles.
      const profiles = form.profiles, n = profiles[0].outline.length;
      const centre = (outline: Point[]): Point => [outline.reduce((s, p) => s + p[0], 0) / outline.length, outline.reduce((s, p) => s + p[1], 0) / outline.length];
      const proud = (outline: Point[], d: number) => {
        const [cx, cy] = centre(outline);
        return outline.map(([x, y]): Point => { const l = Math.hypot(x - cx, y - cy) || 1; return [x + (x - cx) / l * d, y + (y - cy) / l * d]; });
      };
      const ringAt = (elevation: number): Point[] => {
        const k = Math.max(0, profiles.findIndex((p, i) => i > 0 && p.elevation >= elevation) - 1);
        const a = profiles[k], b = profiles[Math.min(k + 1, profiles.length - 1)];
        const t = b.elevation === a.elevation ? 0 : (elevation - a.elevation) / (b.elevation - a.elevation);
        return a.outline.map(([x, y], i): Point => [mix(x, b.outline[i][0], t), mix(y, b.outline[i][1], t)]);
      };
      const lines: Vertex[][] = [];
      const low = profiles[0].elevation, high = profiles.at(-1)!.elevation;
      const storey = high - low > 20 ? 3.6 : 3;
      for (let e = low; e <= high + 1e-6; e += storey) {
        // Kept 0.1 m inside the loft's ends so the articulation never adds height to the form.
        const at = Math.min(Math.max(e, low + 0.1), high - 0.1);
        const ring = proud(ringAt(at), 0.06);
        lines.push([...ring, ring[0]].map(([x, y]): Vertex => [x, form.base + at, -y]));
      }
      // Mullions on a structural module of at least 3 m (one per 64th of the perimeter on large plans): finer
      // spacing on a twisting surface reads as moiré rather than glazing. The intermediate mullions halve the
      // module only at the finest detail, where the camera is close enough to see them as members.
      const perimeter = profiles[0].outline.reduce((s, p, i, all) => s + lengthBetween(p, all[(i + 1) % n]), 0);
      const baySpacing = Math.max(3, perimeter / 64);
      const fine: Vertex[][] = [];
      for (let i = 0; i < n; i++) {
        const edge = lengthBetween(profiles[0].outline[i], profiles[0].outline[(i + 1) % n]);
        const parts = Math.max(1, Math.round(edge / baySpacing));
        const mullion = (t: number) => profiles.map(({ elevation, outline }) => {
          const p = proud(outline, 0.06), a = p[i], b = p[(i + 1) % n];
          return [mix(a[0], b[0], t), form.base + Math.min(Math.max(elevation, low + 0.1), high - 0.1), -mix(a[1], b[1], t)] as Vertex;
        });
        for (let s = 0; s < parts; s++) {
          lines.push(mullion(s / parts));
          if (edge / parts >= 2.4) fine.push(mullion((s + 0.5) / parts));
        }
      }
      addStruts(lines, 0.12);
      if (detail >= 4) addStruts(fine, 0.07, 4);
    }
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
    if (articulate && form.role !== "rail") {
      // Portal frames along a swept canopy or envelope, about every two metres.
      const every = Math.max(1, Math.round(2 / Math.max(1e-6, path.length / Math.max(1, rings.length - 1))));
      addStruts(rings.filter((_, i) => i % every === 0).map((ring) => [...ring, ring[0]]), Math.max(0.1, Math.min(form.width, form.height) * 0.03));
    }
    return object;
  }
  /** Thin square members along polylines, merged into one mesh of the form's accent material. */
  function addStruts(lines: Vertex[][], width: number, lod = 3) {
    const pieces: T.BufferGeometry[] = [];
    const up = new T.Vector3(0, 1, 0);
    for (const line of lines) for (let i = 0; i + 1 < line.length; i++) {
      const a = new T.Vector3(...line[i]), b = new T.Vector3(...line[i + 1]);
      const length = a.distanceTo(b);
      if (length < 1e-4) continue;
      const strut = new T.BoxGeometry(width, length + width * 0.6, width);
      strut.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize()));
      strut.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      pieces.push(strut);
    }
    if (!pieces.length) return;
    const merged = mergeGeometries(pieces.slice(0, 6000), false);
    if (!merged) return;
    const mesh = new T.Mesh(merged, slots?.("accent") ?? material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData = { kind: form.role, id: form.id, section: false, lod };
    object.add(mesh);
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
