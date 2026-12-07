import { z } from "zod";

// Parametric architectural components: bounded, typed parameters that a deterministic builder turns into
// meshes. No component carries free-form geometry or code. Lengths are in model units; counts and angles are not.

const length = z.number().positive().max(1_000_000);
const offset = z.number().min(0).max(1_000_000);
const coordinate = z.number().min(-1_000_000).max(1_000_000);
const point = z.tuple([coordinate, coordinate]);

export const ARCH_SHAPES = [
  "semicircular", "pointed", "lancet", "horseshoe", "segmental", "elliptical", "parabolic", "tudor", "trefoil", "multifoil", "ogee", "flat",
] as const;
export const DOME_PROFILES = ["hemispherical", "pointed", "onion", "elliptical", "faceted"] as const;
export const VAULT_SHAPES = ["barrel", "pointed", "groin", "ribbed", "cloister"] as const;
export const PLINTH_PLANS = ["rectangle", "circle", "octagon"] as const;
export const SPIRE_SHAPES = ["cone", "pyramid", "needle", "finial", "crocketed"] as const;
export const TOWER_CAPS = ["none", "flat", "dome", "onion", "cone", "pointed"] as const;
export const MOULDING_PROFILES = ["fillet", "torus", "cornice", "cyma", "chhajja", "crenellation", "dentil"] as const;
export const COLUMN_ORDERS = ["plain", "tuscan", "doric", "ionic", "corinthian", "composite", "lotus"] as const;
export const SCREEN_PATTERNS = ["grid", "diagonal", "hex", "star", "balusters", "tracery", "star-cross"] as const;
export const TRUSS_SHAPES = ["warren", "pratt", "bowstring", "arched", "space-frame", "diagrid"] as const;
export const LOUVER_SHAPES = ["vertical", "horizontal", "eggcrate"] as const;
export const BALCONY_GUARDS = ["solid", "posts", "glass"] as const;
export const SKYLIGHT_SHAPES = ["gable", "pyramid", "barrel", "monitor"] as const;
export const STAIRCASE_SHAPES = ["straight", "l-shaped", "u-shaped", "spiral"] as const;
export const FURNITURE_SHAPES = ["desk-chair", "table-group", "bench", "reception-counter", "bookshelf", "bed", "workstation", "exhibition-plinth", "lounge-chair", "kitchen-run", "washbasin", "wc"] as const;
export const FIXTURE_SHAPES = ["screen", "lectern", "acoustic-baffle", "pendant-light", "kiosk", "check-in-island", "sanitary-pod"] as const;
export const fixtureSpacing = (width: number) => width * 1.25;
export const LANDSCAPE_SHAPES = ["tree", "shrub", "planter", "water-basin", "stepped-terrace", "bollard-row", "paved-plaza"] as const;
export const COMPONENT_TYPES = [
  "dome", "drum", "tower", "arcade", "gateway", "vault", "plinth", "colonnade", "spire", "moulding", "screen", "buttress", "seating",
  "truss", "canopy", "louver", "balcony", "skylight", "staircase", "ramp", "furniture", "fixture", "landscape",
] as const;
export type ArchShape = (typeof ARCH_SHAPES)[number];
export type ComponentType = (typeof COMPONENT_TYPES)[number];

const archShape = z.enum(ARCH_SHAPES);
const balcony = z.object({ height: length, projection: length });

