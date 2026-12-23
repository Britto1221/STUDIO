import * as T from "three";
import type { Form, FormSpine } from "./form-schema";
import { arcPoints, bulgeThrough } from "@/lib/vision/layout-schema";
import { ruledSurface as surface } from "./ruled-surface";
import { loftSections } from "./loft-sections";
import { buildComponentMeshes, type ComponentSlot } from "./components";
import { scaleUv } from "./pbr";
import { clipBufferGeometry, type ClipPlane } from "./clip";
import { polygonArea } from "./validate";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Point = [number, number];
type Vertex = [number, number, number];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const lengthBetween = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const vector = ([x, y]: Point) => new T.Vector2(x, y);
const MAX_CURVE_STEPS = 192;

function sampleCurve(curve: T.Curve<T.Vector2>): Point[] {
  const points = [curve.getPoint(0).toArray()];
  const subdivide = (a: T.Vector2, b: T.Vector2, lo: number, hi: number, depth: number) => {
    const mid = (lo + hi) / 2;
    const p = curve.getPoint(mid);
    const deviates = (t: number, point: T.Vector2) => a.clone().lerp(b, t).distanceToSquared(point) > 0.003 ** 2;
    if (depth < 5 && (deviates(0.5, p) || deviates(0.25, curve.getPoint((3 * lo + hi) / 4))
      || deviates(0.75, curve.getPoint((lo + 3 * hi) / 4)))) {
      subdivide(a, p, lo, mid, depth + 1);
      subdivide(p, b, mid, hi, depth + 1);
    } else points.push(b.toArray());
  };
  const spans = curve instanceof T.SplineCurve ? curve.points.length - 1 : 8;
  for (let i = 0; i < spans; i++) {
    subdivide(curve.getPoint(i / spans), curve.getPoint((i + 1) / spans), i / spans, (i + 1) / spans, 0);
  }
  return points;
}

/** No arbitrary source code: each spine maps to a fixed, bounded curve evaluator. */
export function sampleSpine({ curve, points }: FormSpine): Point[] {
  const [a, b, c, d] = points;
  if (curve === "polyline") return points;
  if (curve === "arc") {
    if (!c || points.length !== 3) return [];
    const bulge = bulgeThrough(a, c, b), sagitta = Math.abs(bulge);
    if (sagitta < 1e-8) return [a, c];
    const half = lengthBetween(a, c) / 2;
    const radius = (half ** 2 + sagitta ** 2) / (2 * sagitta);
    const sweep = 4 * Math.atan2(sagitta, half);
    const step = 2 * Math.acos(Math.max(-1, 1 - 0.003 / radius));
    return arcPoints(a, c, bulge, Math.min(MAX_CURVE_STEPS, Math.max(8, Math.ceil(sweep / step))));
  }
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

/** Counter-clockwise polygon inset/offset using edge bisectors, clamped to avoid inversion on tight polygons. */
function insetRing(ring: Point[], distance: number): Point[] {
  const ccw = polygonArea(ring) < 0 ? [...ring].reverse() : ring;
  const n = ccw.length;
  const lines = ccw.map((a, i) => {
    const b = ccw[(i + 1) % n];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l;
    return { a: [a[0] + nx * distance, a[1] + ny * distance] as Point, d: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] as Point };
  });
  const shifted = lines.map((line, i) => {
    const prev = lines[(i + n - 1) % n];
    const cross = prev.d[0] * line.d[1] - prev.d[1] * line.d[0];
    if (Math.abs(cross) < 1e-9) return line.a;
    const t = ((line.a[0] - prev.a[0]) * line.d[1] - (line.a[1] - prev.a[1]) * line.d[0]) / cross;
    return [prev.a[0] + prev.d[0] * t, prev.a[1] + prev.d[1] * t] as Point;
  });
  return polygonArea(ring) < 0 ? shifted.reverse() : shifted;
}

