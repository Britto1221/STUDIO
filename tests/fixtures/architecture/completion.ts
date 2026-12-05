import type { ConstructionPlan } from "../../../src/lib/vision/construction-schema";
import type { Benchmark } from "./benchmarks";

// Design-completion benchmarks I–Q: what the planner must produce from an incomplete input, usually one front
// elevation. Only the drawn side carries openings; the brief's side treatments, library concepts and the
// deterministic development engine complete the rest. Hand-authored stand-ins for planner output: nothing in the
// engine refers to them, and each uses only generic parameters any plan could give.

type Plan = ConstructionPlan;
type Edge = Plan["levels"][number]["perimeter"][number];
type Opening = NonNullable<Edge["openings"]>[number];
type P = [number, number];

const win = (offset: number, width: number, height: number, sill: number, recess = 0.1): Opening =>
  ({ kind: "window", offset, width, height, sill, assembly: "glazed", recess, visibleIn: [0] });
const door = (offset: number, width: number, height: number, assembly: Opening["assembly"] = "solid"): Opening =>
  ({ kind: "door", offset, width, height, sill: 0, assembly, visibleIn: [0] });
const rect = (w: number, d: number, cx = 0, cy = 0): P[] => [[cx - w / 2, cy - d / 2], [cx + w / 2, cy - d / 2], [cx + w / 2, cy + d / 2], [cx - w / 2, cy + d / 2]];
/** A perimeter whose first wall is the drawn front; the others are left for development. */
const ring = (points: P[], thickness: number, front: Opening[], material?: Edge["finish"]): Edge[] =>
  points.map((at, i) => ({ at, thickness, ...(material ? { finish: material } : {}), ...(i === 0 ? { visibleIn: [0], openings: front } : {}) }));
const frontRef = (note: string) => ({ source: 0, role: "geometry" as const, side: "front" as const, note });
/** Openings at a regular bay along a front of the given length, centred. */
const bays = (length: number, bay: number, make: (offset: number) => Opening, skip: number[] = []): Opening[] => {
  const count = Math.floor(length / bay);
  const start = (length - count * bay) / 2;
  return Array.from({ length: count }, (_, i) => i).filter((i) => !skip.includes(i)).map((i) => make(start + i * bay + bay / 2 - 0.5 * (make(0).width)));
};

