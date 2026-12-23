import type { ConstructionPlan } from "../../../src/lib/vision/construction-schema";

// Architectural benchmarks A–H: hand-authored construction plans standing in for what the planner must produce
// from references. They test that the deterministic construction system can build each typology from a valid
// plan; they are not recognition results and nothing in the engine refers to them.

type Plan = ConstructionPlan;
type Edge = Plan["levels"][number]["perimeter"][number];
type Opening = NonNullable<Edge["openings"]>[number];
type P = [number, number];

const window = (offset: number, width = 1.4, height = 1.5, sill = 0.9, visibleIn?: number[]): Opening =>
  ({ kind: "window", offset, width, height, sill, assembly: "glazed", recess: 0.08, ...(visibleIn ? { visibleIn } : {}) });
const door = (offset: number, width = 1.1, height = 2.3, visibleIn?: number[]): Opening =>
  ({ kind: "door", offset, width, height, sill: 0, assembly: "solid", ...(visibleIn ? { visibleIn } : {}) });
/** Windows evenly along a wall of the given length, at most one per `bay`. */
const rhythm = (length: number, bay: number, make: (offset: number) => Opening): Opening[] => {
  const count = Math.max(1, Math.floor(length / bay));
  return Array.from({ length: count }, (_, i) => make(bay * (i + 0.5) + (length - bay * count) / 2 - 0.7));
};
const ring = (points: P[], thickness: number, extra: Partial<Edge>[] = []): Edge[] =>
  points.map((at, i) => ({ at, thickness, ...(extra[i] ?? {}) }));
const len = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const sides = (points: P[]) => points.map((p, i) => len(p, points[(i + 1) % points.length]));
const front = (note: string) => ({ source: 0, role: "geometry" as const, side: "front" as const, note });

export type Benchmark = { id: string; name: string; typology: string; plan: Plan; sources: number; truth: { height: [number, number]; width: [number, number]; forms: number } };

// ------------------------------------------------------------------ A: conventional residence
const houseSides = sides([[0, 0], [12, 0], [12, 9], [0, 9]]);
const A: Benchmark = {
  id: "A-residence", name: "Two-storey family house", typology: "Detached house", sources: 1,
  truth: { height: [8, 10.5], width: [12, 17], forms: 6 },
  plan: {
    title: "Two-storey family house", references: [front("Front elevation: door, porch, three upper windows, gable roof, chimney.")],
    strategy: { typology: "Detached family house", composition: "bilateral", primary: "House", assemblies: [
      { name: "House", role: "primary-mass", method: "perimeter-walls" },
      { name: "Roof", parent: "House", role: "roof-system", method: "perimeter-walls" },
      { name: "Porch", parent: "House", role: "circulation", method: "sweep" },
      { name: "Rear balcony", parent: "House", role: "secondary-mass", method: "sweep" },
      { name: "Chimney", parent: "House", role: "vertical-element", method: "component" },
      { name: "Garden", role: "landscape", method: "repetition" },
    ] },
    levels: [
      { name: "Ground floor", height: 3.0, slabThickness: 0.25, perimeter: ring([[0, 0], [12, 0], [12, 9], [0, 9]], 0.3, [
        { visibleIn: [0], openings: [window(1.2, 1.6, 1.5, 0.9, [0]), door(5.45, 1.1, 2.3, [0]), window(8.6, 2.0, 1.5, 0.9, [0])].map((o, i) => i === 1 ? { ...o, entrySteps: { rise: 0.45, run: 1.2 } } : o) },
        { openings: [window(2.5), window(6)] },
        { openings: [{ kind: "door", offset: 2, width: 3, height: 2.4, sill: 0, assembly: "glazed" }, window(7.5, 2)] },
        { openings: [window(3), window(6.2, 1)] },
      ]), partitions: [{ a: [6, 0.15], b: [6, 5], thickness: 0.12 }, { a: [0.15, 5.5], b: [6, 5.5], thickness: 0.12, openings: [door(3.6, 0.9, 2.1)] }] },
      { name: "Upper floor", height: 2.9, slabThickness: 0.22, perimeter: ring([[0, 0], [12, 0], [12, 9], [0, 9]], 0.3, [
        { visibleIn: [0], openings: rhythm(houseSides[0], 4, (o) => window(o, 1.4, 1.3, 0.9, [0])) },
        { openings: [window(3.8, 1.2)] },
        { openings: [{ kind: "door", offset: 4.5, width: 1.8, height: 2.2, sill: 0, assembly: "glazed" }, window(8.5, 1.4)] },
        { openings: [window(3.8, 1.2)] },
      ]), voids: [[[1.2, 6.0], [5.4, 6.0], [5.4, 7.2], [1.2, 7.2]]] },
    ],
    stairs: [{ name: "Main stair", from: 0, path: [[1.4, 6.6], [5.1, 6.6]], width: 1.0 }],
    columns: [{ level: 0, at: [4.6, -1.6], radius: 0.11, visibleIn: [0] }, { level: 0, at: [7.4, -1.6], radius: 0.11, visibleIn: [0] }],
    pergolas: [{ name: "Garden pergola", level: 0, path: [[13.9, 1.5], [13.9, 7.5]], width: 2.8, height: 2.5 }],
    roof: { kind: "gable", pitchDeg: 34, slopeAxis: "y", visibleIn: [0] },
    materials: { floor: "#b89a76", walls: "#ece4d6", ceiling: "#f2eee7", roof: "#4a4d52" },
    forms: [
      { label: "Porch canopy", kind: "sweep", role: "canopy", assembly: "Porch", level: 0, offset: 2.76, curve: "polyline",
        points: [[4.3, -0.9], [7.7, -0.9]], width: 2.0, height: 0.24, visibleIn: [0], finish: { material: "timber" } },
      { label: "Rear balcony slab", kind: "sweep", role: "balcony", assembly: "Rear balcony", level: 1, curve: "polyline",
        points: [[3.2, 9.75], [8.8, 9.75]], width: 1.5, height: 0.2 },
      { label: "Rear balcony rail", kind: "sweep", role: "rail", assembly: "Rear balcony", on: "Rear balcony slab", curve: "polyline",
        points: [[3.2, 10.45], [8.8, 10.45]], width: 0.05, height: 1.0 },
    ],
    components: [
      { label: "Chimney", type: "tower", assembly: "Chimney", level: 0, at: [10.4, 6.2], radius: 0.5, topRadius: 0.5, height: 9.6, sides: 4, shape: "flat", capHeight: 0.15, finish: { material: "brick" } },
      { label: "Front plinth", type: "plinth", assembly: "House", level: 0, offset: -0.45, at: [6, 4.5], width: 12.4, depth: 9.4, count: 1, stepHeight: 0.45, inset: 0, shape: "rectangle", finish: { material: "stone" } },
      { label: "Eaves cornice", type: "moulding", assembly: "Roof", level: 1, offset: 2.6, at: [6, 4.5], outline: [[-6.15, -4.65], [6.15, -4.65], [6.15, 4.65], [-6.15, 4.65]], shape: "cornice", size: 0.3, finish: { material: "plaster" } },
    ],
    assumptions: ["Rear and side openings are proposed in the façade's language.", "Interior partitions are indicative."],
  },
};