/** Build an open or closed shell from outer & inner vertex rings (same topology). */
function shellGeometry(outerRings: Vertex[][], innerRings: Vertex[][], closedSpine: boolean, openEnds: boolean, tile: number): T.BufferGeometry {
  const outer = surface(outerRings, closedSpine, tile, false);
  const inner = surface(innerRings.map((r) => [...r].reverse()), closedSpine, tile, false);
  const parts: T.BufferGeometry[] = [outer, inner];
  if (!closedSpine && !openEnds) {
    // Cap the start and end rims between outer and inner rings.
    const pos: number[] = [], uvs: number[] = [];
    for (const end of [0, outerRings.length - 1]) {
      const o = outerRings[end], iRing = innerRings[end];
      const n = o.length;
      const flip = end === 0;
      for (let k = 0; k < n; k++) {
        const nk = (k + 1) % n;
        const p0 = o[k], p1 = o[nk], p2 = iRing[nk], p3 = iRing[k];
        const tris = flip ? [p0, p2, p1, p0, p3, p2] : [p0, p1, p2, p0, p2, p3];
        for (const v of tris) { pos.push(...v); uvs.push(v[0] / tile, (v[1] + v[2]) / tile); }
      }
    }
    const rim = new T.BufferGeometry();
    rim.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    rim.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    rim.computeVertexNormals();
    parts.push(rim);
  }
  const nonIndexed = parts.map((g) => g.index ? g.toNonIndexed() : g);
  const merged = mergeGeometries(nonIndexed, false);
  for (const g of parts) g.dispose();
  for (const g of nonIndexed) g.dispose();
  return merged ?? new T.BufferGeometry();
}

/** Convert plan-space clip planes [nx, ny, nz, offset] into scene-space [x, y, z] relative to base. */
function sceneClipPlanes(planes: NonNullable<Form["clip"]>, base: number): ClipPlane[] {
  return planes.map(({ normal: [nx, ny, nz], offset }) => ({
    normal: [nx, nz, -ny],
    offset: offset + nz * base,
  }));
}

/** Build a solid or hollow extrusion with optional holes, taper, twist, and bevel. */
function buildExtrudeGeometry(form: Extract<Form, { kind: "extrude" }>, textureTile: number): T.BufferGeometry {
  const { outline, holes = [], height, taper = 1, twist = 0, thickness, bevel = 0 } = form;
  if (thickness !== undefined) {
    const steps = Math.max(1, form.steps ?? (Math.abs(twist) > 1 ? Math.min(48, Math.ceil(Math.abs(twist) / 6)) : 1));
    const cx = outline.reduce((s, p) => s + p[0], 0) / outline.length;
    const cy = outline.reduce((s, p) => s + p[1], 0) / outline.length;
    const innerBase = insetRing(outline, -thickness);
    const outerRings: Vertex[][] = [];
    const innerRings: Vertex[][] = [];
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const scale = mix(1, taper, t);
      const rad = (twist * t * Math.PI) / 180;
      const c = Math.cos(rad), sn = Math.sin(rad);
      const transform = ([x, y]: Point): Vertex => {
        const dx = (x - cx) * scale, dy = (y - cy) * scale;
        return [cx + dx * c - dy * sn, form.base + t * height, -(cy + dx * sn + dy * c)];
      };
      outerRings.push(outline.map(transform));
      innerRings.push(innerBase.map(transform));
    }
    return shellGeometry(outerRings, innerRings, false, false, textureTile);
  }
  if (Math.abs(taper - 1) < 1e-6 && Math.abs(twist) < 1e-6 && bevel === 0) {
    const shape = new T.Shape(outline.map(vector));
    shape.holes = holes.map((ring) => new T.Path(ring.map(vector)));
    const geo = scaleUv(new T.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false }), textureTile);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, form.base, 0);
    return geo;
  }
  const steps = Math.max(1, form.steps ?? (Math.abs(twist) > 1 ? Math.min(48, Math.ceil(Math.abs(twist) / 6)) : 1));
  const cx = outline.reduce((s, p) => s + p[0], 0) / outline.length;
  const cy = outline.reduce((s, p) => s + p[1], 0) / outline.length;
  const rings: Vertex[][] = [];
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const bevelScale = bevel > 0 && (s === 0 || s === steps) ? Math.max(0.5, 1 - bevel * 0.05) : 1;
    const scale = mix(1, taper, t) * bevelScale;
    const rad = (twist * t * Math.PI) / 180;
    const c = Math.cos(rad), sn = Math.sin(rad);
    rings.push(outline.map(([x, y]): Vertex => {
      const dx = (x - cx) * scale, dy = (y - cy) * scale;
      return [cx + dx * c - dy * sn, form.base + t * height, -(cy + dx * sn + dy * c)];
    }));
  }
  return surface(rings, false, textureTile, true);
}

