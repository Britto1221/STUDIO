import type { Geometry } from "@/lib/vision/schemas";
import { METRES_PER } from "./units";
import { wallPath } from "./wall-path";
import { Form as FormSchema } from "./form-schema";
import { seatingCapacity } from "./component-schema";

export type GeometryIssue = { path: string; message: string };
export type GeometryValidation = { ok: boolean; errors: GeometryIssue[]; warnings: GeometryIssue[] };
type P = [number, number];

const EPS = 1e-9;
export const segLength = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]);

export function polygonArea(pts: P[]): number {
  let s = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) s += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  return s / 2;
}

const cross = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
const onSeg = (p: P, a: P, b: P) =>
  Math.min(a[0], b[0]) - EPS <= p[0] && p[0] <= Math.max(a[0], b[0]) + EPS &&
  Math.min(a[1], b[1]) - EPS <= p[1] && p[1] <= Math.max(a[1], b[1]) + EPS;

export function segmentsIntersect(a: P, b: P, c: P, d: P): boolean {
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  if (((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS))) return true;
  return (Math.abs(d1) <= EPS && onSeg(a, c, d)) || (Math.abs(d2) <= EPS && onSeg(b, c, d)) ||
    (Math.abs(d3) <= EPS && onSeg(c, a, b)) || (Math.abs(d4) <= EPS && onSeg(d, a, b));
}