// ------------------------------------------------------------------ B: multistorey wings
const lShape: P[] = [[0, 0], [30, 0], [30, 12], [12, 12], [12, 26], [0, 26]];
const lSides = sides(lShape);
const storey = (name: string, height: number, ground: boolean, voids?: P[][]): Plan["levels"][number] => ({
  name, height, slabThickness: 0.28, ...(voids ? { voids } : {}),
  perimeter: ring(lShape, 0.3, lSides.map((length, i) => i === 1 ? { glazed: true, ...(ground ? { openings: [door(4.6, 2.4, 2.6)] } : {}) } : {
    ...(i === 0 ? { visibleIn: [0] } : {}),
    openings: ground && i === 0 ? [door(13.8, 2.4, 2.8, [0]), ...rhythm(12, 3, (o) => window(o, 2.2, 2.4, 0.3, [0])), ...rhythm(12, 3, (o) => window(o + 17.5, 2.2, 2.4, 0.3, [0]))]
      : rhythm(length, 3, (o) => window(o, 1.6, 1.6, 0.85, i === 0 ? [0] : undefined)),
  })),
});
const core: P[] = [[13.2, 2.4], [14.8, 2.4], [14.8, 9.2], [13.2, 9.2]];
const B: Benchmark = {
  id: "B-multistorey", name: "Four-storey apartment wings", typology: "Mid-rise apartments", sources: 1,
  truth: { height: [13.5, 15.5], width: [30, 33], forms: 9 },
  plan: {
    title: "Four-storey apartment wings", references: [front("Street elevation with shopfronts, balconies and a glazed end wall.")],
    strategy: { typology: "Mid-rise apartment building", composition: "asymmetric", primary: "Wings", assemblies: [
      { name: "Wings", role: "primary-mass", method: "perimeter-walls" },
      { name: "Balconies", parent: "Wings", role: "repetitive-detail", method: "sweep" },
      { name: "Structure", parent: "Wings", role: "vertical-element", method: "repetition" },
      { name: "Crown", parent: "Wings", role: "ornament", method: "component" },
    ] },
    levels: [storey("Ground", 4.2, true), storey("First", 3.2, false, [core]), storey("Second", 3.2, false, [core]), storey("Third", 3.2, false, [core])],
    stairs: [0, 1, 2].map((from) => ({ name: `Core stair ${from + 1}`, from, path: [[14, 2.39] as P, [14, 8.6] as P], width: 1.2 })),
    columns: [0, 1, 2, 3].flatMap((level) => [[6, 6], [18, 6], [24, 6], [6, 19]].map((at) => ({ level, at: at as P, radius: 0.25 }))),
    roof: { kind: "flat", pitchDeg: 0 },
    materials: { floor: "#b9b2a9", walls: "#d9cfc2", ceiling: "#efebe5", roof: "#6b6f72" },
    forms: [1, 2, 3].flatMap((level) => [
      { label: `Balcony ${level}`, kind: "sweep" as const, role: "balcony" as const, assembly: "Balconies", level, curve: "polyline" as const,
        points: [[2, -0.8], [11, -0.8]] as P[], width: 1.6, height: 0.22, visibleIn: [0] },
      { label: `Balcony rail ${level}`, kind: "sweep" as const, role: "rail" as const, assembly: "Balconies", on: `Balcony ${level}`, curve: "polyline" as const,
        points: [[2, -1.55], [11, -1.55]] as P[], width: 0.05, height: 1.05 },
      { label: `Balcony east ${level}`, kind: "sweep" as const, role: "balcony" as const, assembly: "Balconies", level, curve: "polyline" as const,
        points: [[19, -0.8], [28, -0.8]] as P[], width: 1.6, height: 0.22, visibleIn: [0] },
    ]).slice(0, 8),
    components: [
      { label: "Roof cornice", type: "moulding", assembly: "Crown", level: 3, offset: 3.2, at: [0, 0], outline: lShape.map(([x, y]) => [x - 0.15 * Math.sign(x - 10), y]) as P[], shape: "cornice", size: 0.5 },
    ],
    assumptions: ["Floor-to-floor heights are estimated from the street elevation.", "The core stair is drawn as one flight per storey."],
  },
};

