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
const shrubs = (at: Point, count = 4) => ({ label: "Low shrub planting", type: "landscape" as const, shape: "shrub" as const, at, level: 0,
  height: 0.58, width: 1.1, depth: 0.9, count });
const walkwayBay = { key: "wetbay", label: "Covered pedestrian bay", forms: [
  { key: "cover", form: { kind: "extrude", role: "canopy", label: "Wall-side drip overlap", outline: rect(-2, -1.7, 2, 1.95), height: 0.18, offset: 3.06, finish: { material: "metal" } } },
  { key: "outerpost", form: { kind: "extrude", role: "colonnade", label: "Outer post", outline: rect(-1.91, -1.54, -1.73, -1.36), height: 3.06, finish: { material: "metal" } } },
  { key: "innerpost", form: { kind: "extrude", role: "colonnade", label: "Inner post", outline: rect(-1.91, 1.38, -1.73, 1.56), height: 3.06, finish: { material: "metal" } } },
] };
const shelteredWalk = (key: string, at: Point, count: number): ModelOperation => ({ kind: "add_program", key, at, definition: walkwayBay,
  linear: { step: [4, 0], count }, levelId: "level-1" });
const base: Pick<ConstructionPlan, "references" | "roof" | "materials" | "assumptions"> = {
  references: [], roof: { kind: "flat", pitchDeg: 0, finish: { material: "metal" } },
  materials: { floor: "#b2aa91", walls: "#d5c3a3", ceiling: "#cbbca0", roof: "#666969" }, assumptions: ["Concept site, with no supplied survey or site levels."],
};
type StudySpace = Omit<SpatialSpace, "level" | "acoustics" | "provenance">;
const wc = { id: "public-wc", name: "Public washroom", category: "service", zone: "public", targetAreaM2: 8,
  daylight: "minimal", adjacentTo: ["hall"], interiorElements: ["Toilet and basin"] } satisfies StudySpace;
const wcRoom = (outline: Point[]) => ({ spaceId: wc.id, label: wc.name, outline });
const wcPartition = (a: Point, b: Point, door = false): NonNullable<ConstructionPlan["levels"][number]["partitions"]>[number] => ({
  a, b, thickness: 0.15, openings: door ? [{ kind: "door", offset: 0.85, width: 1.1, height: 2.15, sill: 0, assembly: "solid" }] : [],
});
const sanitary = (at: Point) => ({ type: "fixture" as const, shape: "sanitary-pod" as const, label: "Toilet and basin", level: 0,
  at, width: 1.45, depth: 0.68, height: 0.83 });
function keepOpeningClear(perimeter: Edge[], edge: number, from: number, to: number) {
  perimeter[edge].openings = perimeter[edge].openings?.filter(({ offset, width }) => offset >= to || offset + width <= from);
  return perimeter;
}
const printWc = wcRoom(rect(-11, 0, -8, 3));
const seedWc = wcRoom(rect(0, 5, 3, 8));
const archiveWc = wcRoom(rect(10, 11, 13, 14));
const pressHall: Point[] = [[-11, 0], [10, 0], [13, 4], [8, 14], [-11, 12]];
const teachingWing: Point[] = [[13.3, 0.7], [21.843439, -2.39389], [26.649087, 5.785704], [17.491346, 10.799263]];
const printCourt: Point[] = [[-4, -4.65], [20.5, -4.65], [20.5, -1.90742], [13.3, 0.7], [13.3, 0], [-4, 0]];
const printSpaces: StudySpace[] = [
  { id: "hall", name: "Community press hall", category: "arrival", zone: "public", targetAreaM2: 205, entry: true,
    daylight: "filtered", adjacentTo: ["covered-court"], interiorElements: ["Print preparation benches"] },
  { id: "covered-court", name: "Covered transfer court", category: "outdoor", zone: "outdoor", targetAreaM2: 60,
    daylight: "filtered", adjacentTo: ["hall", "atelier"] },
  { id: "atelier", name: "Teaching atelier", category: "program", zone: "semi-public", targetAreaM2: 66,
    daylight: "high", adjacentTo: ["covered-court"], interiorElements: ["Teaching tables"] },
  wc,
];
const archiveSpaces: StudySpace[] = [
  { id: "hall", name: "Public memory hall", category: "arrival", zone: "public", targetAreaM2: 320, entry: true,
    daylight: "filtered", adjacentTo: ["research", "storage"], interiorElements: ["Archive enquiry desk"] },
  { id: "research", name: "Archive reading room", category: "program", zone: "semi-public", targetAreaM2: 52,
    daylight: "controlled", adjacentTo: ["hall"], interiorElements: ["Archive reading tables"] },
  { id: "storage", name: "Collection processing", category: "service", zone: "restricted", targetAreaM2: 52,
    daylight: "controlled", adjacentTo: ["hall"], interiorElements: ["Collection shelving"] },
  wc,
];
const furniture = (id: string, label: string, shape: "table-group" | "workstation" | "reception-counter" | "bookshelf",
  center: Point, width: number, depth: number, height: number, count: number): ModelOperation => ({ kind: "add_form",
  form: { id, label, kind: "component", role: "fixture", base: 0, levelId: "level-1", center, rotation: 0, provenance: "proposed",
    component: { type: "furniture", shape, width, depth, height, count } } });
