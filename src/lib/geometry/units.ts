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
    openings: g.openings.map((o) => ({ ...o, offset: o.offset * k, width: o.width * k, height: o.height * k, sill: o.sill * k })),
    furniture: g.furniture.map((f) => ({ ...f, x: f.x * k, y: f.y * k, w: f.w * k, d: f.d * k, h: f.h * k })),
    walls: g.walls.map((w) => ({ ...w, a: p(w.a), b: p(w.b), thickness: w.thickness * k, height: w.height * k, ...(w.base !== undefined ? { base: w.base * k } : {}) })),
    levels: g.levels?.map((l) => ({ ...l, base: l.base * k, height: l.height * k })),
    slabs: g.slabs?.map((s) => ({ ...s, outline: s.outline.map(p), base: s.base * k, thickness: s.thickness * k })),
    stairs: g.stairs?.map((s) => ({ ...s, path: s.path.map(p), width: s.width * k, base: s.base * k, top: s.top * k })),
    pergolas: g.pergolas?.map((s) => ({ ...s, path: s.path.map(p), width: s.width * k, height: s.height * k, base: s.base * k })),
    columns: g.columns?.map((c) => ({ ...c, at: p(c.at), radius: c.radius * k, base: c.base * k, height: c.height * k })),
  };
}