export const ComponentSpec = z.discriminatedUnion("type", [
  z.object({ type: z.literal("dome"), radius: length, rise: length, profile: z.enum(DOME_PROFILES),
    thickness: length.optional(), ribs: z.number().int().min(0).max(48).optional(), finial: offset.optional(),
    /** A semidome: the half towards local +z, its open face against the hall it extends. */
    half: z.boolean().optional() }),
  z.object({ type: z.literal("drum"), radius: length, height: length, sides: z.number().int().min(6).max(48).optional(),
    openings: z.number().int().min(0).max(32), openingWidth: length.optional(), openingHeight: length.optional(),
    arch: archShape.optional(), thickness: length.optional() }),
  z.object({ type: z.literal("tower"), radius: length, topRadius: length, height: length,
    sides: z.number().int().min(0).max(24), balconies: z.array(balcony).max(4).optional(),
    bands: z.number().int().min(0).max(16).optional(), cap: z.enum(TOWER_CAPS), capHeight: offset.optional(), finial: offset.optional() }),
  z.object({ type: z.literal("arcade"), length, bays: z.number().int().min(1).max(40), depth: length, height: length,
    springing: length, pierWidth: length, arch: archShape, columns: z.boolean().optional() }),
  z.object({ type: z.literal("gateway"), width: length, height: length, depth: length, span: length, springing: length,
    arch: archShape, blind: z.boolean().optional(),
    /** Receding arch rings inside the opening, each smaller and further back: archivolts, or a pishtaq's nested niches. */
    layers: z.number().int().min(0).max(4).optional(),
    /** A rectangular border (alfiz) round the arch with panelled spandrels, and a parapet rising above the frame. */
    framed: z.boolean().optional() }),
  z.object({ type: z.literal("vault"), length, span: length, thickness: length, shape: z.enum(VAULT_SHAPES) }),
  z.object({ type: z.literal("plinth"), width: length, depth: length, steps: z.number().int().min(1).max(10),
    stepHeight: length, inset: offset, plan: z.enum(PLINTH_PLANS) }),
  z.object({ type: z.literal("colonnade"), length: offset, count: z.number().int().min(1).max(60), radius: length,
    height: length, order: z.enum(COLUMN_ORDERS), entablature: offset.optional(), ring: length.optional(),
    /** Vertical channels cut round the shaft. */
    fluted: z.boolean().optional(),
    /** Portico depth behind the column row: the entablature and pediment run back this far. */
    depth: length.optional(),
    /** Height of a triangular pediment over the entablature, its gable facing local +z. */
    pediment: offset.optional() }),
  z.object({ type: z.literal("spire"), radius: length, height: length, shape: z.enum(SPIRE_SHAPES),
    sides: z.number().int().min(0).max(24).optional() }),
  z.object({ type: z.literal("moulding"), outline: z.array(point).min(3).max(32), profile: z.enum(MOULDING_PROFILES), size: length }),
  z.object({ type: z.literal("screen"), width: length, height: length, depth: length, pattern: z.enum(SCREEN_PATTERNS),
    cell: length, arch: archShape.optional() }),
  // A pier against a wall, set back in stages; `flying` stands it clear of the wall with a strut arching back to it.
  z.object({ type: z.literal("buttress"), height: length, width: length, depth: length,
    stages: z.number().int().min(1).max(4), flying: offset.optional() }),
  z.object({
    type: z.literal("seating"), width: length.optional(), rows: z.number().int().min(1).max(64),
    rowSpacing: length, stepHeight: offset, seatSpacing: length, seatWidth: length,
    seatDepth: length, seatHeight: length, thickness: length, aisleWidth: offset,
    ring: length.optional(), sweep: z.number().min(1).max(120).optional(),
  }),
  z.object({
    type: z.literal("truss"), length, span: length, height: length, depth: length.optional(),
    bays: z.number().int().min(1).max(32), shape: z.enum(TRUSS_SHAPES),
  }),
  z.object({
    type: z.literal("canopy"), width: length, depth: length, height: length, thickness: length,
    slopeDeg: z.number().min(-30).max(30).optional(), columns: z.boolean().optional(),
    count: z.number().int().min(1).max(16).optional(),
  }),
  z.object({
    type: z.literal("louver"), width: length, height: length, depth: length,
    count: z.number().int().min(2).max(48), tiltDeg: z.number().min(-75).max(75).optional(),
    shape: z.enum(LOUVER_SHAPES),
  }),
  z.object({
    type: z.literal("balcony"), width: length, depth: length, height: length, thickness: length,
    shape: z.enum(BALCONY_GUARDS),
  }),
  z.object({
    type: z.literal("skylight"), width: length, length, height: length,
    bays: z.number().int().min(1).max(16), shape: z.enum(SKYLIGHT_SHAPES),
  }),
  z.object({
    type: z.literal("staircase"), width: length, height: length, length,
    shape: z.enum(STAIRCASE_SHAPES), railing: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("ramp"), width: length, height: length, length,
    railing: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("furniture"), shape: z.enum(FURNITURE_SHAPES),
    width: length, depth: length, height: length, count: z.number().int().min(1).max(16).optional(),
  }),
  z.object({
    type: z.literal("fixture"), shape: z.enum(FIXTURE_SHAPES),
    width: length, depth: length, height: length, count: z.number().int().min(1).max(24).optional(),
  }),
  z.object({
    type: z.literal("landscape"), shape: z.enum(LANDSCAPE_SHAPES),
    width: length.optional(), depth: length.optional(), height: length, radius: length.optional(),
    count: z.number().int().min(1).max(16).optional(),
  }),
]);
export type ComponentSpec = z.infer<typeof ComponentSpec>;
export type SeatingSpec = Extract<ComponentSpec, { type: "seating" }>;

