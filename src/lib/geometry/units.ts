import type { Geometry, LengthUnit } from "@/lib/vision/schemas";
import type { Form } from "./form-schema";
import { scaleComponent } from "./component-schema";

export const METRES_PER: Record<LengthUnit, number> = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254, ft: 0.3048 };

export const toMetres = (v: number, unit: LengthUnit) => v * METRES_PER[unit];
export const fromMetres = (m: number, unit: LengthUnit) => m / METRES_PER[unit];
export const convertLength = (v: number, from: LengthUnit, to: LengthUnit) => (v * METRES_PER[from]) / METRES_PER[to];

function convertForm(form: Form, k: number): Form {
  const p = ([x, y]: [number, number]): [number, number] => [x * k, y * k];
  const p3 = ([x, y, z]: [number, number, number]): [number, number, number] => [x * k, y * k, z * k];
  const common = {
    ...(form.clip ? { clip: form.clip.map((plane) => ({ ...plane, offset: plane.offset * k })) } : {}),
    ...(form.instances ? { instances: form.instances.map((inst) => ({ ...inst, at: p3(inst.at) })) } : {}),
  };
  if (form.kind === "sweep") return {
    ...form, ...common, base: form.base * k, width: form.width * k,
    ...(form.endWidth !== undefined ? { endWidth: form.endWidth * k } : {}),
    height: form.height * k,
    ...(form.endHeight !== undefined ? { endHeight: form.endHeight * k } : {}),
    ...(form.repeat !== undefined ? { repeat: form.repeat * k } : {}),
    ...(form.elevations ? { elevations: form.elevations.map((z) => z * k) } : {}),
    spine: { ...form.spine, points: form.spine.points.map(p) } as Extract<Form, { kind: "sweep" }>["spine"],
  };
  if (form.kind === "loft") return {
    ...form, ...common, base: form.base * k,
    ...(form.thickness !== undefined ? { thickness: form.thickness * k } : {}),
    profiles: form.profiles.map((profile) => ({ ...profile, elevation: profile.elevation * k, outline: profile.outline.map(p) })),
  };
  if (form.kind === "extrude") return {
    ...form, ...common, base: form.base * k, height: form.height * k,
    outline: form.outline.map(p),
    ...(form.holes ? { holes: form.holes.map((hole) => hole.map(p)) } : {}),
    ...(form.thickness !== undefined ? { thickness: form.thickness * k } : {}),
    ...(form.bevel !== undefined ? { bevel: form.bevel * k } : {}),
  };
  if (form.kind === "mesh") return {
    ...form, ...common, base: form.base * k,
    vertices: form.vertices.map(p3),
  };
  if (form.kind === "component") return { ...form, ...common, base: form.base * k, center: p(form.center), component: scaleComponent(form.component, k) };
  return {
    ...form, ...common, base: form.base * k, center: p(form.center),
    ...(form.thickness !== undefined ? { thickness: form.thickness * k } : {}),
    profile: form.profile.map(([radius, elevation]) => [radius * k, elevation * k] as [number, number]),
  };
}

/** Convert every length in a geometry (angles and colours untouched). */
export function convertGeometry(g: Geometry, to: Geometry["units"]): Geometry {
  if (g.units === to) return g;
  const k = METRES_PER[g.units] / METRES_PER[to];
  const p = ([x, y]: [number, number]): [number, number] => [x * k, y * k];
  return {
    ...g,
    units: to,
    ...(g.siteEvidence ? { siteEvidence: { ...g.siteEvidence, boundary: g.siteEvidence.boundary?.map(p),
      paths: g.siteEvidence.paths?.map((path) => ({ ...path, points: path.points.map(p), width: path.width === undefined ? undefined : path.width * k })) } } : {}),
    floor: g.floor.map(p),
    roof: { ...g.roof, outline: g.roof.outline?.map(p), holes: g.roof.holes?.map((ring) => ring.map(p)),
      drainage: g.roof.drainage?.map((route) => ({ ...route, path: route.path.map(p) })) },
    footprints: g.footprints?.map((item) => ({ ...item, outline: item.outline.map(p), holes: item.holes?.map((ring) => ring.map(p)), base: item.base * k, height: item.height * k })),
    openings: g.openings.map((o) => ({ ...o, offset: o.offset * k, width: o.width * k, height: o.height * k, sill: o.sill * k,
      ...(o.recess === undefined ? {} : { recess: o.recess * k }) })),
    furniture: g.furniture.map((f) => ({ ...f, x: f.x * k, y: f.y * k, w: f.w * k, d: f.d * k, h: f.h * k })),
    walls: g.walls.map((w) => ({ ...w, a: p(w.a), b: p(w.b), thickness: w.thickness * k, height: w.height * k,
      ...(w.base !== undefined ? { base: w.base * k } : {}), ...(w.curveOffset !== undefined ? { curveOffset: w.curveOffset * k } : {}) })),
    levels: g.levels?.map((l) => ({ ...l, base: l.base * k, height: l.height * k })),
    slabs: g.slabs?.map((s) => ({ ...s, outline: s.outline.map(p), ...(s.holes ? { holes: s.holes.map((ring) => ring.map(p)) } : {}), base: s.base * k, thickness: s.thickness * k })),
    ...(g.rooms ? { rooms: g.rooms.map((room) => room.outline ? { ...room, outline: room.outline.map(p) } : room) } : {}),
    stairs: g.stairs?.map((s) => ({ ...s, path: s.path.map(p), width: s.width * k, base: s.base * k, top: s.top * k })),
    pergolas: g.pergolas?.map((s) => ({ ...s, path: s.path.map(p), width: s.width * k, height: s.height * k, base: s.base * k })),
    columns: g.columns?.map((c) => ({ ...c, at: p(c.at), radius: c.radius * k, base: c.base * k, height: c.height * k })),
    forms: g.forms?.map((form) => convertForm(form, k)),
  };
}
