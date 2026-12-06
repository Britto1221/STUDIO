import polygon, { type Polygon } from "polygon-clipping";
import { polygonArea } from "./validate";
import { convertGeometry } from "./units";
import type { Geometry } from "../vision/schemas";

/** Union coincident floor plates at each elevation, retaining holes; separate storeys add area. */
export function floorAreaSqm(input: Geometry): number {
  const model = convertGeometry(input, "m");
  if (!model.slabs?.length) return Math.abs(polygonArea(model.floor));
  const floors: { base: number; polygons: Polygon[] }[] = [];
  for (const slab of model.slabs) {
    if (slab.role) continue;
    let floor = floors.find((entry) => Math.abs(entry.base - slab.base) < 1e-6);
    if (!floor) { floor = { base: slab.base, polygons: [] }; floors.push(floor); }
    floor.polygons.push([slab.outline, ...(slab.holes ?? [])]);
  }
  return floors.reduce((total, floor) => {
    const terrace = model.slabs?.filter((slab) => slab.role === "site" && slab.levelId && slab.base > 0 && Math.abs(slab.base - floor.base) < 1e-6) ?? [];
    const union = polygon.union(floor.polygons);
    const inside = terrace.length ? polygon.difference(union, ...terrace.map(({ outline }) => [outline])) : union;
    return total + inside.reduce((sum, [outline, ...holes]) => sum + Math.abs(polygonArea(outline)) -
      holes.reduce((size, ring) => size + Math.abs(polygonArea(ring)), 0), 0);
  }, 0);
}
