import type { Geometry } from "./schemas";
import type { ConstructionPlan } from "./construction-schema";

type Point = [number, number];
type Gallery = NonNullable<ConstructionPlan["galleries"]>[number];

/** Derive deck, guards and supports from the same chord stations, including the circular seam. */
export function galleryParts(g: Gallery, index: number, levels: NonNullable<Geometry["levels"]>) {
  const top = levels[g.level], lower = levels[g.level - 1];
  const inner = g.radius - g.width / 2, outer = inner + g.width;
  if (!top || !lower || lower.height <= g.thickness || inner < 0.15 || g.width < 0.5)
    return { error: "Use an upper level, positive inner radius and sufficient deck width and clearance." };
  const id = `gallery-${index + 1}`, closed = g.sweepDeg === 360;
  const angle = g.sweepDeg * Math.PI / 180;
  const divisions = closed ? 64 : Math.min(31, Math.max(2, Math.ceil(angle / 0.14)));
  const arc = (radius: number) => Array.from({ length: divisions + Number(!closed) }, (_, i): Point => {
    const a = g.startDeg * Math.PI / 180 + angle * i / divisions;
    return [g.center[0] + radius * Math.cos(a), g.center[1] + radius * Math.sin(a)];
  });
  const stations = (radius: number, spacing: number) => {
    const points = arc(radius);
    const count = Math.ceil(angle * radius / spacing);
    if (count > 999) return [];
    return Array.from({ length: count + Number(!closed) }, (_, i): Point => {
      const f = i * divisions / count, j = Math.floor(f);
      const a = points[j], b = points[(j + 1) % points.length];
      return [a[0] + (b[0] - a[0]) * (f - j), a[1] + (b[1] - a[1]) * (f - j)];
    });
  };
  const common = { assemblyId: id, provenance: "derived" as const };
  const deck = `${id}-deck`;
  const forms: NonNullable<Geometry["forms"]> = [{
    ...common, id: deck, label: g.name, kind: "extrude", role: "balcony", height: g.thickness,
    base: top.base - g.thickness, outline: closed ? arc(outer) : [...arc(outer), ...arc(inner).reverse()],
    holes: closed ? [arc(inner).reverse()] : undefined,
  }];
  for (const side of ["inner", "outer"] as const) {
    if (g.guard !== "both" && g.guard !== side) continue;
    const r = side === "inner" ? inner + 0.06 : outer - 0.06;
    const posts = stations(r, g.postSpacing ?? 0.14);
    if (!posts.length) return { error: "Split this guard into shorter arcs or increase post spacing." };
    const prefix = `${id}-${side}`;
    forms.push({ ...common, id: prefix, label: `${g.name} ${side} posts`, kind: "extrude", role: "rail",
      base: top.base, levelId: top.id, restsOn: deck, height: 1.02,
      outline: [[-0.026,-0.026],[0.026,-0.026],[0.026,0.026],[-0.026,0.026]],
      instances: posts.map(([x,y], i) => ({ id: `${prefix}-${i}`, at: [x,y,0] })) });
    const high = arc(r + 0.028), low = arc(r - 0.028).reverse();
    forms.push({ ...common, id: prefix + "-cap", label: `${g.name} ${side} cap`, role: "rail", kind: "extrude",
      base: top.base + 1.02, restsOn: prefix, height: 0.05, outline: closed ? high : [...high, ...low],
      holes: closed ? [low] : undefined });
  }
  const supports = g.columnSpacing ? stations(g.radius, g.columnSpacing) : [];
  if (g.columnSpacing && (!supports.length || supports.length > 80)) return { error: "Reduce the number of gallery supports." };
  const columns = supports.map((at, i) => ({ id: `${id}-support-${i}`, at, radius: 0.15, levelId: lower.id,
    base: lower.base, height: lower.height - g.thickness, provenance: common.provenance }));
  return { forms, columns, assembly: { id, label: g.name, role: "circulation" as const } };
}
