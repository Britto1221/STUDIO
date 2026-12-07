import polygon, { type MultiPolygon } from "polygon-clipping";
import type { Geometry } from "@/lib/vision/schemas";
import { isSelfIntersecting, pointInPolygon, polygonArea, segLength } from "./validate";
import { METRES_PER } from "./units";
import { wallPath } from "./wall-path";

type Point = Geometry["floor"][number];
export const onSolidSlab = (slab: NonNullable<Geometry["slabs"]>[number], point: Point) =>
  !slab.role && pointInPolygon(point, slab.outline) && !slab.holes?.some((hole) => pointInPolygon(point, hole));
const area = (parts: MultiPolygon) => parts.reduce((total, [outline, ...holes]) =>
  total + Math.abs(polygonArea(outline)) - holes.reduce((sum, hole) => sum + Math.abs(polygonArea(hole)), 0), 0);

/** Resolve the host plate and the uncovered portions of each outlined room edge. */
export function roomEnclosure(model: Pick<Geometry, "units" | "walls" | "slabs">, levelId: string, outline: Point[]) {
  const tolerance = 0.05 / METRES_PER[model.units];
  const size = Math.abs(polygonArea(outline));
  if (outline.length < 3 || size <= tolerance ** 2 || isSelfIntersecting(outline)) return null;
  const slab = model.slabs?.find((item) => item.levelId === levelId && !item.role &&
    Math.abs(area(polygon.intersection([outline], [item.outline, ...(item.holes ?? [])])) - size) <= tolerance ** 2);
  if (!slab) return null;
  const walls = model.walls.filter((wall) => wall.levelId === levelId).flatMap((wall) => {
    if (!wall.curveOffset) return [{ id: wall.id, a: wall.a, b: wall.b }];
    const points = wallPath(wall, model.units).points();
    return points.slice(1).map((b, i) => ({ id: wall.id, a: points[i], b }));
  });
  const wallIds = new Set<string>();
  const gaps: { edge: number; a: Point; b: Point }[] = [];
  for (const [index, a] of outline.entries()) {
    const b = outline[(index + 1) % outline.length];
    const distance = segLength(a, b);
    if (distance <= tolerance) return null;
    const dx = (b[0] - a[0]) / distance, dy = (b[1] - a[1]) / distance;
    const lateral = ([x, y]: Point) => (x - a[0]) * dy - (y - a[1]) * dx;
    const along = ([x, y]: Point) => (x - a[0]) * dx + (y - a[1]) * dy;
    const spans = walls.flatMap((wall) => {
      if (Math.abs(lateral(wall.a)) > tolerance || Math.abs(lateral(wall.b)) > tolerance) return [];
      const first = along(wall.a), last = along(wall.b);
      const start = Math.max(0, Math.min(first, last)), end = Math.min(distance, Math.max(first, last));
      return end - start > 1e-6 / METRES_PER[model.units] ? [{ start, end, id: wall.id }] : [];
    }).sort((left, right) => left.start - right.start);
    let end = 0;
    const at = (offset: number): Point => [a[0] + dx * offset, a[1] + dy * offset];
    for (const span of spans) {
      if (span.start > end + tolerance) gaps.push({ edge: index, a: at(end), b: at(span.start) });
      end = Math.max(end, span.end);
      wallIds.add(span.id);
    }
    if (end < distance - tolerance) gaps.push({ edge: index, a: at(end), b });
  }
  return { slabId: slab.id, wallIds: [...wallIds], area: size, gaps };
}

/** Verify a room against the actual host slab and continuous, model-derived wall coverage. */
export function roomBoundary(model: Pick<Geometry, "units" | "walls" | "slabs">, levelId: string, outline: Point[]) {
  const enclosure = roomEnclosure(model, levelId, outline);
  if (!enclosure || enclosure.gaps.length) return null;
  const { slabId, wallIds, area: size } = enclosure;
  return { slabId, wallIds, area: size };
}

export function roomOverlap(a: Point[], b: Point[], holes: Point[][] = []): number {
  return area(polygon.intersection([a], [b, ...holes]));
}

export function siteAreaFits(model: Pick<Geometry, "units" | "slabs">, spaceId: string, outline: Point[]) {
  const tolerance = (0.1 / METRES_PER[model.units]) ** 2;
  return !isSelfIntersecting(outline) && Math.abs(polygonArea(outline)) > tolerance && !(model.slabs ?? []).some((slab) =>
    (slab.role === "site" && slab.spaceId === spaceId) || (Math.abs(slab.base) < 1e-6 && slab.role !== "roof" &&
      roomOverlap(outline, slab.outline, slab.holes) > tolerance));
}
