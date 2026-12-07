import type { ConstructionPlan } from "@/lib/vision/construction-schema";
import { benchmarks, type Benchmark } from "./benchmarks";
import { completionBenchmarks } from "./completion";

type Component = NonNullable<ConstructionPlan["components"]>[number];

function study(base: Benchmark, components: Component[]): Benchmark {
  return {
    ...base,
    id: `${base.id}-furnished`,
    plan: { ...base.plan, components: [...(base.plan.components ?? []), ...components] },
  };
}

export const furnishedResidence = study(benchmarks[0], [
  { type: "furniture", shape: "table-group", label: "Dining table and chairs", level: 0, at: [8.8, 4.5], width: 1.9, depth: 0.85, height: 0.75 },
  { type: "furniture", shape: "desk-chair", label: "Study desk", level: 0, at: [3.5, 4.3], width: 1.4, depth: 0.65, height: 0.74 },
  { type: "furniture", shape: "bookshelf", label: "Study bookcase", level: 0, at: [0.65, 2.2], rotation: 90, width: 1.9, depth: 0.32, height: 2.1 },
  { type: "furniture", shape: "bed", label: "Primary bed", level: 1, at: [8.6, 4.5], width: 1.65, depth: 2.1, height: 1.0 },
  { type: "furniture", shape: "bed", label: "Guest bed", level: 1, at: [3.2, 2.2], width: 1.4, depth: 2.05, height: 0.95 },
  { type: "landscape", shape: "tree", label: "Garden shade trees", level: 0, at: [10, 12], width: 2.6, radius: 1.3, height: 4.0, count: 2 },
]);

export const furnishedLibrary = study(completionBenchmarks.find(({ id }) => id === "P-plan-elevation")!, [
  { type: "furniture", shape: "reception-counter", label: "Reception counter", level: 0, at: [12.8, 5.1], width: 3, depth: 0.8, height: 1.15 },
  { type: "furniture", shape: "table-group", label: "Daylit reading tables", level: 0, at: [18.9, 3.1], width: 1.8, depth: 0.9, height: 0.75, count: 4 },
  { type: "furniture", shape: "table-group", label: "Workshop tables", level: 0, at: [18.9, 7.6], width: 1.8, depth: 0.9, height: 0.75, count: 3 },
  { type: "furniture", shape: "bookshelf", label: "North stacks", level: 0, at: [6, 13.2], width: 2.1, depth: 0.48, height: 2.05, count: 4 },
  { type: "furniture", shape: "bookshelf", label: "South stacks", level: 0, at: [6, 16.2], width: 2.1, depth: 0.48, height: 2.05, count: 4 },
  { type: "furniture", shape: "bookshelf", label: "Perimeter shelving", level: 0, at: [1, 20.3], rotation: 90, width: 1.7, depth: 0.43, height: 2.05, count: 3 },
  { type: "furniture", shape: "table-group", label: "Quiet reading desks", level: 0, at: [6.7, 21], width: 1.8, depth: 0.9, height: 0.75, count: 3 },
  { type: "landscape", shape: "tree", label: "Street trees", level: 0, at: [3.5, -3.0], width: 2.8, radius: 1.4, height: 4.8, count: 2 },
]);
