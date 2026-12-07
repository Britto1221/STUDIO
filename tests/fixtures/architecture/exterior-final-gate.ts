import type { ConstructionPlan } from "@/lib/vision/construction-schema";
import type { ModelOperation } from "@/lib/model/operations";
import type { SpatialSpace } from "@/lib/vision/spatial-program";

type Point = ConstructionPlan["levels"][number]["perimeter"][number]["at"];
type Edge = ConstructionPlan["levels"][number]["perimeter"][number];
const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
function level(name: string, height: number, outline: Point[], entry: number, material: NonNullable<Edge["finish"]>["material"]): ConstructionPlan["levels"][number] {
  return { name, height, slabThickness: 0.24, perimeter: outline.map((at, i) => {
    const next = outline[(i + 1) % outline.length];
    const width = Math.hypot(next[0] - at[0], next[1] - at[1]);
    const openings: NonNullable<Edge["openings"]> = i === 0 ? [{ kind: "door", offset: entry, width: 2.4, height: 2.7, sill: 0, assembly: "glazed" }] : [];
    if (i !== 0 && width > 7) openings.push({ kind: "window", offset: (width - 2.8) / 2, width: 2.8, height: 1.65, sill: 0.95 });
    if (i === 0 && width >= 20 && entry > 6 && entry + 8 < width) {
      for (const offset of [entry - 5.6, entry + 5]) openings.push({ kind: "window", offset, width: 2.65, height: material === "limestone" ? 2.35 : 1.65,
        sill: material === "limestone" ? 1.35 : 1.05 });
    }
    return { at, thickness: 0.33, finish: { material }, openings };
  }) };
}
const site = (id: string, label: string, outline: Point[], material: "limestone" | "grass") => ({ spaceId: id, label, outline, finish: { material } });
const tree = (at: Point) => ({ label: "Approach tree", type: "landscape" as const, shape: "tree" as const, at, level: 0, radius: 1.45, height: 4.9, width: 2.9 });
const walkwayBay = { key: "wetbay", label: "Covered pedestrian bay", forms: [
  { key: "cover", form: { kind: "extrude", role: "canopy", label: "Folded-edge cover", outline: rect(-2, -1.7, 2, 1.7), height: 0.18, offset: 3.06, finish: { material: "metal" } } },
  { key: "outerpost", form: { kind: "extrude", role: "colonnade", label: "Outer post", outline: rect(-1.91, -1.54, -1.73, -1.36), height: 3.06, finish: { material: "metal" } } },
  { key: "innerpost", form: { kind: "extrude", role: "colonnade", label: "Inner post", outline: rect(-1.91, 1.38, -1.73, 1.56), height: 3.06, finish: { material: "metal" } } },
] };
const shelteredWalk = (key: string, at: Point, count: number): ModelOperation => ({ kind: "add_program", key, at, definition: walkwayBay,
  linear: { step: [4, 0], count }, levelId: "level-1" });
const base: Pick<ConstructionPlan, "references" | "roof" | "materials" | "assumptions"> = {
  references: [], roof: { kind: "flat", pitchDeg: 0, finish: { material: "metal" } },
  materials: { floor: "#b2aa91", walls: "#d5c3a3", ceiling: "#cbbca0", roof: "#666969" }, assumptions: ["Concept site, with no supplied survey or site levels."],
};
const seedRooms = [
  { spaceId: "learning", label: "Seed learning workshop", outline: rect(-13, 0, -4, 8) },
  { spaceId: "hall", label: "Public seed exchange", outline: rect(-4, 0, 3, 8) },
  { spaceId: "sorting", label: "Seed sorting and storage", outline: rect(3, 0, 13, 8) },
];
const seedSpaces = [
  { id: "learning", name: seedRooms[0].label, category: "program", zone: "semi-public", targetAreaM2: 64,
    daylight: "filtered", adjacentTo: ["hall"], interiorElements: ["Workshop tables"] },
  { id: "hall", name: seedRooms[1].label, category: "arrival", zone: "public", targetAreaM2: 50,
    daylight: "filtered", entry: true, adjacentTo: ["learning", "sorting"], interiorElements: ["Seed exchange counter"] },
  { id: "sorting", name: seedRooms[2].label, category: "service", zone: "service", targetAreaM2: 70,
    daylight: "controlled", adjacentTo: ["hall"], interiorElements: ["Seed sorting bench", "Seed storage shelves"] },
] satisfies Omit<SpatialSpace, "level" | "acoustics" | "provenance">[];