export function seatsInRow(spec: SeatingSpec, index: number) {
  const radius = (spec.ring ?? 0) + (index + 0.5) * spec.rowSpacing;
  const width = spec.sweep ? radius * spec.sweep * Math.PI / 180 : spec.width ?? 0;
  // Tangential spacing on a curve must accommodate the chair at its nearest edge to the focus.
  const spacing = spec.sweep ? Math.max(spec.seatSpacing,
    2 * radius * Math.atan2(spec.seatWidth / 2, radius - spec.seatDepth / 2)) : spec.seatSpacing;
  return { radius, width, spacing, count: Math.max(0, Math.floor((width - 2 * spec.aisleWidth + 1e-8 * width) / spacing)) };
}

export function seatingCapacity(spec: SeatingSpec) {
  let total = 0;
  for (let i = 0; i < spec.rows; i++) total += seatsInRow(spec, i).count;
  return total;
}

/** Fields of each component that are lengths: they scale with unit conversion. Everything else is a count, angle or choice. */
export const COMPONENT_LENGTHS = new Set([
  "radius", "rise", "thickness", "finial", "height", "openingWidth", "openingHeight", "topRadius", "capHeight", "length",
  "depth", "springing", "pierWidth", "width", "span", "stepHeight", "inset", "entablature", "ring", "size", "cell", "flying", "pediment",
  "rowSpacing", "seatSpacing", "seatWidth", "seatDepth", "seatHeight", "aisleWidth",
]);

export function scaleComponent(spec: ComponentSpec, k: number): ComponentSpec {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(spec)) {
    if (typeof value === "number" && COMPONENT_LENGTHS.has(key)) out[key] = value * k;
    else if (key === "outline") out[key] = (value as [number, number][]).map(([x, y]) => [x * k, y * k]);
    else if (key === "balconies") out[key] = (value as { height: number; projection: number }[]).map((b) => ({ height: b.height * k, projection: b.projection * k }));
    else out[key] = value;
  }
  return out as ComponentSpec;
}

// ------------------------------------------------------------------ arch geometry (pure, shared with validation)

/** Height of the arch crown above its springing line, for a clear span. */
export function archRise(shape: ArchShape, span: number) {
  const h = span / 2;
  switch (shape) {
    case "semicircular": case "multifoil": return h;
    case "pointed": return span * Math.sqrt(3) / 2;
    case "lancet": { const r = LANCET * span; return Math.sqrt(r * r - (r - h) * (r - h)); }
    case "elliptical": return h * 0.62;
    case "parabolic": return span * 0.9;
    case "tudor": return h * 0.7;
    case "trefoil": return h;
    case "horseshoe": return h * 0.25 + Math.hypot(h, h * 0.25);
    case "segmental": return span * 0.25;
    case "ogee": return h * 1.2;
    case "flat": return 0;
  }
}

/** How far a horseshoe arch swells beyond its jambs on each side. Zero for every other shape. */
export const archBulge = (shape: ArchShape, span: number) => shape === "horseshoe" ? Math.hypot(span / 2, span / 8) - span / 2 : 0;

/** Radius of a lancet arch's arcs, as a multiple of its span (an equilateral pointed arch is 1). */
const LANCET = 1.5;

/** Left half of a pointed arch whose arcs have radius `r`, centred on the springing line. */
function pointedHalf(h: number, r: number, steps: number): [number, number][] {
  const cx = -h + r, end = Math.acos(-cx / r);
  return Array.from({ length: steps + 1 }, (_, i): [number, number] => {
    const t = Math.PI - (Math.PI - end) * i / steps;
    return i === steps ? [0, Math.sqrt(r * r - cx * cx)] : [cx + r * Math.cos(t), r * Math.sin(t)];
  });
}
const mirrored = (left: [number, number][]) => [...left, ...left.slice(0, -1).reverse().map(([x, y]): [number, number] => [-x, y])];
const bezierHalf = (p: readonly (readonly [number, number])[], steps: number) => Array.from({ length: steps + 1 }, (_, i): [number, number] => {
  const t = i / steps, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return [w.reduce((s, k, j) => s + k * p[j][0], 0), w.reduce((s, k, j) => s + k * p[j][1], 0)];
});

