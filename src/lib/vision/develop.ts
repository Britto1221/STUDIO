import { polygonArea } from "../geometry/validate";
import { wallPath } from "../geometry/wall-path";
import { findConcepts } from "../architecture/knowledge";
import { precedentSides, retrievePrecedents, type PrecedentMatch } from "../architecture/precedents";
import { SIDE_TREATMENTS, type ConstructionPlan } from "./construction-schema";

/**
 * Elevation development: a drawing usually shows the front. The undrawn sides are developed from it, by rule
 * and never by mirroring blindly: the front's bay module and typical window carry to a side wall of its own
 * length (or its exact bays when it is as long), doors become windows, a secondary side is quieter, a mirrored
 * rear reflects the front only when it is the same length, and a side the plan already gives openings, or a reference shows, is left as drawn.
 * Where the brief leaves a side open, documented precedents of the same language decide its treatment.
 */
type Point = [number, number];
type Side = "front" | "rear" | "left" | "right";
export type SideTreatment = (typeof SIDE_TREATMENTS)[number];
type Cut = NonNullable<ConstructionPlan["levels"][number]["perimeter"][number]["openings"]>[number];
type Edge = { a: Point; b: Point; curveOffset?: number; openings?: Cut[]; glazed?: boolean };

/** Plan frame: X to the right facing the front, Y toward the rear. The front faces -Y. */
export function sideOf(a: Point, b: Point, ccw: boolean): Side {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const [nx, ny] = ccw ? [dy, -dx] : [-dy, dx];
  return Math.abs(nx) > Math.abs(ny) ? (nx > 0 ? "right" : "left") : (ny > 0 ? "rear" : "front");
}

export function perimeterEdges(storey: ConstructionPlan["levels"][number]) {
  const ccw = polygonArea(storey.perimeter.map(({ at }) => at)) > 0;
  return storey.perimeter.map((edge, i): Edge & { side: Side; length: number } => {
    const b = storey.perimeter[(i + 1) % storey.perimeter.length].at;
    return { ...edge, a: edge.at, b, side: sideOf(edge.at, b, ccw), length: wallPath({ a: edge.at, b, curveOffset: edge.curveOffset }).length };
  });
}

type Rhythm = { module: number; window: Cut; front: { length: number; openings: Cut[] }[] };

/** The front's bay module (median spacing of opening centres) and its typical window. */
function rhythmOf(edges: (Edge & { side: Side; length: number })[], height: number): Rhythm | null {
  const front = edges.filter((edge) => edge.side === "front" && edge.openings?.length);
  const cuts = front.flatMap((edge) => edge.openings!);
  if (!cuts.length) return null;
  const gaps = front.flatMap((edge) => {
    const centres = edge.openings!.map((cut) => cut.offset + cut.width / 2).sort((p, q) => p - q);
    return centres.slice(1).map((c, i) => c - centres[i]).filter((gap) => gap > 0.3);
  }).sort((p, q) => p - q);
  const windows = cuts.filter(({ kind }) => kind === "window");
  const pool = windows.length ? windows : cuts;
  const key = (cut: Cut) => `${cut.width.toFixed(1)}x${cut.height.toFixed(1)}`;
  const counts = new Map<string, number>();
  pool.forEach((cut) => counts.set(key(cut), (counts.get(key(cut)) ?? 0) + 1));
  const typical = pool.reduce((best, cut) => (counts.get(key(cut))! > counts.get(key(best))! ? cut : best));
  // A door or passage becomes a window of the same width with a sill; it keeps the opening's recess and assembly.
  const sill = typical.kind === "window" ? typical.sill : Math.min(0.9, Math.max(0, height - typical.height - 0.3));
  const window: Cut = { kind: "window", width: typical.width, height: Math.min(typical.height, height - sill - 0.3), sill, offset: 0,
    ...(typical.recess !== undefined ? { recess: typical.recess } : {}), ...(typical.assembly && typical.kind === "window" ? { assembly: typical.assembly } : {}) };
  const bay = gaps.length ? gaps[Math.floor(gaps.length / 2)] : Math.max(typical.width * 2.5, 3);
  return window.height >= 0.6 ? { module: bay, window, front: front.map(({ length, openings }) => ({ length, openings: openings! })) } : null;
}