// ------------------------------------------------------------------ C: curvilinear school
const C: Benchmark = {
  id: "C-curvilinear", name: "Curvilinear primary school", typology: "School", sources: 1,
  truth: { height: [7.5, 10], width: [24, 30], forms: 4 },
  plan: {
    title: "Curvilinear primary school", references: [front("Curved glazed front, louvres and a wrapping canopy.")],
    strategy: { typology: "Primary school pavilion", composition: "radial", primary: "Classrooms", assemblies: [
      { name: "Classrooms", role: "primary-mass", method: "perimeter-walls" },
      { name: "Shading", parent: "Classrooms", role: "envelope", method: "sweep" },
      { name: "Circulation", parent: "Classrooms", role: "circulation", method: "sweep" },
    ] },
    levels: [
      { name: "Ground", height: 4, slabThickness: 0.3, perimeter: [
        { at: [0, 0], thickness: 0.25, curveOffset: 5, glazed: true, visibleIn: [0], openings: [{ kind: "door", offset: 13, width: 2.4, height: 2.6, sill: 0, assembly: "glazed", visibleIn: [0] }] },
        { at: [24, 0], thickness: 0.3, openings: [window(3, 2), window(8, 2)] },
        { at: [24, 14], thickness: 0.3, curveOffset: 2, openings: rhythm(24, 4, (o) => window(o, 2.2, 1.6, 0.8)) },
        { at: [0, 14], thickness: 0.3, openings: [window(3, 2), window(8, 2)] },
      ], partitions: [
        { a: [6, 0.2], b: [6, 9], thickness: 0.15, openings: [door(6.5, 1)] },
        { a: [18, 0.2], b: [18, 9], thickness: 0.15, openings: [door(6.5, 1)] },
        { a: [0.2, 9], b: [23.8, 9], thickness: 0.15, curveOffset: 1.5, openings: [door(3, 1), door(11.5, 1.6), door(20, 1)] },
      ] },
      { name: "Upper", height: 3.6, slabThickness: 0.3, voids: [[[9.5, 9.6], [14.5, 9.6], [14.5, 12.6], [9.5, 12.6]]], perimeter: [
        { at: [2, 1.5], thickness: 0.25, curveOffset: 3.8, glazed: true, visibleIn: [0] },
        { at: [22, 1.5], thickness: 0.3, openings: [window(4, 2)] },
        { at: [22, 13], thickness: 0.3, curveOffset: 1.6, openings: rhythm(20, 4, (o) => window(o, 2.2, 1.6, 0.8)) },
        { at: [2, 13], thickness: 0.3, openings: [window(4, 2)] },
      ] },
    ],
    stairs: [{ name: "Curved stair", from: 0, path: [[8, 11.5], [9.4, 10.6], [11, 10.2], [12.6, 10.4], [13.9, 11.2]], width: 1.4 }],
    roof: { kind: "flat", pitchDeg: 0 },
    materials: { floor: "#c9b79c", walls: "#f1ece2", ceiling: "#f6f3ee", roof: "#59656a" },
    forms: [
      { label: "Wrapping canopy", kind: "sweep", role: "canopy", assembly: "Circulation", level: 0, offset: 3.75, curve: "arc",
        points: [[-1.2, -0.3], [12, -6.3], [25.2, -0.3]], width: 2.6, height: 0.25, visibleIn: [0] },
      { label: "Front louvres", kind: "sweep", role: "screen", assembly: "Shading", level: 1, offset: 0.3, curve: "arc",
        points: [[1.6, 0.6], [12, -3.1], [22.4, 0.6]], width: 0.45, height: 2.9, repeat: 0.7, finish: { material: "timber" } },
      { label: "Upper roof canopy", kind: "sweep", role: "canopy", assembly: "Classrooms", level: 1, offset: 3.6, curve: "arc",
        points: [[1.0, 1.0], [12, -3.4], [23.0, 1.0]], width: 1.8, height: 0.22 },
      { label: "Courtyard bench", kind: "sweep", role: "rail", assembly: "Circulation", level: 0, curve: "spline",
        points: [[3, 16.5], [8, 17.5], [14, 16.8], [21, 17.6]], width: 0.5, height: 0.45, finish: { material: "timber" } },
    ],
    assumptions: ["The rear wall curve is inferred from the plan's symmetry.", "Classroom partitions are indicative."],
  },
};

