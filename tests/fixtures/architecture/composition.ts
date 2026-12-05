import type { ConstructionPlan } from "../../../src/lib/vision/construction-schema";
import type { Benchmark } from "./benchmarks";

// Composition benchmark: a drawn three-storey front block whose depth is composed from masses, a hand-authored
// stand-in for planner output that exercises every massing operation. Nothing in the engine refers to it.

type Plan = ConstructionPlan;
type Opening = NonNullable<Plan["levels"][number]["perimeter"][number]["openings"]>[number];
type P = [number, number];
const rect = (x0: number, y0: number, x1: number, y1: number): P[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const windows = (length: number, bay: number, width: number, height: number, sill: number, skip: number[] = []): Opening[] => {
  const count = Math.floor(length / bay), start = (length - count * bay) / 2;
  return Array.from({ length: count }, (_, i) => i).filter((i) => !skip.includes(i))
    .map((i) => ({ kind: "window", offset: start + i * bay + (bay - width) / 2, width, height, sill, assembly: "glazed", recess: 0.15, visibleIn: [0] }));
};
const storey = (name: string, front: Opening[], rear: Opening[] = []): Plan["levels"][number] => ({
  name, height: 4.2, slabThickness: 0.35,
  perimeter: rect(0, 0, 36, 14).map((at, i) => ({ at, thickness: 0.45,
    ...(i === 0 ? { visibleIn: [0], openings: front } : i === 2 && rear.length ? { openings: rear } : {}) })),
});
const courtDoor: Opening = { kind: "door", offset: 16.6, width: 2.8, height: 3.2, sill: 0, assembly: "glazed" };

const S: Benchmark = {
  id: "S-composed-institute", name: "Architecture school composed around a court", typology: "Institutional", sources: 1,
  truth: { height: [12, 16], width: [48, 60], forms: 1 },
  plan: {
    title: "Architecture school",
    references: [{ source: 0, role: "geometry", side: "front", note: "Front elevation: three storeys, regular windows, central entrance." }],
    strategy: { typology: "School of architecture", composition: "courtyard", primary: "Front block", assemblies: [
      { name: "Front block", role: "primary-mass", method: "perimeter-walls" },
      { name: "Studio wings", parent: "Front block", role: "secondary-mass", method: "perimeter-walls", rationale: "Enclose the court." },
      { name: "Hall", parent: "Front block", role: "secondary-mass", method: "perimeter-walls" },
    ] },
    design: {
      intent: "A civic front block opening onto a quiet court of studios, with a terraced studio block and a vaulted hall.",
      confirmed: ["Front block, three storeys, window rhythm"], missing: ["Depth", "Court", "Rear and sides", "Roofs"],
      styles: ["contemporary"], principles: ["courtyard-organisation", "hierarchy", "rhythm", "additive-transformation"],
      roofStrategy: "Flat roofs and terraces; a barrel vault over the hall.", materialStrategy: "Pale render, glass to the court.",
      sides: { left: "continue", right: "continue", rear: "secondary" },
    },
    levels: [
      storey("Ground", [...windows(36, 4, 2.2, 2.6, 0.6, [4]), { ...courtDoor, visibleIn: [0] }], [courtDoor]),
      { ...storey("First", windows(36, 4, 2.2, 2.4, 0.9)), voids: [rect(2.2, 2.9, 10.9, 8.4)] },
      { ...storey("Second", windows(36, 4, 2.2, 2.4, 0.9)), voids: [rect(10.9, 2.9, 19.2, 8.4)] },
    ],
    roof: { kind: "flat", pitchDeg: 0 },
    materials: { floor: "#cfc8bd", walls: "#e6e0d6", ceiling: "#e2ded8", roof: "#7b7772" },
    stairs: [
      { name: "Ground to studios", from: 0, width: 1.4, path: [[3, 4], [10, 4], [10, 7.5]] },
      { name: "Studios to review level", from: 1, width: 1.4, path: [[11.8, 7.5], [18.3, 7.5], [18.3, 3.8]] },
    ],
    masses: [
      { label: "West studio wing", outline: rect(0, 12, 10, 40), from: 0, to: 1, bay: 4, rationale: "Encloses the court on the west." },
      { label: "East studio wing", outline: rect(26, 12, 36, 40), from: 0, to: 1, bay: 4, rationale: "Mirrors the west wing about the axis." },
      { label: "Rear range", outline: rect(0, 32, 36, 42), from: 0, to: 0, bay: 4, entryEdge: 0, rationale: "Closes the court, with entry into the lecture hall lobby." },
      { label: "Court", outline: rect(10, 18, 26, 32), from: 0, to: 1, subtract: true, rationale: "The court the studios open onto." },
      { label: "Terraced studios", outline: rect(31, 4, 48, 28), from: 0, to: 2, setback: 2, bay: 4, rationale: "Steps down to the east garden while joining the school on all three storeys." },
      { label: "Crit room", outline: rect(-7, 3, 2, 11), from: 2, to: 2, glazed: true, rationale: "A glazed review room cantilevered over the west entrance." },
      { label: "Hall", outline: rect(8, 42, 28, 58), from: 0, to: 0, roof: "barrel", rise: 4, roofFinish: { material: "lead" }, bay: 5, window: { width: 1.2, height: 2.8, sill: 0.4 }, rationale: "Lecture hall on the axis behind the court." },
    ],
    assumptions: ["Everything behind the front block is proposed."],
  },
};

export const compositionBenchmarks: Benchmark[] = [S];