/** Openings for one undrawn wall, laid out symmetrically about its midpoint so both ends keep a solid pier. */
export function developWall(length: number, rhythm: Rhythm, treatment: SideTreatment, side: Side, storey?: { height: number; upper: boolean }): Cut[] {
  if (treatment === "plain") return [];
  // On another storey the window keeps its width but fits that storey: an upper floor gets a guarding sill.
  const fit = (cut: Cut): Cut => {
    if (!storey) return cut;
    const sill = storey.upper && cut.kind === "window" ? Math.max(cut.sill, 0.9) : cut.sill;
    return { ...cut, sill, height: Math.min(cut.height, storey.height - sill - 0.3) };
  };
  const match = rhythm.front.find((front) => Math.abs(front.length - length) < Math.max(0.3, length * 0.05));
  if (treatment === "mirror" && side === "rear" && match) {
    return match.openings.map((cut) => fit({ ...cut, offset: length - cut.offset - cut.width })).sort((p, q) => p.offset - q.offset);
  }
  // A side as long as the front keeps the front's own bays, so it lines up with anything repeated around the
  // building (a portal on every face); its doors become windows of the same width.
  if (treatment === "continue" && match) {
    return match.openings.map((cut) => fit(cut.kind === "window" ? cut : { ...rhythm.window, offset: cut.offset, width: cut.width }));
  }
  const quiet = treatment === "secondary";
  const bay = rhythm.module * (quiet ? 2 : 1);
  const width = rhythm.window.width * (quiet ? 0.75 : 1);
  const margin = Math.max(0.6, (bay - width) / 2);
  const count = Math.floor((length - 2 * margin - width) / bay) + 1;
  if (count < 1 || width > length - 1.2) return [];
  const start = (length - (count - 1) * bay - width) / 2;
  const window = fit({ ...rhythm.window, width });
  return window.height < 0.6 ? [] : Array.from({ length: count }, (_, i) => ({ ...window, offset: start + i * bay }));
}

/** Precedents for a plan's design brief: its styles, principles, the types and elements its words and concepts name. */
export function planPrecedents(plan: ConstructionPlan): PrecedentMatch[] {
  if (!plan.design) return [];
  const named = findConcepts(`${plan.title} ${plan.design.intent}`);
  return retrievePrecedents({
    styles: plan.design.styles, principles: plan.design.principles,
    typology: named.filter(({ concept }) => concept.category === "typology").map(({ concept }) => concept.id),
    elements: [...new Set([...(plan.concepts ?? []).map(({ concept }) => concept), ...named.filter(({ concept }) => concept.category !== "typology").map(({ concept }) => concept.id)])],
  });
}

export type Development = {
  plan: ConstructionPlan;
  /** `${level}-${edge}` of each developed wall, with the treatment used. */
  developed: Map<string, SideTreatment>;
  /** Where a side's treatment came from a precedent rather than the brief: side to precedent name. */
  fromPrecedent: Partial<Record<Side, string>>;
  precedents: PrecedentMatch[];
};

/**
 * The plan with its undrawn sides developed. Only a plan with a design brief is developed; a side shown in a
 * geometry reference keeps what was drawn, and the front of a storey is developed only when that storey is not
 * drawn at all. A side the brief leaves open takes the treatment of the best-matching precedent that has one,
 * else "continue"; `precedents: false` turns that off, to compare.
 */