// ------------------------------------------------------------------ D: organic pavilion
const blob: P[] = Array.from({ length: 12 }, (_, i) => {
  const t = 2 * Math.PI * i / 12, r = 11 + 2.2 * Math.sin(2 * t) + 1.2 * Math.cos(3 * t);
  return [Number((r * 1.35 * Math.cos(t)).toFixed(2)), Number((r * Math.sin(t)).toFixed(2))];
});
const grow = (points: P[], k: number, dx = 0, dy = 0) => points.map(([x, y]) => [Number((x * k + dx).toFixed(2)), Number((y * k + dy).toFixed(2))] as P);
const D: Benchmark = {
  id: "D-organic", name: "Organic cultural pavilion", typology: "Pavilion", sources: 1,
  truth: { height: [9.5, 12], width: [40, 60], forms: 4 },
  plan: {
    title: "Organic cultural pavilion", references: [front("A flowing roof over a glazed ground floor, with a shell annex.")],
    strategy: { typology: "Cultural pavilion", composition: "freeform", primary: "Hall", assemblies: [
      { name: "Hall", role: "primary-mass", method: "perimeter-walls" },
      { name: "Flowing roof", parent: "Hall", role: "roof-system", method: "loft" },
      { name: "Shell annex", role: "secondary-mass", method: "revolve" },
      { name: "Approach", role: "circulation", method: "sweep" },
    ] },
    levels: [{ name: "Hall", height: 5.5, slabThickness: 0.35, perimeter: ring(blob, 0.25, blob.map((_, i) => ({
      glazed: i % 3 !== 0, ...(i === 9 ? { visibleIn: [0], openings: [{ kind: "door" as const, offset: 1.5, width: 2.4, height: 2.8, sill: 0, assembly: "glazed" as const }] } : {}),
      ...(i % 3 === 0 ? { finish: { material: "concrete" as const } } : {}),
    }))) }],
    roof: { kind: "none", pitchDeg: 0 },
    materials: { floor: "#c8c2b8", walls: "#e9e4dc", ceiling: "#f1ede6", roof: "#e7e3dc" },
    forms: [
      { label: "Flowing roof", kind: "loft", role: "roof", assembly: "Flowing roof", level: 0, offset: 5.5, visibleIn: [0],
        finish: { material: "concrete", color: "#d3d1c8" }, smooth: true, profiles: [
        { elevation: 0, outline: grow(blob, 1.12) },
        { elevation: 1.6, outline: grow(blob, 0.92, 1.5, 0.8) },
        { elevation: 3.2, outline: grow(blob, 0.62, 3, 1.4) },
        { elevation: 4.4, outline: grow(blob, 0.28, 4.2, 1.8) },
      ] },
      { label: "Shell annex", kind: "revolve", role: "shell", assembly: "Shell annex", level: 0, center: [28, -6], angle: 300,
        profile: [[0, 0], [7, 0], [7.2, 1.5], [6.4, 4.2], [4.6, 6.6], [2.2, 8], [0, 8.4]] },
      { label: "Approach canopy", kind: "sweep", role: "canopy", assembly: "Approach", level: 0, offset: 3.4, curve: "spline",
        finish: { material: "concrete", color: "#d3d1c8" },
        points: [[-6, -13], [2, -17], [12, -15.5], [22, -11]], width: 3.2, endWidth: 1.6, height: 0.3, endHeight: 0.18, visibleIn: [0] },
      { label: "Approach columns", kind: "sweep", role: "screen", assembly: "Approach", level: 0, curve: "spline",
        points: [[-6, -13], [2, -17], [12, -15.5], [22, -11]], width: 0.25, height: 3.4, repeat: 3.4 },
    ],
    assumptions: ["The roof's crown position is inferred from the front silhouette.", "The annex interior is not modelled."],
  },
};