// ------------------------------------------------------------------ I: Mughal front elevation alone
const I: Benchmark = {
  id: "I-mughal-front", name: "Mughal tomb from its front elevation", typology: "Funerary monument", sources: 1,
  truth: { height: [36, 42], width: [56, 60], forms: 37 },
  plan: {
    title: "Mughal tomb from its front elevation", references: [frontRef("Front elevation: pishtaq with a pointed iwan, two tiers of arched alcoves, onion dome on a drum, corner chhatris, minarets.")],
    design: { intent: "A symmetrical tomb on a raised terrace, completed on every side from its single front.", confirmed: ["Front elevation and its arched bays", "Onion dome on a drum", "Corner chhatris and minarets"],
      missing: ["Side and rear elevations", "Plan depth", "Terrace extent"], styles: ["mughal"], principles: ["symmetry", "axis", "hierarchy", "rhythm"],
      roofStrategy: "Flat roof terrace carrying the drum, dome and chhatris", materialStrategy: "White marble on a red sandstone terrace",
      sides: { left: "continue", right: "continue", rear: "mirror" } },
    strategy: { typology: "Mughal tomb", composition: "axial-symmetric", primary: "Hall", assemblies: [
      { name: "Terrace", role: "primary-mass", method: "component" }, { name: "Hall", parent: "Terrace", role: "primary-mass", method: "perimeter-walls" },
      { name: "Dome system", parent: "Hall", role: "roof-system", method: "revolve" }, { name: "Portals", parent: "Hall", role: "openings", method: "component" },
      { name: "Ornament", parent: "Hall", role: "ornament", method: "component" },
    ] },
    levels: [{ name: "Hall", height: 15, slabThickness: 0.5, perimeter: ring(rect(28, 28), 1.2,
      [win(2.2, 2.2, 4.2, 1.2), win(6.4, 2.2, 4.2, 1.2), door(12.2, 3.6, 7.2, "open"), win(19.4, 2.2, 4.2, 1.2), win(23.6, 2.2, 4.2, 1.2)], { material: "marble" }) }],
    roof: { kind: "flat", pitchDeg: 0 },
    materials: { floor: "#d9d3c7", walls: "#f0ebe2", ceiling: "#f0ebe2", roof: "#f0ebe2" },
    components: [
      { label: "Terrace", type: "plinth", assembly: "Terrace", level: 0, offset: -2.4, at: [0, 0], width: 58, depth: 58, count: 2, stepHeight: 1.2, inset: 2, finish: { material: "sandstone" } },
      { label: "Portal", type: "gateway", assembly: "Portals", level: 0, at: [0, -15], radial: 4, about: [0, 0], width: 10.4, height: 17, depth: 2.4, span: 6.6, springing: 8, arch: "pointed", blind: true, layers: 2, framed: true, finish: { material: "marble" }, visibleIn: [0] },
      { label: "Upper alcove", type: "gateway", assembly: "Portals", level: 0, offset: 7, at: [-9.2, -14.4], mirror: "x", about: [0, 0], radial: 4, width: 5.2, height: 6.6, depth: 0.8, span: 3, springing: 3.4, arch: "pointed", blind: true, layers: 1, finish: { material: "marble" }, visibleIn: [0] },
      { label: "Drum", type: "drum", assembly: "Dome system", at: [0, 0], radius: 7.5, height: 5, count: 8, arch: "pointed", openingWidth: 1.4, openingHeight: 3, finish: { material: "marble" }, visibleIn: [0] },
      { label: "Main dome", type: "dome", assembly: "Dome system", on: "Drum", at: [0, 0], radius: 7.8, rise: 14, shape: "onion", finial: 3, finish: { material: "marble" }, visibleIn: [0] },
      { label: "Hall cornice", type: "moulding", assembly: "Ornament", level: 0, offset: 14.2, at: [0, 0], outline: rect(29.2, 29.2), shape: "chhajja", size: 0.5, finish: { material: "marble" } },
      { label: "Parapet", type: "moulding", assembly: "Ornament", level: 0, offset: 15, at: [0, 0], outline: rect(29.2, 29.2), shape: "crenellation", size: 0.7, finish: { material: "marble" } },
    ],
    concepts: [
      { concept: "chhatri", label: "Chhatri", at: [-10.5, -10.5], size: 4.2, level: 0, offset: 15, mirror: "xy", about: [0, 0], finish: { material: "marble" }, visibleIn: [0] },
      { concept: "minaret", label: "Minaret", at: [-25, -25], size: 3.6, level: 0, mirror: "xy", about: [0, 0], finish: { material: "marble" }, visibleIn: [0] },
    ],
    assumptions: ["The plan is taken as square, as the front's symmetry and the dome's centring suggest.", "Inlay, calligraphy and interior chambers are not modelled."],
  },
};