export function developElevations(plan: ConstructionPlan, options: { precedents?: boolean } = {}): Development {
  const developed = new Map<string, SideTreatment>();
  const fromPrecedent: Development["fromPrecedent"] = {};
  if (!plan.design) return { plan, developed, fromPrecedent, precedents: [] };
  const precedents = options.precedents === false ? [] : planPrecedents(plan);
  const suggested = precedentSides(precedents) ?? {};
  const treatmentFor = (side: Exclude<Side, "front">): SideTreatment => {
    const own = plan.design!.sides?.[side];
    if (own) return own;
    const chosen = suggested[side];
    if (!chosen) return "continue";
    fromPrecedent[side] = precedents.find(({ precedent }) => precedent.strategies.some(({ apply }) => apply?.sides?.[side] === chosen))?.precedent.name;
    return chosen;
  };
  const shown = new Set(plan.references.filter(({ role, side }) => role === "geometry" && side).map(({ side }) => side));
  let rhythm: Rhythm | null = null;
  const levels = plan.levels.map((storey, level) => {
    const edges = perimeterEdges(storey);
    const drawn = rhythmOf(edges, storey.height);
    rhythm = drawn ?? rhythm;
    if (!rhythm) return storey;
    const own = rhythm;
    // An upper storey whose front no reference shows continues the front below it, as a stacked elevation.
    const undrawnFront = !drawn && !storey.visibleIn?.length && edges.every((edge) => edge.side !== "front" || !storey.perimeter[edges.indexOf(edge)].visibleIn?.length);
    return { ...storey, perimeter: storey.perimeter.map((edge, i) => {
      const { side, length } = edges[i];
      if ((side === "front" ? !undrawnFront : shown.has(side)) || edge.openEdge || edge.windowRun || edge.openings?.length || edge.glazed) return edge;
      const treatment = side === "front" ? "continue" : treatmentFor(side);
      const openings = developWall(length, own, treatment, side, { height: storey.height, upper: level > 0 });
      if (!openings.length) return edge;
      developed.set(`${level}-${i}`, treatment);
      return { ...edge, openings };
    }) };
  });
  // Only sides that were actually developed keep their precedent attribution.
  for (const side of Object.keys(fromPrecedent) as Exclude<Side, "front">[]) {
    if (![...developed.keys()].some((key) => edgesSide(plan, key) === side)) delete fromPrecedent[side];
  }
  return { plan: { ...plan, levels }, developed, fromPrecedent, precedents };
}

function edgesSide(plan: ConstructionPlan, key: string) {
  const [level, edge] = key.split("-").map(Number);
  return perimeterEdges(plan.levels[level])[edge]?.side;
}

/** One alternative as a complete plan: the same plan with its named changes applied. */
export function applyAlternative(plan: ConstructionPlan, index: number): ConstructionPlan {
  const option = plan.alternatives?.[index];
  if (!option) return plan;
  const change = new Map(option.changes.map((item) => [item.label, item]));
  const edit = <T extends { label: string; arch?: unknown; shape?: unknown; height?: number | null; radius?: number | null; rise?: number | null; size?: number | null }>(item: T): T | null => {
    const c = change.get(item.label);
    if (!c) return item;
    if (c.omit) return null;
    const k = c.scale ?? 1;
    return { ...item, ...(c.arch ? { arch: c.arch } : {}), ...(c.shape ? { shape: c.shape } : {}),
      ...(k !== 1 ? {
        ...(item.height ? { height: item.height * k } : {}), ...(item.radius ? { radius: item.radius * k } : {}),
        ...(item.rise ? { rise: item.rise * k } : {}), ...(item.size ? { size: item.size * k } : {}),
      } : {}) };
  };
  const keep = <T,>(list: (T | null)[]) => list.filter((item): item is T => item !== null);
  // An omitted element takes what stands on it, and so on up: a dome without its drum would float.
  const omitted = new Set(option.changes.filter(({ omit }) => omit).map(({ label }) => label));
  const supports = [...(plan.components ?? []), ...(plan.concepts ?? []), ...(plan.forms ?? [])];
  for (let grew = true; grew;) {
    grew = false;
    for (const { label, on } of supports) if (on && omitted.has(on) && !omitted.has(label)) { omitted.add(label); grew = true; }
  }
  const gone = (on?: string) => Boolean(on && omitted.has(on));
  return {
    ...plan, alternatives: undefined,
    ...(plan.design ? { design: { ...plan.design, ...(option.styles ? { styles: option.styles } : {}), sides: { ...plan.design.sides, ...option.sides } } } : {}),
    ...(option.roof ? { roof: { ...plan.roof, kind: option.roof } } : {}),
    components: plan.components && keep(plan.components.map(edit)).filter(({ label, on }) => !omitted.has(label) && !gone(on)),
    concepts: plan.concepts && keep(plan.concepts.map(edit)).filter(({ label, on }) => !omitted.has(label) && !gone(on)),
    forms: plan.forms?.filter(({ label }) => !omitted.has(label)),
  };
}