// ------------------------------------------------------------------ E: monumental mausoleum
const hall: P[] = [[-12, -12], [12, -12], [12, 12], [-12, 12]];
const E: Benchmark = {
  id: "E-monument", name: "Domed mausoleum on a terrace", typology: "Funerary monument", sources: 1,
  truth: { height: [40, 46], width: [62, 66], forms: 22 },
  plan: {
    title: "Domed mausoleum on a terrace", references: [front("Front elevation: onion dome on a drum, pointed iwan, chhatris, four minarets.")],
    strategy: { typology: "Domed funerary monument", composition: "axial-symmetric", primary: "Hall", assemblies: [
      { name: "Terrace", role: "primary-mass", method: "component", rationale: "The raised plinth carries the hall and minarets." },
      { name: "Hall", parent: "Terrace", role: "primary-mass", method: "perimeter-walls" },
      { name: "Dome system", parent: "Hall", role: "roof-system", method: "revolve", rationale: "Drum on the hall, dome on the drum, finial on the dome." },
      { name: "Chhatris", parent: "Hall", role: "vertical-element", method: "repetition" },
      { name: "Minarets", parent: "Terrace", role: "vertical-element", method: "repetition" },
      { name: "Portals", parent: "Hall", role: "openings", method: "component" },
      { name: "Ornament", parent: "Hall", role: "ornament", method: "component" },
    ] },
    levels: [{ name: "Hall", height: 16, slabThickness: 0.5, perimeter: ring(hall, 1.2, [{ visibleIn: [0], finish: { material: "marble" } },
      { finish: { material: "marble" } }, { finish: { material: "marble" } }, { finish: { material: "marble" } }]) }],
    roof: { kind: "flat", pitchDeg: 0 },
    materials: { floor: "#d9d3c7", walls: "#f0ebe2", ceiling: "#f0ebe2", roof: "#f0ebe2" },
    components: [
      { label: "Terrace", type: "plinth", assembly: "Terrace", level: 0, offset: -2.4, at: [0, 0], width: 62, depth: 62, count: 2, stepHeight: 1.2, inset: 2.5, finish: { material: "sandstone" } },
      { label: "Drum", type: "drum", assembly: "Dome system", at: [0, 0], radius: 8, height: 6, count: 8, arch: "pointed", openingWidth: 1.4, openingHeight: 3.8, finish: { material: "marble" }, visibleIn: [0] },
      { label: "Main dome", type: "dome", assembly: "Dome system", on: "Drum", at: [0, 0], radius: 8.3, rise: 16, shape: "onion", finial: 3.4, finish: { material: "marble" }, visibleIn: [0] },
      { label: "Chhatri columns", type: "colonnade", assembly: "Chhatris", level: 0, offset: 16, at: [-8.6, -8.6], mirror: "xy", count: 8, radius: 0.16, height: 2.6, ring: 1.6, entablature: 0.35, shape: "lotus", finish: { material: "marble" } },
      { label: "Chhatri dome", type: "dome", assembly: "Chhatris", on: "Chhatri columns", at: [-8.6, -8.6], mirror: "xy", radius: 2.1, rise: 2.4, shape: "onion", finial: 0.9, finish: { material: "marble" } },
      { label: "Minaret", type: "tower", assembly: "Minarets", level: 0, at: [-27, -27], mirror: "xy", radius: 1.5, topRadius: 1.15, height: 36, sides: 0, bands: 3,
        balconies: [{ height: 12, projection: 0.9 }, { height: 24, projection: 0.8 }, { height: 34.5, projection: 0.7 }], shape: "dome", capHeight: 2.6, finial: 1.2, finish: { material: "marble" }, visibleIn: [0] },
      { label: "Portal", type: "gateway", assembly: "Portals", level: 0, at: [0, -12.8], radial: 4, about: [0, 0], width: 11, height: 15.5, depth: 1.6, span: 6.4, springing: 7.5, arch: "pointed", blind: true, finish: { material: "marble" }, visibleIn: [0] },
      { label: "Portal screen", type: "screen", assembly: "Ornament", level: 0, offset: 0.6, at: [0, -12.1], width: 3.2, height: 5.6, depth: 0.1, shape: "star", cell: 0.32, arch: "pointed", finish: { material: "marble" } },
      { label: "Parapet", type: "moulding", assembly: "Ornament", level: 0, offset: 16, at: [0, 0], outline: [[-12.6, -12.6], [12.6, -12.6], [12.6, 12.6], [-12.6, 12.6]], shape: "crenellation", size: 0.8, finish: { material: "marble" } },
      { label: "Hall cornice", type: "moulding", assembly: "Ornament", level: 0, offset: 15.2, at: [0, 0], outline: [[-12.6, -12.6], [12.6, -12.6], [12.6, 12.6], [-12.6, 12.6]], shape: "chhajja", size: 0.5, finish: { material: "marble" } },
    ],
    assumptions: ["Rear and side portals repeat the front by the monument's symmetry.", "Interior chambers and inlay are not modelled; the marble surface is a material, not carved detail."],
  },
};