/** Intrados from the left springing point over the crown to the right springing point, y measured from the springing line. */
export function archCurve(shape: ArchShape, span: number, segments = 24): [number, number][] {
  const h = span / 2;
  const range = (from: number, to: number, f: (t: number) => [number, number]) =>
    Array.from({ length: segments + 1 }, (_, i) => f(from + (to - from) * i / segments));
  switch (shape) {
    case "flat": return [[-h, 0], [h, 0]];
    case "semicircular": return range(Math.PI, 0, (t) => [h * Math.cos(t), h * Math.sin(t)]);
    case "multifoil": case "trefoil": {
      // Lobes meeting at inward cusps; the impost sits a little inside the jamb, as a cusped arch does.
      const lobes = shape === "trefoil" ? 3 : 5, depth = shape === "trefoil" ? 0.18 : 0.14;
      return [[-h, 0], ...range(Math.PI, 0, (t): [number, number] => {
        const r = h * (1 - depth + depth * Math.abs(Math.sin(lobes * t)));
        return [r * Math.cos(t), r * Math.sin(t)];
      }), [h, 0]];
    }
    case "lancet": return mirrored(pointedHalf(h, LANCET * span, Math.max(2, Math.floor(segments / 2))));
    case "elliptical": return range(Math.PI, 0, (t) => [h * Math.cos(t), h * 0.62 * Math.sin(t)]);
    case "parabolic": return range(-1, 1, (u) => [h * u, span * 0.9 * (1 - u * u)]);
    // Four-centred: a tight haunch, then flat arcs meeting at a low point.
    case "tudor": return mirrored(bezierHalf([[-h, 0], [-h, h * 0.42], [-h * 0.5, h * 0.64], [0, h * 0.7]], Math.max(2, Math.floor(segments / 2))));
    case "pointed": {
      // Equilateral pointed arch: each half is an arc centred on the opposite springing point.
      const half = Math.max(2, Math.floor(segments / 2));
      const left = Array.from({ length: half + 1 }, (_, i): [number, number] => {
        const t = Math.PI - (Math.PI / 3) * i / half;
        return [h + span * Math.cos(t), span * Math.sin(t)];
      });
      return [...left, ...left.slice(0, -1).reverse().map(([x, y]): [number, number] => [-x, y])];
    }
    case "horseshoe": {
      const d = h * 0.25, r = Math.hypot(h, d), start = Math.PI + Math.atan2(d, h), end = -Math.atan2(d, h);
      return range(start, end, (t) => [r * Math.cos(t), d + r * Math.sin(t)]);
    }
    case "segmental": {
      const rise = span * 0.25, c = (rise * rise - h * h) / (2 * rise), r = rise - c;
      return range(Math.atan2(-c, -h), Math.atan2(-c, h), (t) => [r * Math.cos(t), c + r * Math.sin(t)]);
    }
    case "ogee": {
      // Two reversed curves meeting at a point: convex at the haunch, concave towards the crown.
      const half = Math.max(2, Math.floor(segments / 2));
      const p = [[-h, 0], [-h, h * 0.62], [-h * 0.08, h * 0.62], [0, h * 1.2]] as const;
      const left = Array.from({ length: half + 1 }, (_, i): [number, number] => {
        const t = i / half, u = 1 - t;
        const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
        return [w.reduce((s, k, j) => s + k * p[j][0], 0), w.reduce((s, k, j) => s + k * p[j][1], 0)];
      });
      return [...left, ...left.slice(0, -1).reverse().map(([x, y]): [number, number] => [-x, y])];
    }
  }
}

