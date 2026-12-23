import { z } from "zod";
import { ConstructionPlan, MAX_CONSTRUCTION_LEVELS, ReferenceConstructionPlan } from "./construction-schema";

const level = ConstructionPlan.shape.levels.element;
const edge = level.shape.perimeter.element;
const index = z.number().int().min(0).max(MAX_CONSTRUCTION_LEVELS - 1);
const edgeIndex = z.number().int().min(0).max(31);
const seq = z.number().int().min(1).max(24);
const phase = z.enum(["storeys", "facades", "details", "circulation"]);
const reading = z.strictObject({
  source: z.number().int().min(0).max(3),
  view: z.enum(["plan", "roof", "section", "front", "rear", "left", "right", "schedule"]),
  key: z.string().trim().min(1).max(48).describe("Same key for the same dimension or relationship across drawings"),
  reading: z.string().trim().min(1).max(60).describe("Metres as decimal text, or a location such as east"),
  precision: z.number().min(0).max(0.1).optional().describe("Rounding increment in metres"),
});
export const DrawingProgress = z.object({
  sourceMessageId: z.string().uuid().optional(),
  uniformHeight: z.number().min(1.8).max(30).optional(),
  next: seq, remaining: z.array(phase).min(1).max(4), conflicts: z.array(z.string().max(240)).max(24),
  readings: z.array(reading).max(24),
});
export type DrawingProgress = z.infer<typeof DrawingProgress>;

export const StartDrawing = z.strictObject({
  plan: ReferenceConstructionPlan.pick({ title: true, references: true, referenceFeatures: true,
    levels: true, roof: true, materials: true, surfaceMaterials: true, assumptions: true, sceneSettings: true }).strict(),
  phases: z.array(phase).min(1).max(4).describe("Ordered work remaining. Storeys first, circulation last. Omit unnecessary phases."),
  readings: DrawingProgress.shape.readings.describe("Compare dimensions and locations across views. Include conflicting readings."),
});
const header = { sequence: seq, more: z.boolean().optional().describe("True to append another batch of this phase") };
export const Storeys = z.strictObject({ ...header,
  copies: z.array(z.strictObject({ from: index, name: level.shape.name, height: level.shape.height.optional(),
    partitions: level.shape.partitions, voids: level.shape.voids, rooms: level.shape.rooms,
    changes: z.array(z.strictObject({ edge: edgeIndex, replacement: edge.strict() })).max(32).optional(),
  })).max(7).optional(),
  levels: z.array(level).max(MAX_CONSTRUCTION_LEVELS).optional(),
});
export const Facades = z.strictObject({ ...header,
  patterns: z.array(z.strictObject({
    levels: z.array(index).min(1).max(8), edges: z.array(edgeIndex).min(1).max(32),
    windowRun: edge.shape.windowRun, openings: edge.shape.openings,
  })).min(1).max(24),
});
const component = ConstructionPlan.shape.components.unwrap().element;
export const Details = ReferenceConstructionPlan.pick({ components: true, forms: true, columns: true, galleries: true,
  masses: true, pergolas: true, siteAreas: true }).extend({ ...header,
  uses: z.array(z.strictObject({
    sourceLabel: component.shape.label, label: component.shape.label, at: component.shape.at, level: index,
  })).max(48).optional().describe("Reuse an earlier named component with the same dimensions and finish at a new anchor"),
  arrays: z.array(z.strictObject({
    prototype: component, step: component.shape.at, count: z.number().int().min(2).max(48),
  })).max(12).optional().describe("Place one parametric component at a fixed XY step with stable numbered labels"),
}).strict();
export const Circulation = z.strictObject({ ...header, stairs: ConstructionPlan.shape.stairs.unwrap().min(1) });
export const batches = { storeys: Storeys, facades: Facades, details: Details, circulation: Circulation };
export type Phase = keyof typeof batches;

export function reconcile(readings: DrawingProgress["readings"]) {
  const conflicts = new Set<string>();
  for (const [i, a] of readings.entries()) {
    for (const b of readings.slice(i + 1)) {
      if (a.key.toLowerCase() !== b.key.toLowerCase() || a.reading.toLowerCase() === b.reading.toLowerCase()) continue;
      if ([a,b].every(r => /^-?\d+(?:\.\d+)?$/.test(r.reading)) &&
        Math.abs(Number(a.reading) - Number(b.reading)) <= ((a.precision ?? 0) + (b.precision ?? 0)) / 2 + 1e-9) continue;
      conflicts.add(`${a.key}: ${a.source + 1}/${a.view} ${a.reading} vs ${b.source + 1}/${b.view} ${b.reading}`);
      if (conflicts.size === 24) return [...conflicts];
    }
  }
  return [...conflicts];
}