// ------------------------------------------------------------------ F: complex historical courtyard
const prayer: P[] = [[0, 30], [40, 30], [40, 48], [0, 48]];
const F: Benchmark = {
  id: "F-courtyard", name: "Courtyard mosque with arcades and vaults", typology: "Congregational mosque", sources: 2,
  truth: { height: [32, 42], width: [44, 52], forms: 18 },
  plan: {
    title: "Courtyard mosque with arcades and vaults",
    references: [front("Courtyard gateway, arcades and the prayer-hall dome."), { source: 1, role: "geometry", side: "left", note: "Square minaret and the west riwaq." }],
    strategy: { typology: "Courtyard mosque", composition: "axial-symmetric", primary: "Prayer hall", assemblies: [
      { name: "Prayer hall", role: "primary-mass", method: "perimeter-walls" },
      { name: "Dome system", parent: "Prayer hall", role: "roof-system", method: "revolve" },
      { name: "Hall vaults", parent: "Prayer hall", role: "roof-system", method: "component" },
      { name: "Portico", parent: "Prayer hall", role: "repetitive-detail", method: "repetition" },
      { name: "Courtyard", role: "secondary-mass", method: "component" },
      { name: "Riwaqs", parent: "Courtyard", role: "repetitive-detail", method: "repetition" },
      { name: "Minaret", role: "vertical-element", method: "component" },
      { name: "Gateway", parent: "Courtyard", role: "openings", method: "component" },
    ] },
    levels: [{ name: "Prayer hall", height: 10, slabThickness: 0.4, perimeter: ring(prayer, 0.9, [
      { visibleIn: [0], openings: [8, 15, 22.6, 29].map((o) => ({ ...door(o, 2.4, 4.2), assembly: "open" as const })) },
      { openings: [window(7, 1.6, 2.8, 3), window(12, 1.6, 2.8, 3)] },
      { openings: rhythm(40, 5, (o) => window(o, 1.6, 2.8, 3.5)) },
      { visibleIn: [1], openings: [window(7, 1.6, 2.8, 3), window(12, 1.6, 2.8, 3)] },
    ]) }],
    roof: { kind: "flat", pitchDeg: 0 },
    materials: { floor: "#cdbfa6", walls: "#d9c3a0", ceiling: "#eee3d0", roof: "#d9c3a0" },
    components: [
      { label: "Drum", type: "drum", assembly: "Dome system", at: [20, 39], radius: 6.2, height: 3.4, count: 12, arch: "pointed", openingWidth: 1.1, openingHeight: 2.4, finish: { material: "sandstone" }, visibleIn: [0] },
      { label: "Prayer dome", type: "dome", assembly: "Dome system", on: "Drum", at: [20, 39], radius: 6.4, rise: 8.5, shape: "pointed", count: 24, finial: 2.2, finish: { material: "sandstone" }, visibleIn: [0] },
      { label: "Hall vault", type: "vault", assembly: "Hall vaults", at: [7, 39], length: 12, span: 9, thickness: 0.45, shape: "pointed", mirror: "x", about: [20, 39], finish: { material: "terracotta" } },
      { label: "Portico", type: "colonnade", assembly: "Portico", level: 0, at: [20, 28.2], length: 38, count: 12, radius: 0.42, height: 8.8, entablature: 1.2, shape: "corinthian", finish: { material: "marble" }, visibleIn: [0] },
      { label: "West riwaq", type: "arcade", assembly: "Riwaqs", level: 0, at: [0.4, 15], rotation: 90, length: 26, count: 7, depth: 0.9, height: 6.4, springing: 3.4, pierWidth: 1.0, arch: "horseshoe", finish: { material: "sandstone" }, visibleIn: [1] },
      { label: "East riwaq", type: "arcade", assembly: "Riwaqs", level: 0, at: [39.6, 15], rotation: 90, length: 26, count: 7, depth: 0.9, height: 6.4, springing: 3.4, pierWidth: 1.0, arch: "horseshoe", finish: { material: "sandstone" } },
      { label: "South riwaq west", type: "arcade", assembly: "Riwaqs", level: 0, at: [8, 0.4], length: 15, count: 4, depth: 0.9, height: 6.4, springing: 3.4, pierWidth: 1.0, arch: "horseshoe", finish: { material: "sandstone" }, visibleIn: [0] },
      { label: "South riwaq east", type: "arcade", assembly: "Riwaqs", level: 0, at: [32, 0.4], length: 15, count: 4, depth: 0.9, height: 6.4, springing: 3.4, pierWidth: 1.0, arch: "horseshoe", finish: { material: "sandstone" } },
      { label: "West riwaq vault", type: "vault", assembly: "Riwaqs", level: 0, offset: 6.4, at: [-1.8, 15], rotation: 90, length: 26, span: 4, thickness: 0.3, shape: "barrel", finish: { material: "terracotta" } },
      { label: "East riwaq vault", type: "vault", assembly: "Riwaqs", level: 0, offset: 6.4, at: [41.8, 15], rotation: 90, length: 26, span: 4, thickness: 0.3, shape: "barrel", finish: { material: "terracotta" } },
      { label: "Gateway", type: "gateway", assembly: "Gateway", level: 0, at: [20, 0], width: 10, height: 13, depth: 3, span: 5, springing: 6, arch: "ogee", finish: { material: "sandstone" }, visibleIn: [0] },
      { label: "Minaret", type: "tower", assembly: "Minaret", level: 0, at: [-3.5, -3.5], radius: 2.2, topRadius: 1.8, height: 30, sides: 4, bands: 4,
        balconies: [{ height: 14, projection: 0.8 }, { height: 26, projection: 0.7 }], shape: "pointed", capHeight: 5, finial: 1.5, finish: { material: "sandstone" }, visibleIn: [1] },
      { label: "Fountain basin", type: "plinth", assembly: "Courtyard", level: 0, at: [20, 15], width: 7, depth: 7, count: 2, stepHeight: 0.35, inset: 0.8, shape: "octagon", finish: { material: "marble" } },
      { label: "Fountain kiosk columns", type: "colonnade", assembly: "Courtyard", on: "Fountain basin", at: [20, 15], count: 8, radius: 0.18, height: 3.2, ring: 2.2, entablature: 0.4, shape: "doric", finish: { material: "marble" } },
      { label: "Fountain kiosk dome", type: "dome", assembly: "Courtyard", on: "Fountain kiosk columns", at: [20, 15], radius: 2.7, rise: 2.4, shape: "hemispherical", finial: 0.6, finish: { material: "metal", color: "#5f7d72" } },
      { label: "Hall cornice", type: "moulding", assembly: "Prayer hall", level: 0, offset: 9.4, at: [20, 39], outline: [[-20.4, -9.4], [20.4, -9.4], [20.4, 9.4], [-20.4, 9.4]], shape: "cyma", size: 0.6, finish: { material: "sandstone" } },
      { label: "Hall parapet", type: "moulding", assembly: "Prayer hall", level: 0, offset: 10, at: [20, 39], outline: [[-20.4, -9.4], [20.4, -9.4], [20.4, 9.4], [-20.4, 9.4]], shape: "crenellation", size: 0.7, finish: { material: "sandstone" } },
    ],
    assumptions: ["The east riwaq mirrors the observed west riwaq.", "Hall interior columns and the mihrab are not modelled."],
  },
};