/** Plan footprint radius and height of a component above its base: used to stack dependents and to frame views. */
export function componentExtent(spec: ComponentSpec): { height: number; radius: number } {
  switch (spec.type) {
    case "dome": return { height: spec.rise + (spec.finial ?? 0), radius: spec.radius * (spec.profile === "onion" ? 1.22 : 1) };
    case "drum": return { height: spec.height, radius: spec.radius + 0.12 };
    case "tower": return {
      height: spec.height + (spec.cap === "none" ? 0 : spec.capHeight ?? spec.topRadius * 1.6) + (spec.finial ?? 0),
      radius: Math.max(spec.radius, ...(spec.balconies ?? []).map((b) => spec.radius + b.projection)),
    };
    case "arcade": return { height: spec.height, radius: Math.hypot(spec.length / 2, spec.depth / 2) };
    case "gateway": return { height: spec.height + (spec.framed ? 2 * Math.min(0.25, spec.width * 0.04) + Math.max(0.8, spec.width * 0.1) : 0),
      radius: Math.hypot(spec.width / 2, spec.depth / 2) };
    case "vault": return { height: vaultRise(spec) + spec.thickness,
      radius: Math.hypot(spec.length / 2, spec.span / 2 + spec.thickness) };
    case "plinth": return { height: spec.steps * spec.stepHeight, radius: Math.hypot(spec.width / 2, spec.depth / 2) };
    case "colonnade": return { height: spec.height + (spec.entablature ?? 0) + (spec.pediment ?? 0),
      radius: spec.ring ? spec.ring + spec.radius * 1.4 : Math.hypot(spec.length / 2 + spec.radius * 1.4, spec.depth ?? 0) };
    case "spire": return { height: spec.height, radius: spec.radius };
    case "buttress": return { height: spec.height, radius: Math.hypot(spec.width / 2, (spec.flying ?? 0) + spec.depth) };
    case "moulding": return { height: spec.size * (spec.profile === "crenellation" ? 1.6 : 1),
      radius: Math.max(...spec.outline.map(([x, y]) => Math.hypot(x, y))) + spec.size * 1.6 };
    case "screen": return { height: spec.height, radius: Math.hypot(spec.width / 2, spec.depth / 2) };
    case "seating": return {
      height: spec.thickness + (spec.rows - 1) * spec.stepHeight + spec.seatHeight,
      radius: spec.ring ? spec.ring + spec.rows * spec.rowSpacing : Math.hypot((spec.width ?? 0) / 2, spec.rows * spec.rowSpacing),
    };
    case "truss": return { height: spec.height, radius: Math.hypot(spec.length / 2, (spec.depth ?? spec.span) / 2) };
    case "canopy": return { height: spec.height + spec.thickness, radius: Math.hypot(spec.width / 2, spec.depth / 2) };
    case "louver": return { height: spec.height, radius: Math.hypot(spec.width / 2, spec.depth / 2) };
    case "balcony": return { height: spec.thickness + spec.height, radius: Math.hypot(spec.width / 2, spec.depth / 2) };
    case "skylight": return { height: spec.height, radius: Math.hypot(spec.width / 2, spec.length / 2) };
    case "staircase": return {
      height: spec.height + (spec.railing ? 1.0 : 0),
      radius: spec.shape === "spiral" ? Math.max(spec.width, spec.length / 2) : Math.hypot(spec.width / 2, spec.length / 2),
    };
    case "ramp": return { height: spec.height + (spec.railing ? 1.0 : 0), radius: Math.hypot(spec.width / 2, spec.length / 2) };
    case "furniture": {
      const halfSpan = spec.width / 2 + 1.15 * spec.width * ((spec.count ?? 1) - 1) / 2;
      const hasChair = spec.shape === "desk-chair" || spec.shape === "table-group" || spec.shape === "workstation";
      const halfDepth = spec.depth / 2 + (hasChair ? 1.08 * Math.min(0.46, spec.depth * 0.85) : 0);
      const height = hasChair ? Math.max(spec.height, Math.min(0.92, spec.height * 1.22)) : spec.height;
      return { height, radius: Math.hypot(halfSpan, halfDepth) };
    }
    case "fixture": {
      const span = spec.width * (spec.count ?? 1);
      return { height: spec.height, radius: Math.hypot(span / 2, spec.depth / 2) };
    }
    case "landscape": {
      const r = spec.radius ?? Math.hypot((spec.width ?? 2) / 2, (spec.depth ?? 2) / 2);
      return { height: spec.height, radius: r * Math.max(1, Math.min(4, spec.count ?? 1)) };
    }
  }
}

