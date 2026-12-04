import type { ElementShape, Geometry, SketchModel, SketchSpace } from "@/lib/vision/schemas";
import { DEFAULT_MATERIALS } from "./room";
import { distanceToSegment, polygonArea } from "./validate";

/**
 * Drawing → building geometry, deterministically. The reviewed sketch model is the only input:
 * every wall, slab, stair and opening below comes from an outline the drawing shows (or the student
 * confirmed), placed in one plan frame. Nothing is invented to fill gaps; what cannot be placed is
 * reported instead.
 */

type P = [number, number];
type Provenance = "confirmed" | "observed" | "inferred" | "assumed";

export type BuildingReport = {
  /** Elements left out of the model, with the reason. */
  unplaced: { id: string; label: string; reason: string }[];
  /** Values the model had to assume (heights, thicknesses, scale). */
  assumptions: string[];
  /** Which reference the plan is drawn from, and how the others were placed. */
  placement: string[];
};

export type BuildingResult = { geometry: Geometry; report: BuildingReport } | { geometry: null; report: BuildingReport };

const STAIR = /stair|step|ramp/i;
const PERGOLA = /pergola|canopy|trellis/i;
const OPENING = /door|window|opening|glazing/i;
const COLUMN = /column|pillar|post/i;
const kindOf = (space: SketchSpace) => {
  // A "stair block" or "stair core" is an enclosed room that contains stairs, not a flight.
  const container = /\b(block|core|hall|room|tower|wing)\s*$/i.test(space.label) && !STAIR.test(space.type);
  const text = container ? space.type : `${space.type} ${space.label}`;
  if (STAIR.test(text)) return "stair";
  if (PERGOLA.test(text)) return "pergola";
  if (COLUMN.test(text) && (space.shape.kind === "circle" || space.shape.kind === "ellipse")) return "column";
  if (OPENING.test(space.type) || /^(door|window)\b/i.test(space.label)) return /window|glazing/i.test(text) ? "window" : "door";
  return "space";
};

const provenanceOf = (space: SketchSpace): Provenance =>
  space.provenance === "confirmed" ? "confirmed" : space.provenance === "observed" ? "observed" : "inferred";

/** Rank storey names: ground before first before second…; unnamed is the ground floor. */
export function levelRank(name: string) {
  const n = name.toLowerCase();
  if (!n.trim() || /ground|^gf$|level 0|plinth/.test(n)) return 0;
  if (/basement|lower ground/.test(n)) return -1;
  const words = ["first", "second", "third", "fourth", "fifth"];
  const word = words.findIndex((w) => n.includes(w));
  if (word >= 0) return word + 1;
  const digit = n.match(/(\d+)/);
  return digit ? Number(digit[1]) : 0;
}

/** Outline points of a shape in the source's own plan frame: x across (× aspect), y up, unit = image height. */
export function shapePoints(shape: ElementShape, aspect: number, segments = 32): { points: P[]; closed: boolean } {
  const toPlan = ([x, y]: [number, number]): P => [x * aspect, 1 - y];
  if ((shape.kind === "circle" || shape.kind === "ellipse") && shape.center && shape.radiusX) {
    // radiusX is a fraction of the image width, radiusY of its height.
    const rx = shape.radiusX * aspect;
    const ry = shape.kind === "circle" ? rx : (shape.radiusY ?? shape.radiusX);
    const [cx, cy] = toPlan(shape.center);
    return {
      points: Array.from({ length: segments }, (_, i): P => {
        const t = (i / segments) * Math.PI * 2;
        return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
      }),
      closed: true,
    };
  }
  return { points: shape.points.map(toPlan), closed: shape.kind === "polygon" };
}

const centroid = (points: P[]): P => [
  points.reduce((s, p) => s + p[0], 0) / points.length,
  points.reduce((s, p) => s + p[1], 0) / points.length,
];