// ------------------------------------------------------------------ J: Ottoman domed mosque
const J: Benchmark = {
  id: "J-ottoman", name: "Ottoman domed mosque", typology: "Mosque", sources: 1,
  truth: { height: [48, 54], width: [36, 42], forms: 21 },
  plan: {
    title: "Ottoman domed mosque", references: [frontRef("Front: arcaded portico of small domes, a great central dome over cascading half levels, two pencil minarets.")],
    design: { intent: "A centralised prayer hall under one great dome, entered through a domed portico, with slender minarets marking the corners.",
      confirmed: ["Central dome and drum", "Front portico", "Two minarets"], missing: ["Sides and rear", "Corner domes"], styles: ["ottoman"],
      principles: ["centralised-organisation", "hierarchy", "symmetry"], roofStrategy: "A great dome extended front and back by semidomes, corner domes stepping down", materialStrategy: "Ashlar stone with lead-covered domes",
      sides: { left: "continue", right: "continue", rear: "secondary" } },
    levels: [{ name: "Prayer hall", height: 13, slabThickness: 0.5, perimeter: ring(rect(30, 30), 1.4,
      bays(30, 5, (o) => win(o, 1.8, 3.2, 2.4)).map((cut, i) => (i === 2 ? door(12.6, 3.6, 6.5) : cut)), { material: "stone" }) }],
    roof: { kind: "flat", pitchDeg: 0 },
    materials: { floor: "#cfc6b5", walls: "#dcd3c2", ceiling: "#efe9dd", roof: "#dcd3c2" },
    components: [
      { label: "Drum", type: "drum", at: [0, 0], radius: 10, height: 4, count: 20, arch: "semicircular", openingWidth: 1, openingHeight: 2.2, sides: 20, finish: { material: "stone" }, visibleIn: [0] },
      { label: "Great dome", type: "dome", on: "Drum", at: [0, 0], radius: 10.3, rise: 10, shape: "hemispherical", finial: 2.4, finish: { material: "lead" }, visibleIn: [0] },
      { label: "Semidome", type: "dome", level: 0, offset: 13, at: [0, -7.4], mirror: "y", about: [0, 0], radius: 7.4, rise: 7.4, shape: "hemispherical", half: true, finish: { material: "lead" }, visibleIn: [0] },
      { label: "Corner turret", type: "drum", level: 0, offset: 13, at: [-11, -11], mirror: "xy", about: [0, 0], radius: 2.6, height: 2.2, sides: 8, count: 0, finish: { material: "stone" } },
      { label: "Corner dome", type: "dome", on: "Corner turret", at: [-11, -11], mirror: "xy", about: [0, 0], radius: 2.7, rise: 2.7, shape: "hemispherical", finial: 0.8, finish: { material: "lead" } },
      { label: "Portico", type: "arcade", level: 0, at: [0, -19.5], length: 30, count: 5, depth: 6, height: 9, springing: 3.8, pierWidth: 0.8, arch: "pointed", columns: true, finish: { material: "stone" }, visibleIn: [0] },
      { label: "Portico dome", type: "dome", on: "Portico", at: [-12, -19.5], radius: 2.6, rise: 2.4, shape: "hemispherical", finial: 0.6, finish: { material: "lead" } },
      { label: "Portico dome 2", type: "dome", on: "Portico", at: [-6, -19.5], radius: 2.6, rise: 2.4, shape: "hemispherical", finial: 0.6, finish: { material: "lead" } },
      { label: "Portico dome 3", type: "dome", on: "Portico", at: [0, -19.5], radius: 2.6, rise: 2.4, shape: "hemispherical", finial: 0.6, finish: { material: "lead" } },
      { label: "Portico dome 4", type: "dome", on: "Portico", at: [6, -19.5], radius: 2.6, rise: 2.4, shape: "hemispherical", finial: 0.6, finish: { material: "lead" } },
      { label: "Portico dome 5", type: "dome", on: "Portico", at: [12, -19.5], radius: 2.6, rise: 2.4, shape: "hemispherical", finial: 0.6, finish: { material: "lead" } },
      { label: "Pencil minaret", type: "tower", level: 0, at: [-17.5, -17.5], mirror: "x", about: [0, 0], radius: 1.4, topRadius: 1.2, height: 44, sides: 12, bands: 2,
        balconies: [{ height: 26, projection: 0.7 }, { height: 36, projection: 0.6 }], shape: "cone", capHeight: 7, finial: 1, finish: { material: "stone" }, visibleIn: [0] },
      { label: "Cornice", type: "moulding", level: 0, offset: 12.4, at: [0, 0], outline: rect(31.4, 31.4), shape: "cornice", size: 0.6, finish: { material: "stone" } },
    ],
    assumptions: ["The semidomes' size is proposed from the drum: the front shows only their crowns.", "The portico depth is estimated."],
  },
};