/** True when two non-adjacent edges touch or cross. */
export function isSelfIntersecting(pts: P[]): boolean {
  const n = pts.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (segmentsIntersect(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return true;
    }
  return false;
}

export function pointInPolygon([x, y]: P, pts: P[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function distanceToSegment(p: P, a: P, b: P): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L2 = dx * dx + dy * dy;
  const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

export function segmentInsideRing(a: P, b: P, ring: P[], tolerance: number, holes: P[][] = []): boolean {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const edgesOf = (points: P[]) => points.map((start, i) => [start, points[(i + 1) % points.length]] as const);
  const perimeter = edgesOf(ring);
  const cuts = [0, 1];
  for (const [start, end] of [...perimeter, ...holes.flatMap(edgesOf)]) {
    const ex = end[0] - start[0], ey = end[1] - start[1];
    const denominator = dx * ey - dy * ex;
    if (Math.abs(denominator) <= EPS) continue;
    const sx = start[0] - a[0], sy = start[1] - a[1];
    const along = (sx * ey - sy * ex) / denominator;
    const across = (sx * dy - sy * dx) / denominator;
    if (along > EPS && along < 1 - EPS && across >= -EPS && across <= 1 + EPS) cuts.push(along);
  }
  cuts.sort((left, right) => left - right);
  // Between boundary crossings the segment cannot change sides of the ring.
  const insideAt = (t: number) => {
    const point: P = [a[0] + dx * t, a[1] + dy * t];
    return (pointInPolygon(point, ring) || perimeter.some(([start, end]) => distanceToSegment(point, start, end) <= tolerance)) &&
      holes.every((hole) => !pointInPolygon(point, hole) || edgesOf(hole).some(([start, end]) => distanceToSegment(point, start, end) <= tolerance));
  };
  return insideAt(0) && insideAt(1) && cuts.slice(1).every((end, i) => insideAt((cuts[i] + end) / 2));
}

const distanceToBoundary = (p: P, pts: P[]) =>
  Math.min(...pts.map((a, i) => distanceToSegment(p, a, pts[(i + 1) % pts.length])));

/** Corners of a furniture footprint (x,y = centre, rotation in degrees, counter-clockwise on plan). */
export function furnitureCorners(f: Geometry["furniture"][number]): P[] {
  const t = (f.rotation * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as P[]).map(([u, v]) => {
    const dx = (u * f.w) / 2, dy = (v * f.d) / 2;
    return [f.x + dx * c - dy * s, f.y + dx * s + dy * c];
  });
}

const finite = (...v: number[]) => v.every(Number.isFinite);

export function validateGeometry(g: Geometry): GeometryValidation {
  const errors: GeometryIssue[] = [];
  const warnings: GeometryIssue[] = [];
  const err = (path: string, message: string) => errors.push({ path, message });
  const warn = (path: string, message: string) => warnings.push({ path, message });
  const tol = 0.05 / METRES_PER[g.units]; // 5 cm in plan units

  // Floor
  const floor = g.floor;
  if (floor.length < 3) err("floor", "Floor outline needs at least 3 points.");
  else if (!floor.every((p) => finite(p[0], p[1]))) err("floor", "Floor points must be numbers.");
  else {
    if (Math.abs(polygonArea(floor)) < tol * tol) err("floor", "Floor outline has no area.");
    if (isSelfIntersecting(floor)) err("floor", "Floor outline crosses itself.");
  }
  const floorOk = !errors.some((e) => e.path === "floor");
  const roof = g.roof.outline;
  if (roof && (roof.length < 3 || Math.abs(polygonArea(roof)) < tol * tol || isSelfIntersecting(roof))) {
    err("roof.outline", "Roof outline must be a simple ring with area.");
  }

  // Duplicate ids within each collection
  for (const key of ["walls", "openings", "furniture"] as const) {
    const seen = new Set<string>();
    g[key].forEach((item, i) => {
      if (!item.id.trim()) err(`${key}[${i}].id`, "Id is required.");
      else if (seen.has(item.id)) err(`${key}[${i}].id`, `Duplicate id "${item.id}".`);
      seen.add(item.id);
    });
  }

  const elementIds = new Set<string>([
    ...g.walls.map((item) => item.id), ...g.openings.map((item) => item.id), ...g.furniture.map((item) => item.id),
    ...(g.slabs ?? []).map((item) => item.id), ...(g.stairs ?? []).map((item) => item.id),
    ...(g.pergolas ?? []).map((item) => item.id), ...(g.columns ?? []).map((item) => item.id), ...(g.rooms ?? []).map((item) => item.id),
  ]);
  let seats = 0;
  g.forms?.forEach((form, i) => {
    const path = `forms[${i}]`;
    if (elementIds.has(form.id)) err(`${path}.id`, `Duplicate element id "${form.id}".`);
    elementIds.add(form.id);
    for (const [instIndex, inst] of (form.instances ?? []).entries()) {
      if (elementIds.has(inst.id)) err(`${path}.instances[${instIndex}].id`, `Duplicate element id "${inst.id}".`);
      elementIds.add(inst.id);
    }
    const parsed = FormSchema.safeParse(form);
    if (!parsed.success) for (const issue of parsed.error.issues) err(`${path}.${issue.path.join(".")}`, issue.message);
    if (form.kind === "loft") {
      for (const [index, profile] of form.profiles.entries()) {
        if (isSelfIntersecting(profile.outline)) err(`${path}.profiles[${index}].outline`, "Loft profile crosses itself.");
      }
    } else if (form.kind === "extrude") {
      if (Math.abs(polygonArea(form.outline)) < tol * tol) err(`${path}.outline`, "Extrude outline has no area.");
      if (isSelfIntersecting(form.outline)) err(`${path}.outline`, "Extrude outline crosses itself.");
      for (const [index, hole] of (form.holes ?? []).entries()) {
        if (Math.abs(polygonArea(hole)) < tol * tol || isSelfIntersecting(hole)) {
          err(`${path}.holes[${index}]`, "Extrude hole must be a simple ring with area.");
        } else if (hole.some((p, k) => !pointInPolygon(p, form.outline) || !segmentInsideRing(p, hole[(k + 1) % hole.length], form.outline, EPS))) {
          err(`${path}.holes[${index}]`, "Extrude hole must lie inside the outer outline.");
        }
      }
    } else if (form.kind === "mesh") {
      for (let t = 0; t + 2 < form.indices.length; t += 3) {
        const a = form.vertices[form.indices[t]], b = form.vertices[form.indices[t + 1]], c = form.vertices[form.indices[t + 2]];
        if (!a || !b || !c) continue;
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
        if (cx * cx + cy * cy + cz * cz < 1e-14) {
          warn(`${path}.indices`, "Custom mesh contains a degenerate zero-area triangle.");
          break;
        }
      }
    } else if (form.kind === "component") {
      if (form.component.type === "moulding" && isSelfIntersecting(form.component.outline)) err(`${path}.component.outline`, "Moulding outline crosses itself.");
      if (parsed.success && form.component.type === "seating") seats += seatingCapacity(form.component);
    } else if (form.kind === "revolve" && isSelfIntersecting(form.profile)) {
      err(`${path}.profile`, "Revolve profile crosses itself.");
    } else if (form.kind === "sweep") {
      const points = form.spine.points;
      if (form.spine.curve === "ellipse") {
        const [centre, major, minor] = points;
        if (segLength(centre, major) <= EPS || segLength(centre, minor) <= EPS) err(`${path}.spine`, "Ellipse radii must be greater than zero.");
      } else if (form.spine.curve === "arc" && segLength(points[0], points[2]) <= EPS) {
        err(`${path}.spine`, "An arc needs distinct endpoints.");
      } else if (points.slice(1).every((point, index) => segLength(point, points[index]) <= EPS)) {
        err(`${path}.spine`, "A sweep path must have nonzero length.");
      }
    }
  });
  if (seats > 64000) err("forms", "The model exceeds the interactive geometry budget of 64,000 generated seats.");

  // Assemblies and supports: the hierarchy must name real parents without loops, and forms real assemblies.
  const assemblies = new Map((g.assemblies ?? []).map((item) => [item.id, item]));
  if (assemblies.size !== (g.assemblies ?? []).length) err("assemblies", "Assembly ids must be unique.");
  for (const [id, item] of assemblies) {
    if (item.parentId && !assemblies.has(item.parentId)) err(`assemblies.${id}`, `Assembly ${item.label} is part of a missing assembly.`);
    const seen = new Set([id]);
    for (let parent = item.parentId; parent; parent = assemblies.get(parent)?.parentId) {
      if (seen.has(parent)) { err(`assemblies.${id}`, `The assembly hierarchy loops through ${item.label}.`); break; }
      seen.add(parent);
    }
  }
  const formIds = new Set((g.forms ?? []).map((form) => form.id));
  g.forms?.forEach((form, i) => {
    if (form.assemblyId && !assemblies.has(form.assemblyId)) err(`forms[${i}].assemblyId`, `${form.label} belongs to a missing assembly.`);
    if (form.restsOn === form.id) err(`forms[${i}].restsOn`, `${form.label} cannot rest on itself.`);
    else if (form.restsOn && !formIds.has(form.restsOn)) warn(`forms[${i}].restsOn`, `${form.label} rested on an element that has been removed.`);
  });

  // Walls
  const walls = new Map<string, Geometry["walls"][number]>();
  g.walls.forEach((w, i) => {
    const p = `walls[${i}]`;
    walls.set(w.id, w);
    if (!finite(w.a[0], w.a[1], w.b[0], w.b[1])) return err(p, "Wall endpoints must be numbers.");
    if (segLength(w.a, w.b) <= EPS) err(`${p}.b`, "Wall has zero length.");
    if (!(w.thickness > 0)) err(`${p}.thickness`, "Thickness must be greater than zero.");
    if (!(w.height > 0)) err(`${p}.height`, "Height must be greater than zero.");
    if (w.curveOffset !== undefined) {
      if (!Number.isFinite(w.curveOffset) || Math.abs(w.curveOffset) > segLength(w.a, w.b) / 2 + EPS)
        err(`${p}.curveOffset`, "A wall arc must be at most a semicircle.");
      const { arc } = wallPath(w, g.units);
      if (arc && arc.radius <= w.thickness * METRES_PER[g.units] / 2)
        err(`${p}.thickness`, "Wall thickness exceeds its inside bend radius.");
    }
    // A building has interior walls by design; the floor outline is only its overall footprint.
    if (floorOk && !g.levels?.length) {
      const far = Math.max(w.thickness || 0, tol);
      if (distanceToBoundary(w.a, floor) > far || distanceToBoundary(w.b, floor) > far)
        warn(p, "Wall endpoint is away from the floor outline.");
    }
  });

  // Openings
  g.openings.forEach((o, i) => {
    const p = `openings[${i}]`;
    const w = walls.get(o.wallId);
    if (!w) return err(`${p}.wallId`, "Opening refers to a wall that does not exist.");
    if (!(o.width > 0)) err(`${p}.width`, "Width must be greater than zero.");
    if (!(o.height > 0)) err(`${p}.height`, "Height must be greater than zero.");
    if (o.offset < 0) err(`${p}.offset`, "Offset cannot be negative.");
    if (o.sill < 0) err(`${p}.sill`, "Sill cannot be negative.");
    if (o.kind !== "window" && o.sill !== 0) err(`${p}.sill`, "A doorway must start at floor level.");
    if (o.recess !== undefined && (!Number.isFinite(o.recess) || Math.abs(o.recess) > w.thickness / 2 + EPS)) {
      err(`${p}.recess`, "Opening recess must stay within the wall section.");
    }
    if (o.kind === "passage" && o.assembly && o.assembly !== "open") err(`${p}.assembly`, "A passage must stay open.");
    const L = w.curveOffset ? wallPath(w, g.units).length : segLength(w.a, w.b);
    if (o.offset + o.width > L + EPS) err(`${p}.width`, `Offset + width (${+(o.offset + o.width).toFixed(3)}) exceeds wall length (${+L.toFixed(3)}).`);
    if (o.sill + o.height > w.height + EPS) err(`${p}.height`, `Sill + height (${+(o.sill + o.height).toFixed(3)}) exceeds wall height (${+w.height.toFixed(3)}).`);
  });
  // Overlapping openings on the same wall
  const byWall = new Map<string, { i: number; a: number; b: number }[]>();
  g.openings.forEach((o, i) => byWall.set(o.wallId, [...(byWall.get(o.wallId) ?? []), { i, a: o.offset, b: o.offset + o.width }]));
  for (const list of byWall.values()) {
    list.sort((x, y) => x.a - y.a);
    for (let k = 1; k < list.length; k++)
      if (list[k].a < list[k - 1].b - EPS) err(`openings[${list[k].i}].offset`, "Opening overlaps another opening on the same wall.");
  }

  // Building parts
  g.stairs?.forEach((s, i) => {
    if (!(s.width > 0)) err(`stairs[${i}].width`, "Stair width must be greater than zero.");
    if (!(s.top > s.base)) err(`stairs[${i}].top`, "A stair must rise.");
    const baseSlabs = (g.slabs ?? []).filter((slab) => Math.abs(slab.base - s.base) <= tol && !slab.role);
    const start = s.path[0];
    if (start && baseSlabs.length && !baseSlabs.some((slab) =>
      (pointInPolygon(start, slab.outline) || slab.outline.some((p, k) =>
        distanceToSegment(start, p, slab.outline[(k + 1) % slab.outline.length]) <= tol)) &&
      !(slab.holes ?? []).some((hole) => pointInPolygon(start, hole)))) {
      warn(`stairs[${i}].path`, "Stair start does not meet a base-level slab. Confirm its support or external access.");
    }
  });
  g.slabs?.forEach((s, i) => {
    if (Math.abs(polygonArea(s.outline)) < tol * tol) err(`slabs[${i}].outline`, "Slab outline has no area.");
    if (isSelfIntersecting(s.outline)) err(`slabs[${i}].outline`, "Slab outline crosses itself.");
    for (const [j, hole] of (s.holes ?? []).entries()) {
      const path = `slabs[${i}].holes[${j}]`;
      if (Math.abs(polygonArea(hole)) < tol * tol || isSelfIntersecting(hole)) err(path, "Slab void must be a simple ring with area.");
      if (hole.some((p, k) => !pointInPolygon(p, s.outline) || !segmentInsideRing(p, hole[(k + 1) % hole.length], s.outline, EPS))) err(path, "Slab void must lie inside the slab outline.");
    }
  });

  // Storeys and what stands on them. An element that names a storey must name one that exists.
  const levels = new Map((g.levels ?? []).map((level) => [level.id, level]));
  if (levels.size !== (g.levels?.length ?? 0)) err("levels", "Two storeys share an id.");
  const sorted = [...(g.levels ?? [])].sort((x, y) => x.base - y.base);
  for (let k = 1; k < sorted.length; k++) {
    if (sorted[k].base < sorted[k - 1].base + sorted[k - 1].height - 1e-6) err("levels", `${sorted[k].name} starts inside ${sorted[k - 1].name}.`);
  }
  const onLevel = (path: string, id: string | undefined, base?: number) => {
    if (id === undefined) return;
    const level = levels.get(id);
    if (!level) return err(path, `Unknown storey "${id}".`);
    if (base !== undefined && Math.abs(level.base - base) > 1e-6) err(path, `Stands on ${level.name} but not at its height.`);
  };
  g.walls.forEach((w, i) => onLevel(`walls[${i}].levelId`, w.levelId, w.base ?? 0));
  g.openings.forEach((o, i) => onLevel(`openings[${i}].levelId`, o.levelId));
  g.slabs?.forEach((s, i) => onLevel(`slabs[${i}].levelId`, s.levelId, s.base));
  g.pergolas?.forEach((s, i) => onLevel(`pergolas[${i}].levelId`, s.levelId, s.base));
  g.columns?.forEach((s, i) => onLevel(`columns[${i}].levelId`, s.levelId, s.base));
  g.forms?.forEach((form, i) => onLevel(`forms[${i}].levelId`, form.levelId, form.base));
  g.stairs?.forEach((s, i) => {
    onLevel(`stairs[${i}].fromLevelId`, s.fromLevelId, s.base);
    onLevel(`stairs[${i}].toLevelId`, s.toLevelId, s.top);
  });
  const slabIds = new Set((g.slabs ?? []).map((s) => s.id));
  g.rooms?.forEach((room, i) => {
    onLevel(`rooms[${i}].levelId`, room.levelId);
    if (room.slabId && !slabIds.has(room.slabId)) err(`rooms[${i}].slabId`, `Room ${room.label} refers to a slab that does not exist.`);
    const missing = room.wallIds.filter((id) => !walls.has(id));
    if (missing.length) warn(`rooms[${i}].wallIds`, `Room ${room.label} refers to walls that do not exist: ${missing.slice(0, 3).join(", ")}.`);
  });

  // Furniture
  g.furniture.forEach((f, i) => {
    const p = `furniture[${i}]`;
    if (!(f.w > 0 && f.d > 0 && f.h > 0)) err(p, "Furniture sizes must be greater than zero.");
    else if (floorOk && !furnitureCorners(f).every((c) => pointInPolygon(c, floor)))
      warn(p, `"${f.label || f.id}" extends outside the floor outline.`);
  });

  return { ok: errors.length === 0, errors, warnings };
}