export function stageSummary(state: DrawingProgress, plan: ConstructionPlan) {
  return { sequence: state.next, nextTool: "append_reference_" + state.remaining[0], remaining: state.remaining,
    levels: plan.levels.map((l,i) => ({ index:i, name:l.name, height:l.height, edges:l.perimeter.length })),
    conflicts: state.conflicts, components: plan.components?.length ?? 0 };
}

// Expand only on a private candidate. A failed batch cannot mutate a saved plate or consume its sequence.
export function appendBatch(base: ConstructionPlan, phase: Phase, raw: unknown, confirmed?: number): ConstructionPlan {
  const plan = structuredClone(base);
  if (phase === "storeys") {
    const { levels, copies } = Storeys.parse(raw);
    if (!levels?.length && !copies?.length) throw Error("Supply levels or copies.");
    for (const l of levels ?? []) plan.levels.push({ ...l, height: confirmed ?? l.height });
    for (const { from, changes, ...fields } of copies ?? []) {
      const parent = plan.levels[from];
      if (!parent) throw Error("Missing source storey " + from);
      const copy = { ...structuredClone(parent), ...fields, height: confirmed ?? fields.height ?? parent.height };
      if (parent.rooms?.length && !fields.rooms) throw Error("Provide distinct room IDs for the new storey.");
      const changed = new Set<number>();
      for (const { edge, replacement } of changes ?? []) {
        if (!copy.perimeter[edge] || changed.has(edge)) throw Error("Unknown or duplicate edge " + edge);
        changed.add(edge);
        copy.perimeter[edge] = replacement;
      }
      plan.levels.push(copy);
    }
  } else if (phase === "facades") {
    for (const pattern of Facades.parse(raw).patterns) {
      if (!pattern.windowRun && !pattern.openings?.length) throw Error("Supply a windowRun or openings.");
      for (const i of pattern.levels) for (const j of pattern.edges) {
        const target = plan.levels[i]?.perimeter[j];
        if (!target || target.openEdge || target.windowRun || target.openings?.length)
          throw Error(`Level ${i} edge ${j} is missing, open or already populated. Select a blank wall.`);
        const end = plan.levels[i].perimeter[(j + 1) % plan.levels[i].perimeter.length].at;
        const length = Math.hypot(end[0]-target.at[0], end[1]-target.at[1]);
        const run = pattern.windowRun;
        if (run && !target.curveOffset && (run.spacing < run.width || run.offset + (run.count-1)*run.spacing + run.width > length + .010001))
          throw Error(`Level ${i} edge ${j}: fit non-overlapping bays into ${length.toFixed(3)} m.`);
        target.windowRun = run;
        target.openings = pattern.openings;
      }
    }
  } else if (phase === "details") {
    const { arrays, uses, ...batch } = Details.parse(raw);
    const components = [...(batch.components ?? [])];
    for (const { sourceLabel, label, at, level } of uses ?? []) {
      const matches = [...(plan.components ?? []), ...components].filter(c => c.label === sourceLabel);
      if (matches.length !== 1 || !plan.levels[level]) throw Error("Choose one existing component label and storey: " + sourceLabel);
      components.push({ ...matches[0], label, at, level });
    }
    for (const { prototype, step, count } of arrays ?? []) {
      if (!step[0] && !step[1]) throw Error("Set a nonzero component step.");
      for (let i = 0; i < count; i++) components.push({ ...prototype, label: prototype.label + "-" + (i+1),
        at: [prototype.at[0] + i*step[0], prototype.at[1] + i*step[1]] });
    }
    const data = { ...batch, components };
    const labels = [...(plan.components ?? []), ...components].map(c => c.label);
    if (new Set(labels).size !== labels.length) throw Error("Component labels must be unique across batches.");
    const keys = ["components","forms","columns","galleries","masses","pergolas","siteAreas"] as const;
    if (!keys.some(k => data[k]?.length)) throw Error("Supply at least one assembly.");
    for (const key of keys) if (data[key]?.length) Object.assign(plan, { [key]: [...(plan[key] ?? []), ...data[key]!] });
  } else {
    const flights = Circulation.parse(raw).stairs;
    if (flights.some(s => !plan.levels[s.from+1])) throw Error("A flight needs both storeys. Check its zero-based from index.");
    plan.stairs = [...(plan.stairs ?? []), ...flights];
  }
  return ConstructionPlan.parse(plan);
}