// ------------------------------------------------------------------ G: contemporary sculptural tower
const square = (half: number, turnDeg: number, cx = 15, cy = 15): P[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => {
  const t = turnDeg * Math.PI / 180;
  return [Number((cx + half * (x * Math.cos(t) - y * Math.sin(t))).toFixed(3)), Number((cy + half * (x * Math.sin(t) + y * Math.cos(t))).toFixed(3))] as P;
});
const G: Benchmark = {
  id: "G-sculptural", name: "Twisting sculptural tower", typology: "Office tower", sources: 1,
  truth: { height: [125, 132], width: [30, 44], forms: 4 },
  plan: {
    title: "Twisting sculptural tower", references: [front("A tower rotating through 90 degrees over a glazed podium.")],
    strategy: { typology: "Twisting office tower", composition: "stacked", primary: "Tower", assemblies: [
      { name: "Podium", role: "primary-mass", method: "perimeter-walls" },
      { name: "Tower", parent: "Podium", role: "primary-mass", method: "loft", rationale: "A rotating square cannot be built from vertical wall extrusion." },
      { name: "Crown", parent: "Tower", role: "ornament", method: "loft" },
      { name: "Entrance", parent: "Podium", role: "circulation", method: "sweep" },
    ] },
    levels: [{ name: "Podium", height: 7, slabThickness: 0.4, perimeter: ring([[0, 0], [30, 0], [30, 30], [0, 30]], 0.3, [
      { glazed: true, visibleIn: [0], openings: [{ kind: "door", offset: 13.5, width: 3, height: 3.2, sill: 0, assembly: "glazed" }] }, { glazed: true }, { glazed: true }, { glazed: true }]) }],
    roof: { kind: "flat", pitchDeg: 0 },
    materials: { floor: "#bdbab4", walls: "#c4cdd2", ceiling: "#eef0f0", roof: "#7c858a" },
    forms: [
      { label: "Twisting tower", kind: "loft", role: "shell", assembly: "Tower", visibleIn: [0], finish: { material: "glass", color: "#9fb8c4" }, smooth: true, profiles: [
        { elevation: 0, outline: square(10, 0) }, { elevation: 24, outline: square(10.6, 18) }, { elevation: 48, outline: square(10.8, 36) },
        { elevation: 72, outline: square(10.4, 54) }, { elevation: 96, outline: square(9.6, 72) }, { elevation: 118, outline: square(8.4, 90) },
      ] },
      { label: "Crown", kind: "loft", role: "shell", assembly: "Crown", offset: 118, visibleIn: [0], finish: { material: "metal", color: "#b7bcc0" }, profiles: [
        { elevation: 0, outline: square(8.6, 90) }, { elevation: 4, outline: square(6, 100) }, { elevation: 7, outline: square(1.5, 112) },
      ] },
      { label: "Entrance canopy", kind: "sweep", role: "canopy", assembly: "Entrance", level: 0, offset: 4.2, curve: "bezier",
        points: [[6, -1.5], [11, -7], [19, -7], [24, -1.5]], width: 4, endWidth: 2.2, height: 0.35, endHeight: 0.2, visibleIn: [0], finish: { material: "metal" } },
      { label: "Podium fins", kind: "sweep", role: "screen", assembly: "Podium", level: 0, curve: "polyline",
        points: [[30.6, 0.5], [30.6, 29.5]], width: 0.9, height: 7, repeat: 1.5, finish: { material: "metal" } },
    ],
    assumptions: ["Floor plates inside the twisting envelope are not modelled.", "The crown height is estimated."],
  },
};

