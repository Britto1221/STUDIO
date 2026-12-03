import type { Geometry, LengthUnit } from "@/lib/vision/schemas";

export const METRES_PER: Record<LengthUnit, number> = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254, ft: 0.3048 };

export const toMetres = (v: number, unit: LengthUnit) => v * METRES_PER[unit];
export const fromMetres = (m: number, unit: LengthUnit) => m / METRES_PER[unit];
export const convertLength = (v: number, from: LengthUnit, to: LengthUnit) => (v * METRES_PER[from]) / METRES_PER[to];

/** Convert every length in a geometry (angles and colours untouched). */
export function convertGeometry(g: Geometry, to: Geometry["units"]): Geometry {
  if (g.units === to) return g;
  const k = METRES_PER[g.units] / METRES_PER[to];
  const p = ([x, y]: [number, number]): [number, number] => [x * k, y * k];
  return {
    ...g,
    units: to,
    floor: g.floor.map(p),
    walls: g.walls.map((w) => ({ ...w, a: p(w.a), b: p(w.b), thickness: w.thickness * k, height: w.height * k })),
    openings: g.openings.map((o) => ({ ...o, offset: o.offset * k, width: o.width * k, height: o.height * k, sill: o.sill * k })),
    furniture: g.furniture.map((f) => ({ ...f, x: f.x * k, y: f.y * k, w: f.w * k, d: f.d * k, h: f.h * k })),
  };
}