/** Least-squares similarity (scale, rotation, translation) taking `from` points onto `to`. */
export function similarity(from: P[], to: P[]): (p: P) => P {
  const [fx, fy] = centroid(from), [tx, ty] = centroid(to);
  let a = 0, b = 0, norm = 0;
  from.forEach(([x, y], i) => {
    const u = x - fx, v = y - fy, s = to[i][0] - tx, t = to[i][1] - ty;
    a += u * s + v * t;
    b += u * t - v * s;
    norm += u * u + v * v;
  });
  const c = norm ? a / norm : 1, d = norm ? b / norm : 0;
  return ([x, y]) => [tx + c * (x - fx) - d * (y - fy), ty + d * (x - fx) + c * (y - fy)];
}

function bounds(points: P[]) {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** Long and short side of a shape's footprint in plan units. */
export function shapeExtent(points: P[]) {
  const b = bounds(points);
  const w = b.x1 - b.x0, h = b.y1 - b.y0;
  return { long: Math.max(w, h), short: Math.min(w, h) };
}

const pathLength = (path: P[]) => path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0);

/** The long axis of a rectangle-like outline, as a two-point centre line, and its short side as width. */
/** Centre line along the long axis of the smallest rectangle around an outline, which may be turned. */
export function centreLine(points: P[]): { path: P[]; width: number } {
  const hull = convexHull(points);
  let best = { area: Infinity, path: [points[0], points[0]] as P[], width: 0 };
  for (let i = 0; i < hull.length; i++) {
    const [ax, ay] = hull[i], [bx, by] = hull[(i + 1) % hull.length];
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 1e-9) continue;
    const u: P = [(bx - ax) / len, (by - ay) / len], v: P = [-u[1], u[0]];
    const us = hull.map(([x, y]) => x * u[0] + y * u[1]), vs = hull.map(([x, y]) => x * v[0] + y * v[1]);
    const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
    const area = (u1 - u0) * (v1 - v0);
    if (area >= best.area) continue;
    const at = (s: number, t: number): P => [s * u[0] + t * v[0], s * u[1] + t * v[1]];
    const [vm, um] = [(v0 + v1) / 2, (u0 + u1) / 2];
    best = u1 - u0 >= v1 - v0
      ? { area, path: [at(u0, vm), at(u1, vm)], width: v1 - v0 }
      : { area, path: [at(um, v0), at(um, v1)], width: u1 - u0 };
  }
  return { path: best.path, width: best.width };
}