/** Architectural constraints that bounds alone cannot express. Messages name the parameter to change. */
export function componentIssues(spec: ComponentSpec): string[] {
  const issues: string[] = [];
  const fits = (span: number, spring: number, arch: ArchShape, height: number, what: string) => {
    if (spring + archRise(arch, span) > height - 0.05 * Math.min(1, height)) issues.push(`${what}: the arch crown rises above the top. Lower the springing or raise the height.`);
  };
  switch (spec.type) {
    case "dome":
      if (spec.thickness !== undefined && spec.thickness >= Math.min(spec.radius, spec.rise) * 0.5) issues.push("Dome: the shell is too thick for its radius.");
      break;
    case "drum": {
      const sides = drumSides(spec);
      const facet = 2 * spec.radius * Math.tan(Math.PI / sides);
      if (spec.openings && (spec.openingWidth ?? facet * 0.5) >= facet * 0.9) issues.push("Drum: each opening must be narrower than its facet. Reduce the opening width or the number of openings.");
      if (spec.openings && (spec.openingHeight ?? spec.height * 0.6) >= spec.height - 0.2) issues.push("Drum: the openings must be lower than the drum.");
      if ((spec.thickness ?? 0) >= spec.radius * 0.5) issues.push("Drum: the wall is too thick for its radius.");
      break;
    }
    case "tower":
      for (const item of spec.balconies ?? []) if (item.height >= spec.height) issues.push("Tower: every balcony must be below the top of the shaft.");
      break;
    case "arcade": {
      const span = (spec.length - spec.pierWidth) / spec.bays - spec.pierWidth;
      if (span < 0.3) issues.push("Arcade: the arches are narrower than 0.3. Use fewer bays or slimmer piers.");
      else {
        fits(span, spec.springing, spec.arch, spec.height, "Arcade");
        if (archBulge(spec.arch, span) * 2 >= spec.pierWidth) issues.push("Arcade: horseshoe arches need piers wider than their swelling.");
      }
      break;
    }
    case "gateway":
      if (spec.span + 2 * archBulge(spec.arch, spec.span) >= spec.width - 0.1) issues.push("Gateway: the opening must be narrower than the frame.");
      if (spec.layers && spec.depth < 0.3 * spec.layers) issues.push("Gateway: too shallow for its receding arch rings. Deepen it or use fewer layers.");
      fits(spec.span, spec.springing, spec.arch, spec.height, "Gateway");
      break;
    case "vault":
      if (spec.thickness >= spec.span / 2) issues.push("Vault: the shell is thicker than half its span.");
      break;
    case "plinth":
      if (2 * spec.inset * (spec.steps - 1) >= Math.min(spec.width, spec.depth)) issues.push("Plinth: the steps close up before the top. Reduce the inset or the number of steps.");
      break;
    case "colonnade":
      if (spec.height < spec.radius * 5) issues.push("Colonnade: columns must be at least five radii tall to hold a base and capital.");
      if (!spec.ring && spec.count > 1 && spec.length / (spec.count - 1) < spec.radius * 2.8) issues.push("Colonnade: the columns overlap. Space them further apart.");
      if (spec.ring && 2 * Math.PI * spec.ring / spec.count < spec.radius * 2.8) issues.push("Colonnade: the ring is too small for this many columns.");
      if (spec.pediment && !spec.entablature) issues.push("Colonnade: a pediment needs an entablature to stand on.");
      if (spec.pediment && spec.ring) issues.push("Colonnade: a ring of columns cannot carry a pediment.");
      break;
    case "moulding": {
      const area = spec.outline.reduce((sum, [x, y], i) => { const [nx, ny] = spec.outline[(i + 1) % spec.outline.length]; return sum + x * ny - nx * y; }, 0);
      if (Math.abs(area) < 1e-6) issues.push("Moulding: the outline needs an enclosed area.");
      break;
    }
    case "screen": {
      if (spec.cell * 2 > Math.min(spec.width, spec.height)) issues.push("Screen: the pattern cell is larger than the screen.");
      if (spec.arch) fits(spec.width, 0, spec.arch, spec.height, "Screen");
      const cells = Math.ceil(spec.width / spec.cell) * Math.ceil(spec.height / spec.cell);
      if (cells > 900) issues.push("Screen: the pattern is too fine for the screen size. Use a larger cell.");
      break;
    }
    case "seating": {
      if (Boolean(spec.ring) !== Boolean(spec.sweep)) issues.push("Seating: an arc needs both an inner radius and a sweep angle.");
      if (Boolean(spec.width) === Boolean(spec.ring)) issues.push("Seating: set width for straight rows or radius and angle for radial rows.");
      if (spec.seatWidth > spec.seatSpacing || spec.seatDepth >= spec.rowSpacing)
        issues.push("Seating: chair dimensions must fit the seat spacing and leave depth for row access.");
      if (!seatsInRow(spec, 0).count) issues.push("Seating: the first row has no room for seats after the edge aisles.");
      if (seatingCapacity(spec) > 4000) issues.push("Seating: use multiple blocks and circulation breaks for more than 4,000 seats.");
      break;
    }
    case "spire": case "buttress": case "truss": case "louver": case "balcony": case "skylight": case "furniture": case "fixture": case "landscape": break;
    case "canopy":
      if (spec.thickness >= spec.height) issues.push("Canopy: thickness must be smaller than height.");
      break;
    case "staircase":
      if (spec.shape !== "spiral" && spec.length < spec.height * 0.5) issues.push("Staircase: run length is too steep for the rise.");
      break;
    case "ramp":
      if (spec.length < spec.height * 4) issues.push("Ramp: run length is too steep for an accessible ramp (use at least 4x rise).");
      break;
  }
  return issues;
}

/** Crown height of a vault's intrados. A cloister vault rises from all four sides to the smaller half-span. */
export function vaultRise(spec: Extract<ComponentSpec, { type: "vault" }>) {
  if (spec.shape === "cloister") return Math.min(spec.span, spec.length) / 2;
  return archRise(spec.shape === "pointed" ? "pointed" : "semicircular", spec.span);
}

export function drumSides(spec: Extract<ComponentSpec, { type: "drum" }>) {
  const base = spec.sides ?? 16;
  if (!spec.openings) return base;
  return Math.max(spec.openings, Math.round(base / spec.openings) * spec.openings);
}

// ------------------------------------------------------------------ flat wire form

