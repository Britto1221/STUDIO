import type { ConstructionPlan } from "@/lib/vision/construction-schema";
import type { ModelOperation } from "@/lib/model/operations";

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
const base: Pick<ConstructionPlan, "references" | "roof" | "materials" | "assumptions"> = {
  references: [], roof: { kind: "flat", pitchDeg: 0, finish: { material: "metal" } },
  materials: { floor: "#b2aa91", walls: "#d5c3a3", ceiling: "#cbbca0", roof: "#666969" }, assumptions: ["Concept site, with no supplied survey or site levels."],
};

/** Fresh authored fixtures for capability and visual testing. They are separate from the agreed live library brief. */
export const exteriorFinalGate = [
  { id: "fragmented-print-works", name: "Community print works · Fragmented volumes", sources: 0,
    plan: { ...base, title: "Community print works", levels: [level("Press hall", 5.2, [[-11, 0], [10, 0], [13, 4], [8, 14], [-11, 12]], 8.5, "concrete")],
      design: { intent: "A chamfered press hall and a canted teaching wing frame a small public square.", styles: ["deconstructivism"], roofStrategy: "An angular press hall roof and compact studio roof.",
        materialStrategy: "Concrete press hall with a warm metal studio wing and a limestone approach.", principles: ["asymmetry", "hierarchy"], confirmed: [], missing: [] },
      siteAreas: [site("public-square", "Public square", rect(-7, -6, 8, 0), "limestone")], components: [tree([-8.6, -4]), tree([9.7, -4])],
      forms: [{ kind: "extrude", label: "Press hall entry plate", role: "canopy", level: 0, offset: 3.35, height: 0.23, outline: rect(-4, -2.1, 2.6, 0.08), finish: { material: "metal" } }] },
    operations: [{ kind: "add_mass", id: "studio-atelier", outline: [[13, 0.25], [22, -1], [25, 8], [15, 11]], detached: true, roof: "barrel", rise: 1.9, material: "corten", roofFinish: { material: "metal" }, entryEdge: 0 },
      { kind: "edit_mass", massId: "studio-atelier", transform: { pivot: [13, 0.25], rotationDeg: -12, translate: [0.3, 0.45] }, changes: { facadeEdges: [{ edge: 2, pattern: "paired" }, { edge: 3, glazed: true }] } }] },
  { id: "monsoon-seed-exchange", name: "Seed exchange · Monsoon circulation", sources: 0,
    plan: { ...base, title: "Monsoon seed exchange", levels: [level("Exchange and teaching", 4.3, rect(-13, 0, 13, 8), 11.8, "timber")],
      roof: { kind: "shed", pitchDeg: 12, slopeAxis: "y", finish: { material: "metal" } },
      design: { intent: "A tropical seed exchange with a continuous shaded teaching walk and a compact nursery pavilion.", styles: ["tropical"], roofStrategy: "Mono-pitch metal roof and shaded walkway.",
        materialStrategy: "Timber enclosure, metal roof and limestone paving.", principles: ["datum"], confirmed: [], missing: [] },
      siteAreas: [site("public-walk", "Shaded public walk", rect(-13, -4, 13, 0), "limestone"), site("planting", "Rain garden", rect(-12, -8, 7, -4.2), "grass")],
      pergolas: [{ name: "Teaching verandah", level: 0, path: [[-12.5, -1.9], [12.5, -1.9]], width: 3.6, height: 3.1 }], components: [tree([-8, -5.9]), tree([3, -6.2])] },
    operations: [{ kind: "add_mass", id: "nursery", outline: rect(16, 0, 24, 8), detached: true, material: "brick", entryEdge: 0 },
      { kind: "edit_mass", massId: "nursery", changes: { courtyard: { outline: rect(18, 2, 22, 6), glazed: true }, facadeEdges: [{ edge: 3, pattern: "paired" }] }, transform: { translate: [-0.55, -0.2] } }] },
  { id: "civic-memory-archive", name: "Civic memory archive · Processional entry", sources: 0,
    plan: { ...base, title: "Civic memory archive", levels: [level("Memorial and archives", 7.4, rect(-13, 0, 13, 14), 11.8, "limestone")],
      design: { intent: "An axial entry court leads through a deep portico into the tall civic hall. Lower volumes hold archive support functions.", styles: ["neoclassical"], roofStrategy: "A low main roof and subordinate archive roofs.",
        materialStrategy: "Limestone civic frontage with brick archive wings.", principles: ["axis", "hierarchy", "scale"], confirmed: [], missing: [] },
      siteAreas: [site("procession", "Processional approach", rect(-6.9, -14, 6.9, 0), "limestone")],
      components: [{ type: "colonnade", label: "Processional portico", level: 0, at: [0, -3.05], length: 13.2, height: 5.1, radius: 0.23,
        count: 6, entablature: 0.4, shape: "plain", finish: { material: "limestone" } }, tree([-9, -9]), tree([9, -9])],
      forms: [{ kind: "extrude", label: "Portico roof", role: "canopy", level: 0, offset: 5.5, height: 0.28, outline: rect(-7, -3.8, 7, 0.1), finish: { material: "limestone" } }] },
    operations: [{ kind: "add_mass", id: "east-store", outline: rect(13, 4, 21, 13), material: "brick", entryEdge: 0 },
      { kind: "add_mass", id: "west-store", outline: rect(-21, 4, -13, 13), material: "brick", entryEdge: 0 },
      { kind: "edit_mass", massId: "east-store", changes: { outline: rect(13, 4.5, 20.4, 12.5), facadeEdges: [{ edge: 0, pattern: "paired" }] } },
      { kind: "edit_mass", massId: "west-store", changes: { outline: rect(-20.4, 4.5, -13, 12.5), facadeEdges: [{ edge: 0, pattern: "paired" }] } }] },
] satisfies { id: string; name: string; sources: number; plan: ConstructionPlan; operations: ModelOperation[] }[];
