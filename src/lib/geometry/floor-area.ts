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
    if (slab.role === "roof") continue;
    let floor = floors.find((entry) => Math.abs(entry.base - slab.base) < 1e-6);
    if (!floor) { floor = { base: slab.base, polygons: [] }; floors.push(floor); }
    floor.polygons.push([slab.outline, ...(slab.holes ?? [])]);
  }
  return floors.reduce((total, floor) => total + polygon.union(floor.polygons).reduce((sum, part) =>
    sum + Math.abs(polygonArea(part[0])) - part.slice(1).reduce((holes, ring) => holes + Math.abs(polygonArea(ring)), 0), 0), 0);
}