// ------------------------------------------------------------------ K: classical columns
const K: Benchmark = {
  id: "K-classical", name: "Neoclassical civic hall with a portico", typology: "Civic hall", sources: 1,
  truth: { height: [14, 18], width: [34, 38], forms: 4 },
  plan: {
    title: "Neoclassical civic hall with a portico", references: [frontRef("Front: hexastyle ionic portico with pediment on a stepped base, tall windows either side.")],
    design: { intent: "A temple-fronted civic hall: a hexastyle portico on the axis, a calm body of tall windows behind it.", confirmed: ["Portico, order and steps", "Tall windows of the front"],
      missing: ["Body depth", "Sides and rear"], styles: ["neoclassical"], principles: ["symmetry", "proportion", "rhythm", "axis"], roofStrategy: "Low gable over the body, its pediment facing the front",
      materialStrategy: "Rendered masonry with stone portico", sides: { left: "continue", right: "continue", rear: "secondary" } },
    levels: [{ name: "Hall", height: 11, slabThickness: 0.4, perimeter: ring(rect(32, 40, 0, 18), 0.8,
      [win(1.5, 2, 5.5, 2.2), win(5, 2, 5.5, 2.2), door(14.6, 2.8, 6), win(25, 2, 5.5, 2.2), win(28.5, 2, 5.5, 2.2)], { material: "render" }) }],
    roof: { kind: "gable", pitchDeg: 18, slopeAxis: "x" },
    materials: { floor: "#cfc8bb", walls: "#ece5d6", ceiling: "#f4efe6", roof: "#8a8278" },
    components: [
      { label: "Base", type: "plinth", level: 0, offset: -1.4, at: [0, 18], width: 36, depth: 44, count: 2, stepHeight: 0.7, inset: 0.6, finish: { material: "stone" } },
      { label: "Cornice", type: "moulding", level: 0, offset: 10.4, at: [0, 18], outline: rect(32.8, 40.8), shape: "dentil", size: 0.7, finish: { material: "limestone" } },
    ],
    concepts: [{ concept: "portico", label: "Portico", at: [0, -5], size: 18, level: 0, offset: -1.4, shape: "ionic", finish: { material: "limestone" }, visibleIn: [0] }],
    assumptions: ["The portico's depth and pediment height are proposed from the front's proportions.", "Capital carving is simplified to volute drums."],
  },
};

// ------------------------------------------------------------------ L: Gothic façade
const nave = rect(16, 44, 0, 22);
const L: Benchmark = {
  id: "L-gothic", name: "Gothic church from its west front", typology: "Church", sources: 1,
  truth: { height: [50, 58], width: [26, 32], forms: 33 },
  plan: {
    title: "Gothic church from its west front", references: [frontRef("West front: lancet portal, tracery window, two towers with spires and pinnacles.")],
    design: { intent: "A tall nave whose height is carried by flying buttresses, fronted by twin spired towers.", confirmed: ["West front, portal and towers"],
      missing: ["Nave length", "Side elevations and buttressing", "Apse"], styles: ["gothic"], principles: ["rhythm", "emphasis", "proportion", "axis"],
      roofStrategy: "Steep gable over the nave", materialStrategy: "Limestone throughout", sides: { left: "continue", right: "continue", rear: "secondary" } },
    levels: [{ name: "Nave", height: 22, slabThickness: 0.5, perimeter: ring(nave, 1.2, [win(1.5, 1.6, 7, 9), door(5.8, 4.4, 8), win(12.9, 1.6, 7, 9)], { material: "stone" }) }],
    roof: { kind: "gable", pitchDeg: 52, slopeAxis: "x" },
    materials: { floor: "#cfcac0", walls: "#d8d2c4", ceiling: "#ece8df", roof: "#5d6266" },
    components: [
      { label: "West portal", type: "gateway", level: 0, at: [0, -1.5], width: 7.5, height: 11, depth: 2.2, span: 4.4, springing: 5.5, arch: "lancet", blind: true, layers: 3, finish: { material: "limestone" }, visibleIn: [0] },
      { label: "Rose tracery", type: "screen", level: 0, offset: 11.5, at: [0, -0.62], width: 4, height: 6.5, depth: 0.15, shape: "tracery", cell: 0.5, arch: "lancet", finish: { material: "stone" }, visibleIn: [0] },
      { label: "Tower", type: "tower", level: 0, at: [-10.5, -1.5], mirror: "x", about: [0, 22], radius: 3.6, topRadius: 3.3, height: 34, sides: 4, bands: 3, shape: "flat", capHeight: 0.5, finish: { material: "stone" }, visibleIn: [0] },
      { label: "Spire", type: "spire", on: "Tower", at: [-10.5, -1.5], mirror: "x", about: [0, 22], radius: 3, height: 20, shape: "pyramid", finish: { material: "stone" }, visibleIn: [0] },
      { label: "Pinnacle", type: "spire", on: "Tower", at: [-13.2, -4.2], mirror: "x", about: [0, 22], radius: 0.45, height: 3.5, shape: "crocketed", finish: { material: "limestone" } },
      ...[7.75, 13.45, 19.15, 24.85, 30.55, 36.25].map((y, i) => ({ label: `Nave buttress ${i + 1}`, type: "buttress" as const, level: 0, at: [8.6, y] as P, rotation: 90, mirror: "x" as const, about: [0, 22] as P,
        height: 16, width: 1.2, depth: 1.6, count: 3, span: 4.5, finish: { material: "limestone" as const } })),
      ...[7.75, 13.45, 19.15, 24.85, 30.55, 36.25].map((y, i) => ({ label: `Buttress pinnacle ${i + 1}`, type: "spire" as const, on: `Nave buttress ${i + 1}`, at: [8.6 + 4.5 + 0.6, y] as P, mirror: "x" as const, about: [0, 22] as P,
        radius: 0.45, height: 3.4, shape: "crocketed" as const, finish: { material: "limestone" as const } })),
      { label: "Apse", type: "tower", level: 0, at: [0, 44], radius: 7.2, topRadius: 7.2, height: 18, sides: 7, bands: 1, shape: "cone", capHeight: 6, finish: { material: "stone" } },
    ],
    assumptions: ["The nave length of five bays is proposed from the tower spacing.", "Tracery and portal sculpture are represented by a tracery screen, not carved detail."],
  },
};