/** Repeated rectangular or custom-section sweeps, lofts, extrusions, revolutions, and indexed meshes. */
export function buildFormMesh(form: Form, material: T.Material, textureTile = 1,
  slots?: (slot: ComponentSlot) => T.Material, detail = 0, chairs?: Map<string, T.BufferGeometry>): T.Group {
  const articulate = detail >= 3;
  if (form.kind === "component") {
    const group = buildComponentMeshes(form.component, { center: form.center, base: form.base, rotation: form.rotation },
      (slot) => slots?.(slot) ?? material, textureTile, form.id, form.role, detail, chairs);
    group.name = form.label;
    if (form.component.type === "landscape" && form.instances?.length) {
      const instances = form.instances;
      const ids = instances.map(({ id }) => id);
      group.rotation.y = 0;
      const matrix = new T.Matrix4(), rotation = new T.Quaternion();
      const position = new T.Vector3(), scale = new T.Vector3(), up = new T.Vector3(0, 1, 0);
      for (const child of [...group.children]) {
        if (!(child instanceof T.Mesh)) continue;
        const batch = new T.InstancedMesh(child.geometry, child.material, instances.length);
        for (const [index, entry] of instances.entries()) {
          position.set(entry.at[0], entry.at[2], -entry.at[1]);
          rotation.setFromAxisAngle(up, T.MathUtils.degToRad(form.rotation + (entry.rotation ?? 0)));
          scale.setScalar(entry.scale ?? 1);
          batch.setMatrixAt(index, matrix.compose(position, rotation, scale));
        }
        batch.computeBoundingBox();
        batch.computeBoundingSphere();
        batch.castShadow = child.castShadow;
        batch.receiveShadow = child.receiveShadow;
        batch.userData = { ...child.userData, instanceIds: ids };
        group.remove(child);
        group.add(batch);
      }
    }
    return group;
  }
  const object = new T.Group();
  object.name = form.label;
  const clipPlanes = form.clip?.length ? sceneClipPlanes(form.clip, form.base) : null;
  const prototypes: { geometry: T.BufferGeometry; material: T.Material; extra: Record<string, unknown> }[] = [];

  function add(geometry: T.BufferGeometry, position?: Vertex, angle = 0, overrideMaterial?: T.Material, extra: Record<string, unknown> = {}) {
    const geo = clipPlanes ? clipBufferGeometry(geometry, clipPlanes) : geometry;
    if (form.instances?.length) {
      if (position || angle) {
        if (angle) geo.rotateY(angle);
        if (position) geo.translate(...position);
      }
      prototypes.push({ geometry: geo, material: overrideMaterial ?? material, extra });
      return;
    }
    const mesh = new T.Mesh(geo, overrideMaterial ?? material);
    if (position) mesh.position.set(...position);
    mesh.rotation.y = angle;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData = {
      kind: form.role, id: form.id,
      sectionSolid: form.kind !== "revolve" || form.angle === 360 || form.thickness !== undefined,
      ...extra,
    };
    object.add(mesh);
  }

  function flushInstances() {
    if (!form.instances?.length || !prototypes.length) return;
    const count = form.instances.length;
    const instanceIds = form.instances.map((item) => item.id);
    const matrix = new T.Matrix4();
    const quat = new T.Quaternion();
    const pos = new T.Vector3();
    const scl = new T.Vector3();
    const up = new T.Vector3(0, 1, 0);
    for (const proto of prototypes) {
      const geo = proto.geometry;
      if (form.base) geo.translate(0, -form.base, 0);
      const inst = new T.InstancedMesh(geo, proto.material, count);
      for (const [index, entry] of form.instances.entries()) {
        pos.set(entry.at[0], form.base + entry.at[2], -entry.at[1]);
        quat.setFromAxisAngle(up, T.MathUtils.degToRad(entry.rotation ?? 0));
        const k = entry.scale ?? 1;
        scl.set(k, k, k);
        matrix.compose(pos, quat, scl);
        inst.setMatrixAt(index, matrix);
      }
      inst.computeBoundingBox();
      inst.computeBoundingSphere();
      inst.castShadow = inst.receiveShadow = true;
      inst.userData = {
        kind: form.role, id: form.id, instanceIds,
        sectionSolid: form.kind !== "revolve" || form.angle === 360 || form.thickness !== undefined,
        ...proto.extra,
      };
      object.add(inst);
    }
  }

  /** Thin square members along polylines, merged into one mesh of the form's accent material. */
  function addStruts(lines: Vertex[][], width: number, lod = 3) {
    const pieces: T.BufferGeometry[] = [];
    const up = new T.Vector3(0, 1, 0);
    members: for (const line of lines) for (let i = 0; i + 1 < line.length; i++) {
      if (pieces.length >= 6000) break members;
      const a = new T.Vector3(...line[i]), b = new T.Vector3(...line[i + 1]);
      const length = a.distanceTo(b);
      if (length < 1e-4) continue;
      const strut = new T.BoxGeometry(width, length + width * 0.6, width);
      strut.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize()));
      strut.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      pieces.push(strut);
    }
    if (!pieces.length) return;
    const merged = mergeGeometries(pieces, false);
    for (const p of pieces) p.dispose();
    if (!merged) return;
    add(merged, undefined, 0, slots?.("accent") ?? material, { section: false, lod });
  }

  if (form.kind === "mesh") {
    const pos: number[] = [];
    const uvs: number[] = [];
    for (const [index, [x, y, z]] of form.vertices.entries()) {
      pos.push(x, form.base + z, -y);
      uvs.push(...(form.uvs?.[index] ?? [x / textureTile, (y + z) / textureTile]));
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    geo.setIndex(form.indices);
    if (form.normals) geo.setAttribute("normal", new T.Float32BufferAttribute(form.normals.flatMap(([x, y, z]) => [x, z, -y]), 3));
    else geo.computeVertexNormals();
    const mat = form.doubleSided ? material.clone() : material;
    if (form.doubleSided) mat.side = T.DoubleSide;
    add(geo, undefined, 0, mat, { editability: "custom-mesh", sourceProgram: form.sourceProgram });
    flushInstances();
    return object;
  }

  if (form.kind === "extrude") {
    add(buildExtrudeGeometry(form, textureTile));
    flushInstances();
    return object;
  }

  if (form.kind === "revolve") {
    const start = ((form.startAngle ?? 0) * Math.PI) / 180;
    const radians = (form.angle * Math.PI) / 180;
    const radius = Math.max(...form.profile.map(([r]) => r));
    const tolerance = 0.003;
    const stepAngle = radius > tolerance ? 2 * Math.acos(1 - tolerance / radius) : radians / 12;
    const steps = Math.max(12, Math.min(MAX_CURVE_STEPS, Math.ceil(radians / stepAngle)));
    if (form.thickness !== undefined) {
      const outer = form.profile.map(([r, y]) => [r, y] as Point);
      const inner = form.profile.map(([r, y]) => [Math.max(0, r - form.thickness!), y] as Point);
      const outerRings: Vertex[][] = [];
      const innerRings: Vertex[][] = [];
      for (let k = 0; k <= steps; k++) {
        const a = start + (radians * k) / steps;
        const s = Math.sin(a), c = Math.cos(a);
        outerRings.push(outer.map(([r, y]): Vertex => [form.center[0] + r * s, form.base + y, -form.center[1] + r * c]));
        innerRings.push(inner.map(([r, y]): Vertex => [form.center[0] + r * s, form.base + y, -form.center[1] + r * c]));
      }
      add(shellGeometry(outerRings, innerRings, form.angle === 360, false, textureTile));
    } else {
      add(new T.LatheGeometry(form.profile.map(vector), steps, start, radians), [form.center[0], form.base, -form.center[1]]);
    }
    if (articulate) {
      const lines: Vertex[][] = [];
      const reach = Math.max(...form.profile.map(([r]) => r));
      const memberWidth = Math.max(0.12, reach * 0.012);
      const at = ([r, y]: Point, a: number): Vertex => {
        const rad = r + memberWidth * 0.35;
        return [form.center[0] + rad * Math.sin(a), form.base + y, -form.center[1] + rad * Math.cos(a)];
      };
      const ribs = Math.max(6, Math.min(72, Math.round((radians * reach) / 2.6)));
      for (let k = 0; k <= ribs - Number(form.angle === 360); k++) lines.push(form.profile.map((p) => at(p, start + (radians * k) / ribs)));
      const top = Math.max(...form.profile.map(([, y]) => y)), bottom = Math.min(...form.profile.map(([, y]) => y));
      for (let y = bottom + 3; y < top - 0.5; y += 3) {
        const i = form.profile.findIndex(([, py], j) => j > 0 && (form.profile[j - 1][1] - y) * (py - y) <= 0);
        if (i < 1) continue;
        const [r0, y0] = form.profile[i - 1], [r1, y1] = form.profile[i];
        const r = y1 === y0 ? r1 : r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
        lines.push(Array.from({ length: Math.max(8, Math.ceil(ribs * 2)) + 1 }, (_, k) => at([r, y], start + (radians * k) / Math.max(8, Math.ceil(ribs * 2)))));
      }
      addStruts(lines, memberWidth);
    }
    flushInstances();
    return object;
  }

  if (form.kind === "loft") {
    const smooth = form.smooth ? loftSections(form.profiles) : undefined;
    const sections = smooth?.rows ?? form.profiles;
    if (form.thickness !== undefined) {
      const outerRings = sections.map(({ elevation, outline }) => outline.map(([x, y]): Vertex => [x, form.base + elevation, -y]));
      const innerRings = sections.map(({ elevation, outline }) =>
        insetRing(outline, -form.thickness!).map(([x, y]): Vertex => [x, form.base + elevation, -y]));
      add(shellGeometry(outerRings, innerRings, false, Boolean(form.openEnds), textureTile));
    } else {
      add(surface(sections.map(({ elevation, outline }) =>
        outline.map(([x, y]): Vertex => [x, form.base + elevation, -y])), false, textureTile, !form.openEnds, smooth?.creases));
    }
    const curtainWall = material.userData.surface === "curtain-wall";
    const expressedFrame = articulate && (form.role === "shell" || material.userData.surface === "glass");
    if ((expressedFrame || (curtainWall && detail >= 2)) && form.profiles.every(({ outline }) => outline.length === form.profiles[0].outline.length)) {
      const profiles = form.profiles, n = profiles[0].outline.length;
      const centre = (outline: Point[]): Point => [outline.reduce((s, p) => s + p[0], 0) / outline.length, outline.reduce((s, p) => s + p[1], 0) / outline.length];
      const proud = (outline: Point[], d: number) => {
        const [cx, cy] = centre(outline);
        return outline.map(([x, y]): Point => { const l = Math.hypot(x - cx, y - cy) || 1; return [x + ((x - cx) / l) * d, y + ((y - cy) / l) * d]; });
      };
      const ringAt = (elevation: number): Point[] => {
        const k = Math.max(0, sections.findIndex((p, i) => i > 0 && p.elevation >= elevation) - 1);
        const a = sections[k], b = sections[k + 1];
        const t = b.elevation === a.elevation ? 0 : (elevation - a.elevation) / (b.elevation - a.elevation);
        return a.outline.map(([x, y], i): Point => [mix(x, b.outline[i][0], t), mix(y, b.outline[i][1], t)]);
      };
      const lines: Vertex[][] = [];
      const low = profiles[0].elevation, high = profiles.at(-1)!.elevation;
      const inset = Math.min(0.1, (high - low) / 4);
      const innerElevation = (elevation: number) => Math.min(Math.max(elevation, low + inset), high - inset);
      const storey = Math.max(high - low > 20 ? 3.6 : 3, (high - low) / 80);
      for (let e = low; e <= high + 1e-6; e += storey) {
        const at = innerElevation(e);
        const ring = proud(ringAt(at), curtainWall ? 0.12 : 0.06);
        lines.push([...ring, ring[0]].map(([x, y]): Vertex => [x, form.base + at, -y]));
      }
      const perimeter = profiles[0].outline.reduce((s, p, i, all) => s + lengthBetween(p, all[(i + 1) % n]), 0);
      const baySpacing = curtainWall ? Math.max(2.3, perimeter / 112) : Math.max(3, perimeter / 64);
      const fine: Vertex[][] = [];
      const mullionSections = [...new Set(sections.map(({ elevation }) => innerElevation(elevation)))]
        .map((elevation) => ({ elevation, outline: proud(ringAt(elevation), curtainWall ? 0.12 : 0.06) }));
      for (let i = 0; i < n; i++) {
        const edge = lengthBetween(profiles[0].outline[i], profiles[0].outline[(i + 1) % n]);
        const parts = Math.max(1, Math.round(edge / baySpacing));
        const mullion = (t: number) => mullionSections.map(({ elevation, outline }) => {
          const a = outline[i], b = outline[(i + 1) % n];
          return [mix(a[0], b[0], t), form.base + elevation, -mix(a[1], b[1], t)] as Vertex;
        });
        for (let s = 0; s < parts; s++) {
          lines.push(mullion(s / parts));
          if (edge / parts >= 2.4) fine.push(mullion((s + 0.5) / parts));
        }
      }
      addStruts(lines, curtainWall ? 0.23 : 0.12, curtainWall ? 2 : 3);
      if (detail >= 4) addStruts(fine, 0.07, 4);
    }
    flushInstances();
    return object;
  }

  // Sweep (2D or 3D spine, optional custom cross-section, optional twist).
  const points = sampleSpine(form.spine);
  const path = measurePath(points);
  if (points.length < 2 || path.length < 1e-6) return object;
  const elevations = form.elevations;
  const elevationAt = (t: number) => {
    if (!elevations?.length) return 0;
    const scaled = t * (elevations.length - 1);
    const i = Math.min(elevations.length - 2, Math.max(0, Math.floor(scaled)));
    return mix(elevations[i], elevations[i + 1], scaled - i);
  };
  const last = points.length - 1;
  const sectionProfile: Point[] = form.section ?? [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]];
  const rings = points.slice(0, path.closed ? -1 : undefined).map(([x, y], i): Vertex[] => {
    const before = points[i ? i - 1 : path.closed ? last - 1 : i];
    const after = points[Math.min(i + 1, last)];
    const incoming = vector([x - before[0], y - before[1]]).normalize();
    const outgoing = vector([after[0] - x, after[1] - y]).normalize();
    const tangent = incoming.clone().add(outgoing).normalize();
    const angle = Math.atan2(tangent.y, tangent.x);
    const t = path.stations[i] / path.length;
    const zOffset = elevationAt(t);
    const miter = form.spine.curve === "polyline" && !form.twist && (path.closed || (i > 0 && i < last))
      ? 1 / Math.max(0.5, tangent.dot(incoming)) : 1;
    const width = miter * mix(form.width, form.endWidth ?? form.width, t);
    const high = mix(form.height, form.endHeight ?? form.height, t);
    const twistRad = ((form.twist ?? 0) * t * Math.PI) / 180;
    const ct = Math.cos(twistRad), st = Math.sin(twistRad);
    const nx = -Math.sin(angle), ny = Math.cos(angle);
    return sectionProfile.map(([su, sv]): Vertex => {
      const localAcross = su * width;
      const localUp = sv * high;
      const across = localAcross * ct - localUp * st;
      const up = localAcross * st + localUp * ct;
      return [x + nx * across, form.base + zOffset + up, -(y + ny * across)];
    });
  });

  if (!form.repeat) {
    const folds = form.spine.curve === "polyline" ? new Set(rings.slice(1, path.closed ? undefined : -1).map((_, i) => i + 1)) : undefined;
    add(surface(rings, path.closed, textureTile, false, folds));
    if (articulate && form.role !== "rail" && form.role !== "truss") {
      let lastStation = -Infinity;
      const frames = rings.filter((_, i) => {
        if (path.stations[i] - lastStation < 2) return false;
        lastStation = path.stations[i];
        return true;
      });
      addStruts(frames.map((ring) => [...ring, ring[0]]), Math.max(0.1, Math.min(form.width, form.height) * 0.03));
    }
    flushInstances();
    return object;
  }

  const count = Math.min(128, Math.max(1, Math.ceil(path.length / form.repeat)));
  for (let i = 0; i <= count - Number(path.closed); i++) {
    const t = i / count;
    const { point, angle } = path.frame(t * path.length);
    const zOffset = elevationAt(t);
    const width = mix(form.width, form.endWidth ?? form.width, t);
    const height = mix(form.height, form.endHeight ?? form.height, t);
    const depth = Math.min(0.10, (path.length / count) * 0.6);
    add(new T.BoxGeometry(depth, height, width), [point[0], form.base + zOffset + height / 2, -point[1]], angle);
  }
  flushInstances();
  return object;
}