/** Fresh authored fixtures for capability and visual testing. They are separate from the agreed live library brief. */
export const exteriorFinalGate = [
  { id: "fragmented-print-works", name: "Community print works · Fragmented volumes", sources: 0,
    plan: { ...base, title: "Community print works", levels: [level("Press hall", 5.2, [[-11, 0], [10, 0], [13, 4], [8, 14], [-11, 12]], 8.5, "concrete")],
      design: { intent: "A chamfered press hall and a canted teaching wing frame a small public square.", styles: ["deconstructivism"], roofStrategy: "An angular press hall roof and compact studio roof.",
        materialStrategy: "Concrete press hall with a warm metal studio wing and a limestone approach.", principles: ["asymmetry", "hierarchy"], confirmed: [], missing: [] },
      siteAreas: [site("public-square", "Public square", rect(-7, -6, 8, 0), "limestone")], components: [tree([-8.6, -4]), tree([9.7, -4])],
      forms: [{ kind: "extrude", label: "Press hall entry plate", role: "canopy", level: 0, offset: 3.35, height: 0.23, outline: rect(-4, -2.1, 2.6, 0.08), finish: { material: "metal" } }] },
    operations: [{ kind: "add_mass", id: "studio-atelier", outline: [[13, 0.25], [22, -1], [25, 8], [15, 11]], detached: true, roof: "barrel", rise: 1.9, material: "corten", roofFinish: { material: "metal" }, entryEdge: 0 },
      { kind: "edit_mass", massId: "studio-atelier", transform: { pivot: [13, 0.25], rotationDeg: -12, translate: [0.3, 0.45] }, changes: { facadeEdges: [{ edge: 2, pattern: "paired" }, { edge: 3, glazed: true }] } },
      shelteredWalk("printwalk", [3, -3], 4)] },
  { id: "monsoon-seed-exchange", name: "Seed exchange · Monsoon circulation", sources: 0,
    programme: seedSpaces,
    plan: { ...base, title: "Monsoon seed exchange", levels: [{ ...level("Exchange and teaching", 4.3, rect(-13, 0, 13, 8), 11.8, "timber"),
      partitions: [-4, 3].map((x) => ({ a: [x, 0], b: [x, 8], thickness: 0.18,
        openings: [{ kind: "door", offset: 2.3, width: 1.5, height: 2.3, sill: 0, assembly: "glazed" }] })), rooms: seedRooms }],
      roof: { kind: "shed", pitchDeg: 12, slopeAxis: "y", finish: { material: "metal" } },
      design: { intent: "A tropical seed exchange with a continuous shaded teaching walk and a compact nursery pavilion.", styles: ["tropical"], roofStrategy: "Mono-pitch metal roof and shaded walkway.",
        materialStrategy: "Timber enclosure, metal roof and limestone paving.", principles: ["datum"], confirmed: [], missing: [] },
      siteAreas: [site("public-walk", "Shaded public walk", rect(-13, -4, 13, 0), "limestone"), site("planting", "Rain garden", rect(-12, -8, 7, -4.2), "grass")],
      components: [tree([-8, -5.9]), tree([3, -6.2]),
        { type: "furniture", shape: "table-group", label: "Workshop tables", level: 0, at: [-8.5, 5.8], width: 2, depth: 0.9, height: 0.75, count: 2 },
        { type: "furniture", shape: "reception-counter", label: "Seed exchange counter", level: 0, at: [-0.5, 5.6], width: 2.5, depth: 0.85, height: 1.05 },
        { type: "furniture", shape: "workstation", label: "Seed sorting bench", level: 0, at: [7, 5.6], width: 2.2, depth: 0.88, height: 0.9 },
        { type: "furniture", shape: "bookshelf", label: "Seed storage shelves", level: 0, at: [10.35, 7], width: 1.65, depth: 0.43, height: 1.9, count: 2 }] },
    operations: [{ kind: "add_mass", id: "nursery", outline: rect(16, 0, 24, 8), detached: true, material: "brick", entryEdge: 0 },
      { kind: "edit_mass", massId: "nursery", changes: { courtyard: { outline: rect(18, 2, 22, 6), glazed: true }, facadeEdges: [{ edge: 3, pattern: "paired" }] }, transform: { translate: [-0.55, -0.2] } },
      { kind: "add_opening", id: "nursery-court-access", wallId: "nursery-court-1-1", openingKind: "door", offset: 1.35, width: 1.3, height: 2.25, sill: 0, assembly: "glazed" },
      shelteredWalk("seedwalk", [-11, -1.95], 9),
      { kind: "set_roof_drainage", routes: [{ label: "Rear gutter to east rainwater outlet", path: [[-10, 7.8], [13, 7.8]] }] }] },
  { id: "civic-memory-archive", name: "Civic memory archive · Processional entry", sources: 0,
    plan: { ...base, title: "Civic memory archive", levels: [level("Memorial and archives", 7.4, rect(-13, 0, 13, 14), 11.8, "limestone")],
      design: { intent: "An axial entry court leads through a deep portico into the tall civic hall. Lower volumes hold archive support functions.", styles: ["neoclassical"], roofStrategy: "A low main roof and subordinate archive roofs.",
        materialStrategy: "Limestone civic frontage with brick archive wings.", principles: ["axis", "hierarchy", "scale"], confirmed: [], missing: [] },
      siteAreas: [site("procession", "Processional approach", rect(-6.9, -14, 6.9, 0), "limestone"),
        site("west-court-edge", "West planted court edge", rect(-11, -13.4, -7.2, -3.9), "grass"),
        site("east-court-edge", "East planted court edge", rect(7.2, -13.4, 11, -3.9), "grass")],
      components: [{ type: "colonnade", label: "Processional portico", level: 0, at: [0, -3.05], length: 13.2, height: 5.1, radius: 0.23,
        count: 6, entablature: 0.4, shape: "plain", finish: { material: "limestone" } }, tree([-9, -9]), tree([9, -9]), tree([-9, -12.25]), tree([9, -12.25])],
      forms: [{ kind: "extrude", label: "Portico roof", role: "canopy", level: 0, offset: 5.5, height: 0.28, outline: rect(-7, -3.8, 7, 0.1), finish: { material: "limestone" } }] },
    operations: [{ kind: "add_mass", id: "east-store", outline: rect(13, 4, 21, 13), material: "brick", entryEdge: 0 },
      { kind: "add_mass", id: "west-store", outline: rect(-21, 4, -13, 13), material: "brick", entryEdge: 0 },
      { kind: "edit_mass", massId: "east-store", changes: { outline: rect(13, 4.5, 20.4, 12.5), facadeEdges: [{ edge: 0, pattern: "paired" }] } },
      { kind: "edit_mass", massId: "west-store", changes: { outline: rect(-20.4, 4.5, -13, 12.5), facadeEdges: [{ edge: 0, pattern: "paired" }] } }] },
] satisfies { id: string; name: string; sources: number; plan: ConstructionPlan; operations: ModelOperation[]; programme?: typeof seedSpaces }[];