// ------------------------------------------------------------------ M: Art Deco setback tower
const M: Benchmark = {
  id: "M-art-deco", name: "Art Deco setback tower", typology: "Office tower", sources: 1,
  truth: { height: [80, 90], width: [30, 34], forms: 3 },
  plan: {
    title: "Art Deco setback tower", references: [frontRef("Street front: vertical piers and recessed window bays, stepped setbacks, a spire.")],
    design: { intent: "A vertical tower that steps back as it rises to a crowning spire, its piers continuous on every face.",
      confirmed: ["Front bay rhythm and setbacks"], missing: ["Sides and rear", "Upper storeys"], styles: ["art-deco"], principles: ["rhythm", "hierarchy", "emphasis", "symmetry"],
      roofStrategy: "Flat roofs at each setback, a spire at the top", materialStrategy: "Limestone piers with dark spandrels", sides: { left: "continue", right: "continue", rear: "continue" } },
    levels: [
      { name: "Base", height: 18, slabThickness: 0.4, perimeter: ring(rect(30, 30), 0.5, bays(30, 2.5, (o) => win(o, 1.4, 13, 2, 0.25)).map((cut, i) => (i === 5 ? door(12.75, 2, 7, "glazed") : cut)), { material: "stone" }) },
      { name: "Shaft", height: 30, slabThickness: 0.4, perimeter: ring(rect(24, 24), 0.5, bays(24, 2.5, (o) => win(o, 1.4, 25, 2.5, 0.25)), { material: "stone" }) },
      { name: "Upper setback", height: 14, slabThickness: 0.4, perimeter: ring(rect(17, 17), 0.5, bays(17, 2.5, (o) => win(o, 1.4, 10, 2, 0.25)), { material: "stone" }) },
      { name: "Crown", height: 8, slabThickness: 0.4, perimeter: ring(rect(10, 10), 0.5, bays(10, 2.5, (o) => win(o, 1, 5, 1.5, 0.2)), { material: "stone" }) },
    ],
    roof: { kind: "flat", pitchDeg: 0 },
    materials: { floor: "#c7c1b5", walls: "#e3dccd", ceiling: "#f0ece4", roof: "#a9a294" },
    components: [
      { label: "Spire", type: "spire", at: [0, 0], radius: 2.4, height: 16, shape: "needle", finish: { material: "metal", color: "#b9b4a6" }, visibleIn: [0] },
      { label: "Base band", type: "moulding", level: 0, offset: 17.6, at: [0, 0], outline: rect(30.6, 30.6), shape: "fillet", size: 0.5, finish: { material: "stone" } },
      { label: "Shaft band", type: "moulding", level: 1, offset: 29.6, at: [0, 0], outline: rect(24.6, 24.6), shape: "fillet", size: 0.5, finish: { material: "stone" } },
    ],
    assumptions: ["The drawn front's piers continue on all sides; the setbacks are concentric."],
  },
};

