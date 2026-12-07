import type { ConstructionPlan } from "@/lib/vision/construction-schema";

type Point = ConstructionPlan["levels"][number]["perimeter"][number]["at"];
const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const level = (name: string, ring: Point[], entry?: number): ConstructionPlan["levels"][number] => ({
  name, height: 4.2, slabThickness: 0.3,
  perimeter: ring.map((at, i) => ({ at, thickness: 0.3,
    ...(i === 0 && entry !== undefined ? { openings: [{ kind: "door", offset: entry, width: 2.4, height: 2.8, sill: 0 }] } : {}),
  })),
});
const base: Pick<ConstructionPlan, "references" | "roof" | "materials" | "assumptions"> = {
  references: [], roof: { kind: "flat", pitchDeg: 0 },
  materials: { floor: "#aeb0aa", walls: "#ccc2ab", ceiling: "#d5ccba", roof: "#807d74" }, assumptions: [],
};

/** Two authored provider candidates for the same community fabrication and teaching brief. */
export const compositionExploration = [
  { id: "fabrication-terraces", name: "Fabrication centre with rotated studio terraces", sources: 0,
    plan: { ...base, title: "Fabrication centre · stacked studios",
      levels: [level("Workshop and arrival", rect(0, 0, 20, 13), 9.8), level("Teaching", rect(0, 0, 20, 13)), level("Studios", rect(0, 0, 20, 13))],
      masses: [{ label: "Daylit workshop and studios", outline: rect(19, 1, 35, 12), from: 0, to: 2,
        setback: 0.6, plateStep: { pivot: [27, 6], rotationDeg: 12, shift: [0.55, 0.25] },
        facadeEdges: [{ edge: 0, pattern: "paired" }, { edge: 1, pattern: "blank", finish: { material: "concrete" } }, { edge: 2, glazed: true }],
        finish: { material: "concrete" }, roofFinish: { material: "metal" } }],
      siteAreas: [{ label: "Entry forecourt", spaceId: "arrival", outline: rect(5, -5, 18, 0), finish: { material: "concrete" } }],
    } },
  { id: "fabrication-court", name: "Fabrication centre around a work court", sources: 0,
    plan: { ...base, title: "Fabrication centre · courtyard workshops",
      levels: [level("Workshop and arrival", rect(0, 0, 32, 24), 13.5), level("Teaching", rect(0, 0, 32, 24))],
      masses: [{ label: "Open work court", subtract: true, outline: rect(9, 8, 23, 18), from: 0, to: 1, glazed: true }],
      siteAreas: [{ label: "Entry forecourt", spaceId: "arrival", outline: rect(8, -5, 24, 0), finish: { material: "concrete" } }],
    } },
] satisfies { id: string; name: string; sources: number; plan: ConstructionPlan }[];