// ------------------------------------------------------------------ H: adaptive reconstruction in two stages
const villaFront: Plan = {
  title: "Hillside villa (front only)", references: [front("Front elevation of a single-storey villa.")],
  strategy: { typology: "Villa", composition: "asymmetric", primary: "Villa", assemblies: [
    { name: "Villa", role: "primary-mass", method: "perimeter-walls" },
    { name: "Terrace", parent: "Villa", role: "landscape", method: "component" },
  ] },
  levels: [{ name: "Ground", height: 3.2, slabThickness: 0.25, perimeter: ring([[0, 0], [16, 0], [16, 10], [0, 10]], 0.3, [
    { visibleIn: [0], openings: [window(1.5, 2.4, 1.6, 0.8, [0]), door(7.2, 1.4, 2.4, [0]), window(11, 3.2, 2.2, 0.3, [0])] },
    { openings: [window(4, 1.4)] }, { openings: [window(6, 2)] }, { openings: [window(4, 1.4)] },
  ]) }],
  roof: { kind: "shed", pitchDeg: 8, slopeAxis: "y", visibleIn: [0] },
  materials: { floor: "#b79e80", walls: "#ede6da", ceiling: "#f3efe8", roof: "#55595c" },
  components: [{ label: "Front terrace", type: "plinth", assembly: "Terrace", level: 0, offset: -0.6, at: [8, -1.5], width: 18, depth: 3, count: 2, stepHeight: 0.3, inset: 0.4, finish: { material: "stone" }, visibleIn: [0] }],
  assumptions: ["The rear, sides and roof slope direction are inferred from the front alone."],
};
const villaBoth: Plan = {
  ...structuredClone(villaFront), title: "Hillside villa (front and rear)",
  references: [...villaFront.references, { source: 1, role: "geometry", side: "rear", note: "Rear elevation: an upper studio over the east half." }],
  levels: [
    { ...structuredClone(villaFront.levels[0]), voids: undefined },
    { name: "Studio", height: 3.0, slabThickness: 0.25, visibleIn: [1], perimeter: ring([[8, 2], [16, 2], [16, 10], [8, 10]], 0.3, [
      { openings: [window(2, 1.6)] }, { openings: [window(3, 2)] },
      { visibleIn: [1], openings: [{ kind: "door", offset: 2.5, width: 3.2, height: 2.4, sill: 0, assembly: "glazed", visibleIn: [1] }] }, { openings: [window(3, 1.4)] },
    ]) },
  ],
  roof: { kind: "flat", pitchDeg: 0, visibleIn: [1] },
  forms: [{ label: "Studio balcony", kind: "sweep", role: "balcony", level: 1, curve: "polyline", points: [[9, 10.8], [15, 10.8]], width: 1.6, height: 0.2, visibleIn: [1] }],
};
villaBoth.levels[0].perimeter[2] = { ...villaBoth.levels[0].perimeter[2], visibleIn: [1], openings: [door(3, 2.6, 2.4, [1]), window(9, 2, 1.6, 0.8, [1])] };
const H: Benchmark = {
  id: "H-adaptive", name: "Villa refined by a second reference", typology: "Villa", sources: 2,
  truth: { height: [6, 7], width: [16, 19], forms: 2 },
  plan: villaBoth,
};

export const benchmarks: Benchmark[] = [A, B, C, D, E, F, G, H];
export const adaptiveStages = { first: villaFront, second: villaBoth };