// ------------------------------------------------------------------ N: Brutalist institutional building
const N: Benchmark = {
  id: "N-brutalist", name: "Brutalist institute with a cantilevered upper block", typology: "Institutional", sources: 1,
  truth: { height: [15, 18], width: [42, 46], forms: 2 },
  plan: {
    title: "Brutalist institute with a cantilevered upper block", references: [frontRef("Front: recessed glazed ground floor, a heavy concrete upper block with deep fins.")],
    design: { intent: "A massive upper block of offices floating over a recessed glass ground floor, shaded by deep concrete fins.",
      confirmed: ["Ground floor recess", "Upper block and fins"], missing: ["Sides and rear", "Block depth"], styles: ["brutalism"], principles: ["solid-and-void", "contrast", "repetition"],
      roofStrategy: "Flat roof", materialStrategy: "Board-marked concrete and glass", sides: { left: "secondary", right: "secondary", rear: "continue" } },
    levels: [
      { name: "Ground", height: 4.5, slabThickness: 0.5, perimeter: [
        { at: [-16, 2], thickness: 0.3, glazed: true, visibleIn: [0] }, { at: [16, 2], thickness: 0.3, glazed: true }, { at: [16, 16], thickness: 0.3, glazed: true }, { at: [-16, 16], thickness: 0.3, glazed: true },
      ] },
      { name: "Upper block", height: 4, slabThickness: 0.6, perimeter: ring(rect(44, 20, 0, 9), 0.6,
        bays(44, 3, (o) => win(o, 1.5, 2.2, 0.9, 0.3)), { material: "concrete" }) },
      ...["Second", "Third"].map((name) => ({ name, height: 4, slabThickness: 0.4,
        perimeter: rect(44, 20, 0, 9).map((at) => ({ at, thickness: 0.6, finish: { material: "concrete" as const } })) })),
    ],
    roof: { kind: "flat", pitchDeg: 0 },
    materials: { floor: "#a9a6a0", walls: "#b2aea7", ceiling: "#d7d4ce", roof: "#8e8b85" },
    forms: [
      { label: "Front fins", kind: "sweep", role: "screen", level: 1, curve: "polyline", points: [[-21.5, -1.4], [21.5, -1.4]], width: 2, height: 12, repeat: 3, finish: { material: "concrete" }, visibleIn: [0] },
    ],
    components: [{ label: "Core", type: "tower", level: 0, at: [0, 9], radius: 3.2, topRadius: 3.2, height: 4.5, sides: 4, bands: 0, shape: "flat", capHeight: 0.2, finish: { material: "concrete" } }],
    assumptions: ["Only the upper block's front fins are drawn; the sides take a quieter window rhythm."],
  },
};

// ------------------------------------------------------------------ O: Tropical school
const O: Benchmark = {
  id: "O-tropical", name: "Tropical school with deep eaves and louvres", typology: "School", sources: 1,
  truth: { height: [7, 10], width: [44, 49], forms: 5 },
  plan: {
    title: "Tropical school with deep eaves and louvres", references: [frontRef("Front: two storeys of classrooms behind a shaded verandah, louvred openings, a broad hipped-looking roof.")],
    design: { intent: "A naturally ventilated two-storey classroom block, shaded by a deep verandah and roof overhang, with louvred openings on both long sides for cross-ventilation.",
      confirmed: ["Verandah and louvred classroom front"], missing: ["Rear and ends", "Upper storey"], styles: ["tropical"], principles: ["rhythm", "repetition", "linear-organisation"],
      roofStrategy: "Low-pitched gable with deep eaves", materialStrategy: "Rendered block, timber louvres, metal roof", sides: { left: "secondary", right: "secondary", rear: "continue" } },
    levels: [
      { name: "Ground", height: 3.6, slabThickness: 0.25, perimeter: ring(rect(44, 9, 0, 4.5), 0.25,
        bays(44, 4, (o) => win(o, 2.4, 1.8, 0.9)).map((cut, i) => (i === 5 ? door(20.8, 2.4, 2.4) : cut)), { material: "render" }) },
      { name: "Upper", height: 3.4, slabThickness: 0.25, perimeter: rect(44, 9, 0, 4.5).map((at) => ({ at, thickness: 0.25, finish: { material: "render" as const } })) },
    ],
    roof: { kind: "gable", pitchDeg: 14, slopeAxis: "y" },
    materials: { floor: "#b8a68b", walls: "#ece3d2", ceiling: "#f4efe6", roof: "#6d7477" },
    forms: [
      { label: "Verandah roof", kind: "sweep", role: "canopy", level: 0, offset: 3.3, curve: "polyline", points: [[-23, -1.6], [23, -1.6]], width: 3.2, height: 0.2, finish: { material: "metal" }, visibleIn: [0] },
      { label: "Front eaves", kind: "sweep", role: "canopy", level: 1, offset: 3.3, curve: "polyline", points: [[-23.5, -0.9], [23.5, -0.9]], width: 1.6, height: 0.18, finish: { material: "metal" }, visibleIn: [0] },
      { label: "Rear eaves", kind: "sweep", role: "canopy", level: 1, offset: 3.3, curve: "polyline", points: [[-23.5, 9.9], [23.5, 9.9]], width: 1.6, height: 0.18, finish: { material: "metal" } },
      { label: "Upper louvres", kind: "sweep", role: "screen", level: 1, curve: "polyline", points: [[-22, -0.3], [22, -0.3]], width: 0.08, height: 2.2, repeat: 0.3, finish: { material: "timber" }, visibleIn: [0] },
    ],
    components: [{ label: "Verandah posts", type: "colonnade", level: 0, at: [0, -2.9], length: 44, count: 12, radius: 0.15, height: 3.3, entablature: 0.2, shape: "plain", finish: { material: "timber" } }],
    assumptions: ["The upper storey continues the ground floor's classroom rhythm.", "The roof's deep eaves are read as a gable; a hip roof is not available."],
  },
};