export function buildingFromSketch(model: SketchModel, aspects: number[]): BuildingResult {
  const report: BuildingReport = { unplaced: [], assumptions: [], placement: [] };
  const aspect = (source: number) => aspects[source] || 1;
  const viewOf = (source: number) => model.sources.find((s) => s.index === source)?.view ?? "plan";
  const isPlanSource = (source: number) => !/elevation|section|perspective|axonometric|detail|photo/.test(viewOf(source));

  // 1. The plan frame: the plan reference with the most elements.
  const counts = new Map<number, number>();
  for (const space of model.spaces) for (const s of [space.source, ...space.alsoIn]) if (isPlanSource(s)) counts.set(s, (counts.get(s) ?? 0) + 1);
  const base = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (base === undefined) {
    report.unplaced.push(...model.spaces.map((s) => ({ id: s.id, label: s.label, reason: "No plan view among the references." })));
    return { geometry: null, report };
  }
  report.placement.push(`Plan drawn from reference ${base + 1}.`);

  // 2. Place every other plan reference through elements it shares with the base.
  const outlineIn = (space: SketchSpace, source: number) =>
    space.source === source ? space.shape : space.views?.find((v) => v.source === source)?.shape;
  const transforms = new Map<number, (p: P) => P>([[base, (p) => p]]);
  for (const source of counts.keys()) {
    if (source === base) continue;
    const pairs = model.spaces.flatMap((space) => {
      const a = outlineIn(space, source), b = outlineIn(space, base);
      return a && b ? [{ from: shapePoints(a, aspect(source)).points, to: shapePoints(b, aspect(base)).points }] : [];
    });
    if (pairs.length >= 2) {
      transforms.set(source, similarity(pairs.map((p) => centroid(p.from)), pairs.map((p) => centroid(p.to))));
      report.placement.push(`Reference ${source + 1} aligned to the plan through ${pairs.length} shared elements.`);
    } else if (pairs.length === 1) {
      const from = bounds(pairs[0].from), to = bounds(pairs[0].to);
      const k = Math.max(to.x1 - to.x0, to.y1 - to.y0) / Math.max(1e-6, from.x1 - from.x0, from.y1 - from.y0);
      transforms.set(source, ([x, y]) => [to.x0 + (x - from.x0) * k, to.y0 + (y - from.y0) * k]);
      report.placement.push(`Reference ${source + 1} placed through one shared element (approximate).`);
    } else {
      report.placement.push(`Reference ${source + 1} shares no element with the plan, so it is not placed.`);
    }
  }

  // 3. Every element as plan points in the base frame.
  type Placed = { space: SketchSpace; kind: ReturnType<typeof kindOf>; points: P[]; closed: boolean; level: string; source: number };
  const placed: Placed[] = [];
  for (const space of model.spaces) {
    // Prefer the element's outline in the base reference, then any placed reference.
    const candidates = [space.source, ...space.alsoIn].filter((s) => transforms.has(s)).sort((a, b) => Number(b === base) - Number(a === base));
    const source = candidates[0];
    if (source === undefined) {
      report.unplaced.push({
        id: space.id, label: space.label,
        reason: isPlanSource(space.source) ? "Its reference could not be aligned with the plan." : `Seen only in a ${viewOf(space.source)}, which does not give a plan outline.`,
      });
      continue;
    }
    const { points, closed } = shapePoints(outlineIn(space, source)!, aspect(source));
    const t = transforms.get(source)!;
    placed.push({ space, kind: kindOf(space), points: points.map(t), closed, level: space.level || model.sources.find((s) => s.index === source)?.level || "", source });
  }
  const rooms = placed.filter((p) => p.kind === "space");
  if (!rooms.length) {
    report.unplaced.push(...placed.map(({ space }) => ({ id: space.id, label: space.label, reason: "No room or block outline to build walls around." })));
    return { geometry: null, report };
  }

  // 4. Scale. Calibrated from one real length, otherwise proportional with clearly assumed heights.
  const calibrated = model.calibration && placed.find((p) => p.space.id === model.calibration!.spaceId);
  let metresPerUnit: number;
  if (calibrated) {
    const extent = shapeExtent(calibrated.points)[model.calibration!.axis];
    metresPerUnit = model.calibration!.metres / Math.max(extent, 1e-6);
  } else {
    // Proportional: the plan keeps its drawn proportions. Units are chosen so the median room's
    // short side reads as 7, purely to give heights something to relate to.
    const shorts = rooms.filter((r) => r.closed).map((r) => shapeExtent(r.points).short).sort((a, b) => a - b);
    const median = shorts[Math.floor(shorts.length / 2)] || 0.1;
    metresPerUnit = 7 / median;
    report.assumptions.push("No scale or dimension: plan proportions follow the drawing; sizes are not measurements.");
  }
  const scale = (p: P): P => [p[0] * metresPerUnit, p[1] * metresPerUnit];
  for (const item of placed) item.points = item.points.map(scale);

  const storey = model.storeyHeight ?? 3.3;
  if (!model.storeyHeight) report.assumptions.push(`Storey height ${storey} m is assumed${calibrated ? "" : " relative to the proportional plan"}.`);
  const thickness = 0.23;
  report.assumptions.push("Wall thickness 0.23 m is assumed throughout.");

  // 5. Levels from the storey names in the drawing.
  const names = [...new Set(placed.map((p) => p.level))].sort((a, b) => levelRank(a) - levelRank(b));
  const groundRank = Math.min(...names.map(levelRank));
  const levels = names.map((name, i) => ({ id: `level-${i}`, name: name || "Ground floor", base: (levelRank(name) - groundRank) * storey, height: storey }));
  const levelOf = (name: string) => levels[names.indexOf(name)];

  // 6. Snap corners shared by neighbouring rooms so walls meet.
  const all = rooms.flatMap((r) => r.points);
  const ext = bounds(all);
  const tolerance = Math.max(ext.x1 - ext.x0, ext.y1 - ext.y0) * 0.012;
  const anchors: P[] = [];
  const snap = (p: P): P => {
    const near = anchors.find((a) => Math.hypot(a[0] - p[0], a[1] - p[1]) <= tolerance);
    if (near) return near;
    anchors.push(p);
    return p;
  };
  for (const room of rooms) room.points = room.points.map(snap);

  // 7. Walls along every room outline; shared edges become one wall.
  const walls: Geometry["walls"] = [];
  const slabs: NonNullable<Geometry["slabs"]> = [];
  /** The reference each element's outline was taken from. */
  const evidence = new Map<string, number>();
  for (const room of rooms) {
    const level = levelOf(room.level);
    const n = room.points.length;
    const edges = room.closed ? n : n - 1;
    // A room drawn as a circle, an ellipse or an arc, or traced with many points, is curved: its walls form one curve.
    const curved = ["circle", "ellipse", "arc"].includes(room.space.shape.kind) || room.points.length >= 12;
    for (let i = 0; i < edges; i++) {
      const a = room.points[i], b = room.points[(i + 1) % n];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6) continue;
      const covered = walls.some((w) => (w.base ?? 0) === level.base &&
        distanceToSegment(a, w.a, w.b) <= tolerance && distanceToSegment(b, w.a, w.b) <= tolerance);
      if (covered) continue;
      walls.push({
        id: `${room.space.id}.w${i}`, a, b, thickness, height: storey, base: level.base, spaceId: room.space.id,
        provenance: provenanceOf(room.space), levelId: level.id, ...(curved ? { curveId: `${room.space.id}.curve` } : {}),
      });
      evidence.set(`${room.space.id}.w${i}`, room.source);
    }
    if (room.closed && Math.abs(polygonArea(room.points)) > 1e-6) {
      slabs.push({
        id: `${room.space.id}.slab`, spaceId: room.space.id, label: room.space.label, outline: room.points,
        base: level.base, thickness: 0.15, provenance: provenanceOf(room.space), levelId: level.id,
      });
      evidence.set(`${room.space.id}.slab`, room.source);
    }
  }

  // 8. Stairs, pergolas and columns follow their drawn paths.
  const stairs: NonNullable<Geometry["stairs"]> = [];
  const pergolas: NonNullable<Geometry["pergolas"]> = [];
  const columns: NonNullable<Geometry["columns"]> = [];
  for (const item of placed) {
    const level = levelOf(item.level);
    const above = levels.find((l) => l.base > level.base);
    if (item.kind === "stair") {
      const line = item.closed ? centreLine(item.points) : { path: item.points, width: Math.min(2.4, pathLength(item.points) * 0.25) };
      // "Steps" without "stair" are a short external flight; a stair rises a storey even when the upper plan is missing.
      const steps = /step/i.test(item.space.label) && !/stair/i.test(item.space.label);
      const top = above ? above.base : level.base + (steps ? 0.45 : storey);
      stairs.push({
        id: item.space.id, label: item.space.label, path: line.path, width: Math.max(0.9, line.width), base: level.base, top,
        provenance: provenanceOf(item.space), fromLevelId: level.id, ...(above ? { toLevelId: above.id } : {}),
      });
      evidence.set(item.space.id, item.source);
      if (!above) report.assumptions.push(steps ? `${item.space.label}: a rise of 0.45 m is assumed.`
        : "Stairs rise one assumed storey: no upper floor plan was supplied, so the upper floor is not modelled.");
    } else if (item.kind === "pergola") {
      const line = item.closed ? centreLine(item.points) : { path: item.points, width: 3 };
      pergolas.push({ id: item.space.id, label: item.space.label, path: line.path, width: line.width, height: Math.min(storey, 3), base: level.base, provenance: provenanceOf(item.space), levelId: level.id });
      evidence.set(item.space.id, item.source);
      if (!item.closed) report.assumptions.push(`${item.space.label}: depth 3 m and height ${Math.min(storey, 3)} m are assumed.`);
    } else if (item.kind === "column") {
      const b = bounds(item.points);
      columns.push({ id: item.space.id, at: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], radius: Math.max(0.12, (b.x1 - b.x0) / 2), base: level.base, height: storey, provenance: provenanceOf(item.space), levelId: level.id });
      evidence.set(item.space.id, item.source);
    }
  }

  // 9. Doors and windows sit on the nearest wall of their level.
  const openings: Geometry["openings"] = [];
  for (const item of placed.filter((p) => p.kind === "door" || p.kind === "window")) {
    const level = levelOf(item.level);
    // Glazing drawn as a line (often a curve) is a glass wall along that line, not a window in another wall.
    if (item.kind === "window" && !item.closed && item.points.length >= 3 && /glaz|glass|curtain/i.test(`${item.space.type} ${item.space.label}`)) {
      for (let i = 0; i < item.points.length - 1; i++) {
        const a = item.points[i], b = item.points[i + 1];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6) continue;
        const id = `${item.space.id}.g${i}`;
        walls.push({
          id, a, b, thickness: 0.08, height: storey, base: level.base, spaceId: item.space.id, provenance: provenanceOf(item.space),
          levelId: level.id, curveId: `${item.space.id}.curve`, glazed: true,
        });
        evidence.set(id, item.source);
      }
      report.assumptions.push(`${item.space.label}: modelled as full-height glazing along its drawn line.`);
      continue;
    }
    const b = bounds(item.points);
    const centre: P = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    const span = Math.max(b.x1 - b.x0, b.y1 - b.y0);
    const wall = walls.filter((w) => (w.base ?? 0) === level.base)
      .map((w) => ({ w, d: distanceToSegment(centre, w.a, w.b) }))
      .sort((x, y) => x.d - y.d)[0];
    if (!wall || wall.d > tolerance * 3) {
      report.unplaced.push({ id: item.space.id, label: item.space.label, reason: "Not on any wall of its floor." });
      continue;
    }
    const { a, b: end } = wall.w;
    const length = Math.hypot(end[0] - a[0], end[1] - a[1]);
    const along = ((centre[0] - a[0]) * (end[0] - a[0]) + (centre[1] - a[1]) * (end[1] - a[1])) / length;
    const width = Math.min(Math.max(item.kind === "door" ? 0.9 : 1.2, span), length * 0.9);
    const offset = Math.min(Math.max(0, along - width / 2), length - width);
    const door = item.kind === "door";
    const opening = {
      id: item.space.id, wallId: wall.w.id, kind: item.kind as "door" | "window", offset, width,
      height: door ? Math.min(2.1, storey * 0.75) : Math.min(1.5, storey * 0.5), sill: door ? 0 : Math.min(0.9, storey * 0.3),
      levelId: level.id, provenance: provenanceOf(item.space),
    };
    const clash = openings.some((o) => o.wallId === opening.wallId && o.offset < offset + width && offset < o.offset + o.width);
    if (clash) report.unplaced.push({ id: item.space.id, label: item.space.label, reason: "Overlaps another opening on the same wall." });
    else {
      openings.push(opening);
      evidence.set(opening.id, item.source);
    }
  }
  if (openings.length) report.assumptions.push("Door and window heights and sills are assumed.");

  report.assumptions = [...new Set(report.assumptions)];
  const ground = rooms.filter((r) => levelOf(r.level).base === 0).flatMap((r) => r.points);
  // Geometric uncertainty, kept apart from what a viewer draws. Confirmed elements carry no uncertainty entry.
  const uncertainty = [
    ...slabs.map((item) => ({ id: item.id, label: item.label, provenance: item.provenance })),
    ...stairs.map((item) => ({ id: item.id, label: item.label, provenance: item.provenance })),
    ...pergolas.map((item) => ({ id: item.id, label: item.label, provenance: item.provenance })),
    ...columns.map((item) => ({ id: item.id, label: "Column", provenance: item.provenance })),
  ].flatMap((item) => uncertaintyEntry(item.id, item.provenance, item.label));
  // Walls and openings: their place follows a traced outline; thickness, height and sill are assumed.
  const labelOf = new Map(model.spaces.map((space) => [space.id, space.label]));
  for (const wall of walls) {
    if (wall.provenance === "confirmed") continue;
    const of = labelOf.get(wall.spaceId ?? "") ?? "its space";
    uncertainty.push(wall.provenance === "observed"
      ? { elementId: wall.id, level: "medium", reason: `Follows the traced outline of ${of}; thickness and height are assumed.`.slice(0, 200) }
      : { elementId: wall.id, level: "high", reason: `Follows the inferred outline of ${of}; thickness and height are assumed.`.slice(0, 200) });
  }
  for (const opening of openings) {
    if (opening.provenance === "confirmed") continue;
    uncertainty.push({
      elementId: opening.id, level: opening.provenance === "observed" ? "medium" : "high",
      reason: `Position ${opening.provenance === "observed" ? "traced from" : "inferred from"} the drawing; its height and sill are assumed.`,
    });
  }
  const sourceLinks = [...evidence].map(([elementId, source]) => ({ elementId, source, note: `Outline from reference ${source + 1}.` }));
  const roomList = slabs.map((slab) => ({
    id: slab.spaceId, label: slab.label, levelId: slab.levelId!, slabId: slab.id,
    wallIds: walls.filter((wall) => wall.spaceId === slab.spaceId).map((wall) => wall.id).slice(0, 160), provenance: slab.provenance,
  }));
  return {
    geometry: {
      units: "m",
      floor: convexHull(ground.length >= 3 ? ground : all.map(scale)),
      walls, openings, furniture: [], ceiling: false,
      roof: { kind: "none", pitchDeg: 0 },
      materials: DEFAULT_MATERIALS,
      basis: calibrated
        ? { kind: "calibrated", note: `Scaled from ${model.calibration!.metres} m along the ${model.calibration!.axis} side of ${calibrated.space.label}. Every other size follows the sketch's proportions, so it is not measured.` }
        : { kind: "proportional", note: "Plan proportions follow the drawing. Give one known length to scale it." },
      levels, slabs, stairs, pergolas, columns, rooms: roomList,
      uncertainty: uncertainty.slice(0, 2400),
      sourceLinks: sourceLinks.slice(0, 2400),
    },
    report,
  };
}

/**
 * One element's geometric uncertainty. Observed outlines are medium: traced from a drawing, sized by its proportions.
 * Inferred ones are high. Confirmed ones have no entry. This describes the geometry only; it says nothing about support.
 */
function uncertaintyEntry(elementId: string, provenance: string, label: string): { elementId: string; level: "medium" | "high"; reason: string }[] {
  if (provenance === "confirmed") return [];
  if (provenance === "observed") return [{ elementId, level: "medium", reason: `${label} is traced from the drawing; its size follows the sketch's proportions.` }];
  return [{ elementId, level: "high", reason: `${label} is inferred from the references, not shown directly.` }];
}

/** Outline around every ground-floor point (Andrew's monotone chain). */
export function convexHull(points: P[]): P[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: P[]) => list.reduce<P[]>((hull, p) => {
    while (hull.length >= 2 && cross(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop();
    hull.push(p);
    return hull;
  }, []);
  const lower = half(sorted), upper = half([...sorted].reverse());
  return [...lower.slice(0, -1), ...upper.slice(0, -1)].slice(0, 128);
}
