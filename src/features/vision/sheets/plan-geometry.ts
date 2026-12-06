import polygon, { type MultiPolygon, type Polygon, type Ring } from "polygon-clipping";
import type { Geometry } from "@/lib/vision/schemas";
import { polygonArea } from "@/lib/geometry/validate";
import { wallPath } from "@/lib/geometry/wall-path";

type Point = [number, number];
type Path = ReturnType<typeof wallPath>;

/** Exactly offset the same circular or straight wall path used by the canonical model. */
export function wallOffset(path: Path, from: number, to: number, offset: number): Point[] {
  const steps = path.arc ? Math.max(1, Math.ceil(Math.abs(path.arc.delta) * (to - from) / path.length / (Math.PI / 48))) : 1;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const { point, normal } = path.frame((from + (to - from) * i / steps) / path.length);
    return [point[0] + normal.x * offset, point[1] + normal.y * offset];
  });
}

function band(path: Path, thickness: number, from: number, to: number): Polygon {
  return [[...wallOffset(path, from, to, thickness / 2), ...wallOffset(path, from, to, -thickness / 2).reverse()]];
}

export function unionPlan(areas: Polygon[]): MultiPolygon {
  return areas.length ? polygon.union(areas[0], ...areas.slice(1)) : [];
}

export function planArea(areas: MultiPolygon) {
  return areas.reduce((sum, [outer, ...holes]) => sum + Math.abs(polygonArea(outer))
    - holes.reduce((voids, ring) => voids + Math.abs(polygonArea(ring)), 0), 0);
}

export function wallPlan(walls: Geometry["walls"], openings: Geometry["openings"], cutHeight = 1.2) {
  const paths = walls.map((wall) => ({ wall, path: wallPath(wall) })).filter(({ path }) => path.length > 0);
  const bodies: Polygon[] = [], full: Polygon[] = [];
  const hosted = new Map<string, Geometry["openings"]>();
  for (const opening of openings) {
    const group = hosted.get(opening.wallId) ?? [];
    group.push(opening);
    hosted.set(opening.wallId, group);
  }
  const wallsWithOpenings = paths.map(({ wall, path }) => ({
    wall, path, openings: (hosted.get(wall.id) ?? []).filter((opening) =>
      opening.sill <= cutHeight && opening.sill + opening.height > cutHeight).sort((a, b) => a.offset - b.offset),
  }));
  type End = { point: Point; inward: Point; half: number; interrupted: boolean };
  const ends = new Map<string, End[]>();
  for (const { wall, path, openings: cuts } of wallsWithOpenings) {
    full.push(band(path, wall.thickness, 0, path.length));
    let offset = 0;
    for (const opening of cuts) {
      if (opening.offset >= path.length) break;
      if (opening.offset > offset && opening.offset < path.length) bodies.push(band(path, wall.thickness, offset, opening.offset));
      offset = Math.max(offset, Math.min(path.length, opening.offset + opening.width));
    }
    if (offset < path.length) bodies.push(band(path, wall.thickness, offset, path.length));
    for (const station of [0, 1]) {
      const { point, tangent } = path.frame(station);
      const key = point.map((value) => Math.round(value * 1000)).join(",");
      const sign = station ? -1 : 1;
      const node = ends.get(key) ?? [];
      node.push({ point, inward: [tangent.x * sign, tangent.y * sign], half: wall.thickness / 2,
        interrupted: station ? offset >= path.length : cuts.some(({ offset }) => offset < 0.001) });
      ends.set(key, node);
    }
  }
  const cross = ([x, y]: Point, [u, v]: Point) => x * v - y * u;
  for (const node of ends.values()) {
    if (node.length !== 2) continue;
    const [a, b] = node;
    const turn = cross(a.inward, b.inward);
    if (Math.abs(turn) < 0.05) continue;
    const sign = Math.sign(turn);
    const left: Point = [a.point[0] + a.inward[1] * a.half * sign, a.point[1] - a.inward[0] * a.half * sign];
    const right: Point = [b.point[0] - b.inward[1] * b.half * sign, b.point[1] + b.inward[0] * b.half * sign];
    const station = cross([right[0] - left[0], right[1] - left[1]], b.inward) / turn;
    const mitre: Point = [left[0] + station * a.inward[0], left[1] + station * a.inward[1]];
    const bounded = Math.hypot(mitre[0] - a.point[0], mitre[1] - a.point[1]) <= 4 * Math.max(a.half, b.half);
    const corner: Polygon = [[a.point, left, ...(bounded ? [mitre] : []), right]];
    full.push(corner);
    if (!a.interrupted && !b.interrupted) bodies.push(corner);
  }
  return { walls: wallsWithOpenings, solid: unionPlan(bodies), envelope: unionPlan(full) };
}

/** Measured within the authored room, excluding wall bodies and floor voids. */
export function clearRoom(outline: Ring, floor: MultiPolygon, walls: MultiPolygon) {
  if (!floor.length) return [];
  const plate = polygon.intersection([outline], floor);
  return walls.length ? polygon.difference(plate, walls) : plate;
}

/** Measure the clear interval containing a point on each model axis. */
export function clearSpans(room: MultiPolygon, point: Point) {
  return ([0, 1] as const).map((axis) => {
    const orth = 1 - axis;
    const cuts = room.flatMap((shape) => shape.flatMap((ring) => ring.flatMap((a, i) => {
      const b = ring[(i + 1) % ring.length];
      if ((a[orth] <= point[orth]) === (b[orth] <= point[orth])) return [];
      const t = (point[orth] - a[orth]) / (b[orth] - a[orth]);
      return [a[axis] + t * (b[axis] - a[axis])];
    }))).sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      if (cuts[i] <= point[axis] && cuts[i + 1] >= point[axis]) return cuts[i + 1] - cuts[i];
    }
    return 0;
  });
}