// ------------------------------------------------------------------ P: plan with one elevation
const lPlan: P[] = [[0, 0], [26, 0], [26, 10], [12, 10], [12, 24], [0, 24]];
const Pb: Benchmark = {
  id: "P-plan-elevation", name: "Library from a plan and its front elevation", typology: "Library", sources: 2,
  truth: { height: [6.5, 8], width: [26, 28], forms: 1 },
  plan: {
    title: "Library from a plan and its front elevation",
    references: [frontRef("Front elevation: tall reading-room windows, a central entrance, a clerestory band."), { source: 1, role: "geometry", side: null, note: "Ground-floor plan: an L of reading room and stacks." }],
    design: { intent: "An L-shaped library whose tall reading-room rhythm wraps the street corner and becomes quieter along the stacks.",
      confirmed: ["Plan outline", "Front elevation"], missing: ["Side and rear elevations", "Roof"], styles: ["modernism"], principles: ["rhythm", "proportion", "datum"],
      roofStrategy: "Flat roof with a clerestory", materialStrategy: "Brick with timber windows", sides: { left: "secondary", right: "continue", rear: "secondary" } },
    levels: [{ name: "Ground", height: 7, slabThickness: 0.35, visibleIn: [1], perimeter: lPlan.map((at, i) => ({ at, thickness: 0.4, finish: { material: "brick" as const },
      ...(i === 0 ? { visibleIn: [0, 1], openings: [win(1.5, 2, 4.6, 0.9), win(5.5, 2, 4.6, 0.9), door(11.6, 2.8, 3.2, "glazed"), win(17, 2, 4.6, 0.9), win(21, 2, 4.6, 0.9)] } : { visibleIn: [1] }) })) }],
    roof: { kind: "flat", pitchDeg: 0 },
    materials: { floor: "#b8a283", walls: "#a4614a", ceiling: "#f1ece3", roof: "#6f6a63" },
    components: [{ label: "Parapet", type: "moulding", level: 0, offset: 6.8, at: [0, 0], outline: lPlan, shape: "fillet", size: 0.4, finish: { material: "brick" } }],
    assumptions: ["Walls not shown in the elevation are developed from it; the plan fixes their positions."],
  },
};