const seedRooms = [
  { spaceId: "learning", label: "Seed learning workshop", outline: rect(-13, 0, -4.65, 8) },
  { spaceId: "hall", label: "Public seed exchange", outline: [[-4.65, 0], [3, 0], [3, 5], [0, 5], [0, 8], [-4.65, 8]] as Point[] },
  { spaceId: "sorting", label: "Seed sorting and storage", outline: rect(3, 0, 13, 8) },
];
const seedSpaces = [
  { id: "learning", name: seedRooms[0].label, category: "program", zone: "semi-public", targetAreaM2: 64,
    daylight: "filtered", adjacentTo: ["hall"], interiorElements: ["Workshop tables"] },
  { id: "hall", name: seedRooms[1].label, category: "arrival", zone: "public", targetAreaM2: 50,
    daylight: "filtered", entry: true, adjacentTo: ["learning", "sorting"], interiorElements: ["Seed exchange counter"] },
  { id: "sorting", name: seedRooms[2].label, category: "service", zone: "service", targetAreaM2: 70,
    daylight: "controlled", adjacentTo: ["hall"], interiorElements: ["Seed sorting bench", "Seed storage shelves"] },
  wc,
] satisfies StudySpace[];

/** Fresh authored fixtures for capability and visual testing. They are separate from the agreed live library brief. */
export const exteriorFinalGate = [
  { id: "fragmented-print-works", name: "Community print works · Fragmented volumes", sources: 0,
    programme: printSpaces,
    plan: { ...base, title: "Community print works", levels: [{ ...level("Press hall", 5.2, pressHall, 8.5, "concrete"),
        perimeter: keepOpeningClear(level("Press hall", 5.2, pressHall, 8.5, "concrete").perimeter, 0, 0, 3.2),
        partitions: [wcPartition([-8, 0], [-8, 3]), wcPartition([-8, 3], [-11, 3], true)],
        rooms: [{ spaceId: "hall", label: "Community press hall", outline: [[-8, 0], ...pressHall.slice(1), [-11, 3], [-8, 3]] }, printWc] }],
      design: { intent: "A chamfered press hall and a canted teaching wing frame a small public square.", styles: ["deconstructivism"], roofStrategy: "An angular press hall roof and compact studio roof.",
        materialStrategy: "Concrete press hall with a warm metal studio wing and a limestone approach.", principles: ["asymmetry", "hierarchy"], confirmed: [], missing: [] },
      siteAreas: [site("public-square", "Public square", rect(-9, -6, -4, 0), "limestone")], components: [tree([-8.6, -4]), tree([9.7, -5.5]), sanitary([-9.5, 0.65]),
        { type: "furniture", shape: "workstation", label: "Print preparation benches", level: 0, at: [-5, 8.4], width: 2.2, depth: 0.85, height: 0.9, count: 3 }],
      forms: [{ kind: "extrude", label: "Press hall entry plate", role: "canopy", level: 0, offset: 3.35, height: 0.23, outline: rect(-4, -2.55, 2.6, 0.08), finish: { material: "metal" } }] },
    operations: [{ kind: "add_mass", id: "studio-atelier", outline: [[13, 0.25], [22, -1], [25, 8], [15, 11]], detached: true, roof: "barrel", rise: 1.9, material: "corten", roofFinish: { material: "metal" }, entryEdge: 0 },
      { kind: "edit_mass", massId: "studio-atelier", transform: { pivot: [13, 0.25], rotationDeg: -12, translate: [0.3, 0.45] }, changes: { facadeEdges: [{ edge: 2, pattern: "paired" }, { edge: 3, glazed: true }] } },
      shelteredWalk("printwalk", [3, -3], 4),
      { kind: "add_roof_junction", id: "press-walk-flashing", roofId: "prog.printwalk.cover", adjoiningId: "form-1" },
      { kind: "add_entry_canopy", id: "atelier-entry", openingId: "studio-atelier-1-1-entry", width: 5, depth: 2.8, height: 3.15, thickness: 0.18, postSize: 0.18 },
      { kind: "add_site_area", name: "Covered transfer court", programSpaceId: "covered-court", outline: printCourt },
      { kind: "add_room", levelId: "level-1", name: "Teaching atelier", programSpaceId: "atelier", outline: teachingWing },
      furniture("atelier-teaching", "Teaching tables", "table-group", [19.4, 5.2], 1.8, 0.9, 0.75, 2)] },
  { id: "monsoon-seed-exchange", name: "Seed exchange · Monsoon circulation", sources: 0,
    programme: seedSpaces,
    plan: { ...base, title: "Monsoon seed exchange", levels: [{ ...level("Exchange and teaching", 4.3, rect(-13, 0, 13, 8), 11.8, "timber"),
      perimeter: keepOpeningClear(level("Exchange and teaching", 4.3, rect(-13, 0, 13, 8), 11.8, "timber").perimeter, 2, 10, 13.2),
      partitions: [...[-4.65, 3].map((x) => ({ a: [x, 0] as Point, b: [x, 8] as Point, thickness: 0.18,
        openings: [{ kind: "door" as const, offset: 2.3, width: 1.5, height: 2.3, sill: 0, assembly: "glazed" as const }] })),
        wcPartition([0, 8], [0, 5]), wcPartition([0, 5], [3, 5], true)], rooms: [...seedRooms, seedWc] }],
      roof: { kind: "shed", pitchDeg: 12, slopeAxis: "y", finish: { material: "metal" } },
      design: { intent: "A tropical seed exchange with a continuous shaded teaching walk and a compact nursery pavilion.", styles: ["tropical"], roofStrategy: "Mono-pitch metal roof and shaded walkway.",
        materialStrategy: "Timber enclosure, metal roof and limestone paving.", principles: ["datum"], confirmed: [], missing: [] },
      siteAreas: [site("public-walk", "Shaded public walk", rect(-13, -4, 13, 0), "limestone"), site("planting", "Rain garden", rect(-12, -8, 7, -4.2), "grass")],
      components: [tree([-8, -5.9]), tree([3, -6.2]), shrubs([-2.3, -6.4]), sanitary([1.5, 7.35]),
        { type: "furniture", shape: "table-group", label: "Workshop tables", level: 0, at: [-8.5, 5.8], width: 2, depth: 0.9, height: 0.75, count: 2 },
        { type: "furniture", shape: "reception-counter", label: "Seed exchange counter", level: 0, at: [-2, 6.2], width: 2.5, depth: 0.85, height: 1.05 },
        { type: "furniture", shape: "workstation", label: "Seed sorting bench", level: 0, at: [7, 5.6], width: 2.2, depth: 0.88, height: 0.9 },
        { type: "furniture", shape: "bookshelf", label: "Seed storage shelves", level: 0, at: [10.35, 7], width: 1.65, depth: 0.43, height: 1.9, count: 2 }] },
    operations: [{ kind: "add_mass", id: "nursery", outline: rect(16, 0, 24, 8), detached: true, material: "brick", entryEdge: 0 },
      { kind: "edit_mass", massId: "nursery", changes: { courtyard: { outline: rect(18, 2, 22, 6), glazed: true }, facadeEdges: [{ edge: 3, pattern: "paired" }] }, transform: { translate: [-0.55, -0.2] } },
      { kind: "add_opening", id: "nursery-court-access", wallId: "nursery-court-1-1", openingKind: "door", offset: 1.35, width: 1.3, height: 2.25, sill: 0, assembly: "glazed" },
      shelteredWalk("seedwalk", [-11, -1.95], 9),
      { kind: "set_roof_drainage", routes: [{ label: "Rear gutter to east rainwater outlet", path: [[-10, 7.8], [13, 7.8]] }] }] },
  { id: "civic-memory-archive", name: "Civic memory archive · Processional entry", sources: 0,
    programme: archiveSpaces,
    plan: { ...base, title: "Civic memory archive", levels: [{ ...level("Memorial and archives", 7.4, rect(-13, 0, 13, 14), 11.8, "limestone"),
        partitions: [wcPartition([10, 14], [10, 11]), wcPartition([10, 11], [13, 11], true)],
        rooms: [{ spaceId: "hall", label: "Public memory hall", outline: [[-13, 0], [13, 0], [13, 11], [10, 11], [10, 14], [-13, 14]] }, archiveWc] }],
      design: { intent: "An axial entry court leads through a deep portico into the tall civic hall. Lower volumes hold archive support functions.", styles: ["neoclassical"], roofStrategy: "A low main roof and subordinate archive roofs.",
        materialStrategy: "Limestone civic frontage with brick archive wings.", principles: ["axis", "hierarchy", "scale"], confirmed: [], missing: [] },
      siteAreas: [site("procession", "Processional approach", rect(-6.9, -14, 6.9, 0), "limestone"),
        site("west-court-edge", "West planted court edge", rect(-11, -13.4, -7.2, -3.9), "grass"),
        site("east-court-edge", "East planted court edge", rect(7.2, -13.4, 11, -3.9), "grass")],
      components: [{ type: "colonnade", label: "Processional portico", level: 0, at: [0, -3.05], length: 13.2, height: 5.1, radius: 0.23,
        count: 6, entablature: 0.4, shape: "plain", finish: { material: "limestone" } }, tree([-10, -5.5]), tree([10, -5.5]),
        shrubs([-9.1, -8.8], 2), shrubs([9.1, -8.8], 2), shrubs([-9.1, -12], 2), shrubs([9.1, -12], 2), sanitary([11.5, 13.35]),
        { type: "furniture", shape: "reception-counter", label: "Archive enquiry desk", level: 0, at: [4.2, 4.7], width: 3, depth: 0.85, height: 1.05 }],
      forms: [{ kind: "extrude", label: "Portico roof", role: "canopy", level: 0, offset: 5.5, height: 0.28, outline: rect(-7, -3.8, 7, 0.1), finish: { material: "limestone" } }] },
    operations: [{ kind: "add_mass", id: "east-store", outline: rect(13, 4, 21, 13), material: "brick", entryEdge: 0, topWallHeight: 4.9 },
      { kind: "add_mass", id: "west-store", outline: rect(-21, 4, -13, 13), material: "brick", entryEdge: 0, topWallHeight: 4.9 },
      { kind: "edit_mass", massId: "east-store", changes: { outline: rect(13, 4.5, 20.4, 12.5), facadeEdges: [{ edge: 0, pattern: "paired" }] } },
      { kind: "edit_mass", massId: "west-store", changes: { outline: rect(-20.4, 4.5, -13, 12.5), facadeEdges: [{ edge: 0, pattern: "paired" }] } },
      { kind: "add_roof_junction", id: "east-wing-abutment", roofId: "east-store-roof", adjoiningId: "level-1-wall-2" },
      { kind: "add_roof_junction", id: "west-wing-abutment", roofId: "west-store-roof", adjoiningId: "level-1-wall-4" },
      { kind: "add_opening", id: "hall-east-archive", wallId: "level-1-wall-2", openingKind: "door", offset: 9.2, width: 1.5, height: 2.4, sill: 0, assembly: "solid" },
      { kind: "add_opening", id: "hall-west-archive", wallId: "level-1-wall-4", openingKind: "door", offset: 3.05, width: 1.5, height: 2.4, sill: 0, assembly: "solid" },
      { kind: "add_room", levelId: "level-1", name: "Archive reading room", programSpaceId: "research", outline: rect(13, 4.5, 20.4, 12.5) },
      { kind: "add_room", levelId: "level-1", name: "Collection processing", programSpaceId: "storage", outline: rect(-20.4, 4.5, -13, 12.5) },
      furniture("archive-read", "Archive reading tables", "table-group", [17, 8], 1.7, 0.88, 0.75, 2),
      furniture("archive-shelves", "Collection shelving", "bookshelf", [-17.1, 11.5], 1.75, 0.46, 1.95, 2)] },
] satisfies { id: string; name: string; sources: number; plan: ConstructionPlan; operations: ModelOperation[]; programme: StudySpace[] }[];