/** Every named choice a component can take, in one list: the flat wire form cannot key a choice by type. */
export const COMPONENT_CHOICES = [...new Set([
  ...DOME_PROFILES, ...VAULT_SHAPES, ...PLINTH_PLANS, ...SPIRE_SHAPES, ...TOWER_CAPS, ...MOULDING_PROFILES,
  ...COLUMN_ORDERS, ...SCREEN_PATTERNS, ...TRUSS_SHAPES, ...LOUVER_SHAPES, ...BALCONY_GUARDS, ...SKYLIGHT_SHAPES,
  ...STAIRCASE_SHAPES, ...FURNITURE_SHAPES, ...FIXTURE_SHAPES, ...LANDSCAPE_SHAPES,
])] as [string, ...string[]];

const n = z.number().nullable().optional();
/**
 * The flat shape a language model writes for a component, because Gemini's schema subset cannot express the
 * discriminated union. `count` is the repetition of the type (bays, openings, steps, columns); `shape` the type's
 * named form (dome profile, vault shape, plinth plan, spire shape, tower cap, moulding profile, column order, pattern).
 */
export const ComponentWire = z.object({
  type: z.enum(COMPONENT_TYPES),
  shape: z.enum(COMPONENT_CHOICES).nullable().optional(),
  arch: z.enum(ARCH_SHAPES).nullable().optional(),
  radius: n, topRadius: n, height: n, rise: n, width: n, length: n, depth: n, span: n, thickness: n, springing: n,
  pierWidth: n, stepHeight: n, inset: n, size: n, cell: n, entablature: n, ring: n, openingWidth: n, openingHeight: n,
  capHeight: n, finial: n, count: n, sides: n, ribs: n, bands: n, layers: n, pediment: n,
  rows: n, rowSpacing: n, seatSpacing: n, seatWidth: n, seatDepth: n, seatHeight: n, aisleWidth: n, sweep: n,
  slopeDeg: n, tiltDeg: n,
  balconies: z.array(z.object({ height: z.number(), projection: z.number() })).max(4).nullable().optional(),
  outline: z.array(point).max(32).nullable().optional(),
  blind: z.boolean().nullable().optional(), columns: z.boolean().nullable().optional(),
  half: z.boolean().nullable().optional(), framed: z.boolean().nullable().optional(), fluted: z.boolean().nullable().optional(),
  railing: z.boolean().nullable().optional(),
});
export type ComponentWire = z.infer<typeof ComponentWire>;

type Result = { ok: true; spec: ComponentSpec } | { ok: false; message: string };