// ------------------------------------------------------------------ Q: incomplete multistorey concept
const Q: Benchmark = {
  id: "Q-multistorey", name: "Five-storey housing from one drawn storey", typology: "Apartments", sources: 1,
  truth: { height: [15.5, 17.5], width: [32, 34], forms: 1 },
  plan: {
    title: "Five-storey housing from one drawn storey", references: [frontRef("Front of the ground floor only: shopfronts and entrance; the note says five storeys.")],
    design: { intent: "Five storeys of flats over ground-floor shops, the upper storeys stacking the drawn rhythm as windows.",
      confirmed: ["Ground-floor front", "Five storeys"], missing: ["Upper storeys", "Sides and rear"], styles: ["contemporary"], principles: ["repetition", "rhythm", "datum"],
      roofStrategy: "Flat roof with a parapet", materialStrategy: "Brick with a rendered ground floor", sides: { left: "plain", right: "secondary", rear: "continue" } },
    levels: [
      { name: "Shops", height: 4, slabThickness: 0.3, perimeter: ring(rect(32, 14, 0, 7), 0.35,
        bays(32, 4, (o) => win(o, 3, 2.8, 0.4, 0.15)).map((cut, i) => (i === 3 ? door(13.5, 1.6, 2.6, "glazed") : cut)), { material: "render" }) },
      ...["First", "Second", "Third", "Fourth"].map((name) => ({ name, height: 3.1, slabThickness: 0.3,
        perimeter: rect(32, 14, 0, 7).map((at) => ({ at, thickness: 0.3, finish: { material: "brick" as const } })) })),
    ],
    roof: { kind: "flat", pitchDeg: 0 },
    materials: { floor: "#b5a48d", walls: "#9c5c45", ceiling: "#f1ece3", roof: "#6f6a63" },
    components: [{ label: "Parapet", type: "moulding", level: 4, offset: 3, at: [0, 7], outline: rect(32.4, 14.4), shape: "fillet", size: 0.45, finish: { material: "brick" } }],
    assumptions: ["The left end is a party wall and stays blank."],
  },
};

// ------------------------------------------------------------------ R: contemporary twisting tower on a podium
/** A rectangle turned by `deg` about its centre. */
const turned = (w: number, d: number, deg: number): P[] => rect(w, d).map(([x, y]) => {
  const a = deg * Math.PI / 180;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
});
const glass = (points: P[], thickness = 0.12): Edge[] => points.map((at, i) => ({ at, thickness, glazed: true, ...(i === 0 ? { visibleIn: [0] } : {}) }));
const R: Benchmark = {
  id: "R-contemporary-tower", name: "Contemporary tower turning on a stone podium", typology: "Mixed-use tower", sources: 1,
  truth: { height: [48, 51], width: [36, 38], forms: 0 },
  plan: {
    title: "Contemporary tower turning on a stone podium",
    references: [frontRef("Front: a glazed lobby, a stone podium with deep-framed windows, a curtain-wall tower whose floors turn as it rises, a setback and a louvred plant crown.")],
    design: { intent: "A curtain-wall tower turning six degrees every two floors above a framed stone podium, stepping back to a louvred crown.",
      confirmed: ["Lobby, podium and tower heights", "Turning tower floors", "Crown"], missing: ["Sides and rear", "Podium depth"], styles: ["contemporary"],
      principles: ["rhythm", "hierarchy", "contrast", "datum"], roofStrategy: "Flat roofs and terraces at the podium and the setback", materialStrategy: "Limestone podium, glass and aluminium tower",
      sides: { left: "continue", right: "continue", rear: "continue" } },
    levels: [
      { name: "Lobby", height: 5.5, slabThickness: 0.4, perimeter: glass(rect(36, 24)) },
      { name: "Podium", height: 4.5, slabThickness: 0.4, perimeter: ring(rect(36, 24), 0.4, bays(36, 3, (o) => win(o, 2.2, 2.8, 0.9, 0.2)), { material: "limestone" }) },
      ...[0, 1, 2, 3].map((k) => ({ name: `Tower ${2 * k + 1}–${2 * k + 2}`, height: 7.2, slabThickness: 0.35, perimeter: glass(turned(22, 16, 6 * k)) })),
      { name: "Setback", height: 7.2, slabThickness: 0.35, perimeter: glass(turned(17, 12, 24)) },
      { name: "Crown", height: 3.2, slabThickness: 0.3, perimeter: ring(turned(12, 8, 30), 0.3, bays(12, 1.6, (o) => ({ ...win(o, 1.2, 2.4, 0.4, 0.1), assembly: "open" as const })), { material: "metal" }) },
    ],
    roof: { kind: "flat", pitchDeg: 0 },
    materials: { floor: "#b9b4aa", walls: "#d8d1c3", ceiling: "#eeebe4", roof: "#8d8a84" },
    assumptions: ["The tower's turn is taken as even, six degrees every two floors.", "The podium and lobby are as deep as the drawing's side return suggests."],
  },
};

export const completionBenchmarks: Benchmark[] = [I, J, K, L, M, N, O, Pb, Q, R];