/** Map the flat form to a typed component with architectural defaults, then apply every bound and constraint. */
export function componentFromWire(wire: ComponentWire): Result {
  const w = Object.fromEntries(Object.entries(wire).filter(([, v]) => v !== null && v !== undefined)) as Partial<ComponentWire> & { type: ComponentType };
  const choice = <T extends readonly string[]>(list: T, fallback: T[number]) => (list.includes(w.shape as string) ? w.shape : fallback) as T[number];
  const int = (value: number | null | undefined) => value === null || value === undefined ? undefined : Math.round(value);
  let candidate: Record<string, unknown>;
  switch (w.type) {
    case "dome": candidate = { radius: w.radius, rise: w.rise ?? w.radius, profile: choice(DOME_PROFILES, "hemispherical"),
      thickness: w.thickness, ribs: int(w.ribs ?? w.count), finial: w.finial, half: w.half }; break;
    case "drum": candidate = { radius: w.radius, height: w.height, sides: int(w.sides), openings: int(w.count) ?? 0,
      openingWidth: w.openingWidth, openingHeight: w.openingHeight, arch: w.arch, thickness: w.thickness }; break;
    case "tower": candidate = { radius: w.radius, topRadius: w.topRadius ?? (w.radius ?? 0) * 0.85, height: w.height,
      sides: int(w.sides) ?? 0, balconies: w.balconies, bands: int(w.bands), cap: choice(TOWER_CAPS, "dome"), capHeight: w.capHeight, finial: w.finial }; break;
    case "arcade": candidate = { length: w.length, bays: int(w.count), depth: w.depth, height: w.height, springing: w.springing,
      pierWidth: w.pierWidth, arch: w.arch ?? "semicircular", columns: w.columns }; break;
    case "gateway": candidate = { width: w.width, height: w.height, depth: w.depth, span: w.span, springing: w.springing,
      arch: w.arch ?? "pointed", blind: w.blind, layers: int(w.layers), framed: w.framed }; break;
    case "vault": candidate = { length: w.length, span: w.span, thickness: w.thickness ?? (w.span ?? 0) * 0.08, shape: choice(VAULT_SHAPES, "barrel") }; break;
    case "plinth": candidate = { width: w.width, depth: w.depth ?? w.width, steps: int(w.count) ?? 1, stepHeight: w.stepHeight,
      inset: w.inset ?? 0, plan: choice(PLINTH_PLANS, "rectangle") }; break;
    case "colonnade": candidate = { length: w.length ?? 0, count: int(w.count), radius: w.radius, height: w.height,
      order: choice(COLUMN_ORDERS, "plain"), entablature: w.entablature, ring: w.ring, fluted: w.fluted, depth: w.depth, pediment: w.pediment }; break;
    case "spire": candidate = { radius: w.radius, height: w.height, shape: choice(SPIRE_SHAPES, "cone"), sides: int(w.sides) }; break;
    case "moulding": candidate = { outline: w.outline, profile: choice(MOULDING_PROFILES, "cornice"), size: w.size }; break;
    case "screen": candidate = { width: w.width, height: w.height, depth: w.depth ?? 0.08, pattern: choice(SCREEN_PATTERNS, "star"),
      cell: w.cell, arch: w.arch }; break;
    case "buttress": candidate = { height: w.height, width: w.width, depth: w.depth, stages: int(w.count) ?? 2, flying: w.span }; break;
    case "seating": candidate = {
      width: w.width,
      rows: int(w.rows ?? w.count), rowSpacing: w.rowSpacing ?? 0.9, stepHeight: w.stepHeight ?? 0.27,
      seatSpacing: w.seatSpacing ?? 0.55, seatWidth: w.seatWidth ?? 0.49, seatDepth: w.seatDepth ?? 0.46,
      seatHeight: w.seatHeight ?? 0.86, thickness: w.thickness ?? 0.22, aisleWidth: w.aisleWidth ?? 0,
      ring: w.ring, sweep: w.sweep,
    }; break;
    case "truss": candidate = {
      length: w.length ?? w.span, span: w.span ?? w.length, height: w.height ?? 1.5, depth: w.depth,
      bays: int(w.count) ?? 6, shape: choice(TRUSS_SHAPES, "warren"),
    }; break;
    case "canopy": candidate = {
      width: w.width ?? 6, depth: w.depth ?? 3, height: w.height ?? 3.4, thickness: w.thickness ?? 0.22,
      slopeDeg: w.slopeDeg, columns: w.columns ?? true, count: int(w.count) ?? 2,
    }; break;
    case "louver": candidate = {
      width: w.width ?? 4, height: w.height ?? 3, depth: w.depth ?? 0.35,
      count: int(w.count) ?? 10, tiltDeg: w.tiltDeg ?? 25, shape: choice(LOUVER_SHAPES, "vertical"),
    }; break;
    case "balcony": candidate = {
      width: w.width ?? 4, depth: w.depth ?? 1.6, height: w.height ?? 1.05, thickness: w.thickness ?? 0.2,
      shape: choice(BALCONY_GUARDS, "glass"),
    }; break;
    case "skylight": candidate = {
      width: w.width ?? 4, length: w.length ?? w.width ?? 6, height: w.height ?? 1.2,
      bays: int(w.count) ?? 4, shape: choice(SKYLIGHT_SHAPES, "gable"),
    }; break;
    case "staircase": candidate = {
      width: w.width ?? 1.5, height: w.height ?? 3.2, length: w.length ?? 4.8,
      shape: choice(STAIRCASE_SHAPES, "straight"), railing: w.railing ?? true,
    }; break;
    case "ramp": candidate = {
      width: w.width ?? 1.5, height: w.height ?? 0.9, length: w.length ?? (w.height ?? 0.9) * 12,
      railing: w.railing ?? true,
    }; break;
    case "furniture": candidate = {
      shape: choice(FURNITURE_SHAPES, "desk-chair"),
      width: w.width ?? 1.4, depth: w.depth ?? 0.8, height: w.height ?? 0.75, count: int(w.count) ?? 1,
    }; break;
    case "fixture": candidate = {
      shape: choice(FIXTURE_SHAPES, "screen"),
      width: w.width ?? 2.4, depth: w.depth ?? 0.6, height: w.height ?? 1.2, count: int(w.count) ?? 1,
    }; break;
    case "landscape": candidate = {
      shape: choice(LANDSCAPE_SHAPES, "tree"),
      width: w.width, depth: w.depth, height: w.height ?? 4.5, radius: w.radius, count: int(w.count) ?? 1,
    }; break;
  }
  const clean = Object.fromEntries(Object.entries({ type: w.type, ...candidate }).filter(([, v]) => v !== undefined));
  const parsed = ComponentSpec.safeParse(clean);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, message: `${w.type}: ${issue?.path.join(".") || "value"} ${issue?.message ?? "is invalid"}` };
  }
  const issues = componentIssues(parsed.data);
  return issues.length ? { ok: false, message: issues[0] } : { ok: true, spec: parsed.data };
}
