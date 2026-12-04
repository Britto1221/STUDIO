import { z } from "zod";
import { validateGeometry } from "@/lib/geometry/validate";
import type { Geometry } from "@/lib/vision/schemas";
import { applyEdit, isConfirmed } from "./canonical";
import { MATERIAL_NAMES, materialColour, type MaterialName } from "./materials";

// Structured operations on the canonical model. A language model may propose these, but it never writes
// geometry itself: every operation is checked against a closed list of kinds, against the current model, and
// against the rule that nothing outside the operation's own targets may change. The whole plan is atomic.
// Lengths are in the model's units (`model.units`).

const Point = z.tuple([z.number().finite(), z.number().finite()]);
const Id = z.string().min(1).max(60);
const Length = z.number().positive().max(200);
const Material = z.enum(MATERIAL_NAMES as [MaterialName, ...MaterialName[]]);
const Surface = z.enum(["floor", "walls", "ceiling", "roof"]);

export const ModelOperation = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("add_wall"), id: Id.optional(), a: Point, b: Point, thickness: z.number().positive().max(2), height: Length, base: z.number().min(0).max(200).optional() }),
  z.object({ kind: z.literal("set_wall_height"), wallId: Id, height: Length, acknowledge: z.boolean().optional() }),
  z.object({ kind: z.literal("move_wall_end"), wallId: Id, end: z.enum(["a", "b"]), to: Point, acknowledge: z.boolean().optional() }),
  z.object({ kind: z.literal("remove_wall"), wallId: Id, acknowledge: z.boolean().optional() }),
  z.object({ kind: z.literal("add_opening"), id: Id.optional(), wallId: Id, openingKind: z.enum(["door", "window"]), offset: z.number().min(0), width: Length, height: Length, sill: z.number().min(0), acknowledge: z.boolean().optional() }),
  z.object({ kind: z.literal("remove_opening"), openingId: Id }),
  z.object({ kind: z.literal("set_roof"), roofKind: z.enum(["none", "flat", "shed", "gable"]), pitchDeg: z.number().min(0).max(60), acknowledge: z.boolean().optional() }),
  z.object({ kind: z.literal("set_element_material"), elementId: Id, material: Material }),
  z.object({ kind: z.literal("set_surface_material"), surface: Surface, material: Material }),
]);
export type ModelOperation = z.infer<typeof ModelOperation>;

export const OPERATION_KINDS = ModelOperation.options.map((option) => option.shape.kind.value);

/**
 * The flat shape a language model is asked to produce. Flat, because a discriminated union does not survive
 * the Gemini schema subset. Each entry is normalised into a ModelOperation below, which rejects anything malformed.
 */
export const WireOperation = z.object({
  kind: z.enum(OPERATION_KINDS as [string, ...string[]]),
  id: z.string().nullable().optional(),
  a: Point.nullable().optional(),
  b: Point.nullable().optional(),
  to: Point.nullable().optional(),
  end: z.enum(["a", "b"]).nullable().optional(),
  thickness: z.number().nullable().optional(),
  height: z.number().nullable().optional(),
  base: z.number().nullable().optional(),
  wallId: z.string().nullable().optional(),
  openingId: z.string().nullable().optional(),
  elementId: z.string().nullable().optional(),
  openingKind: z.enum(["door", "window"]).nullable().optional(),
  offset: z.number().nullable().optional(),
  width: z.number().nullable().optional(),
  sill: z.number().nullable().optional(),
  roofKind: z.enum(["none", "flat", "shed", "gable"]).nullable().optional(),
  pitchDeg: z.number().nullable().optional(),
  material: z.enum(MATERIAL_NAMES as [string, ...string[]]).nullable().optional(),
  surface: Surface.nullable().optional(),
  acknowledge: z.boolean().nullable().optional(),
});
export type WireOperation = z.infer<typeof WireOperation>;

export const OperationPlan = z.object({
  operations: z.array(WireOperation).max(12),
  summary: z.string().max(300),
  unsupported: z.array(z.string().max(200)).max(5),
});
export type OperationPlan = z.infer<typeof OperationPlan>;

/** Drops null fields and checks the result against the discriminated union. Returns the reason on failure. */
export function normaliseOperation(wire: WireOperation): { ok: true; operation: ModelOperation } | { ok: false; message: string } {
  const present = Object.fromEntries(Object.entries(wire).filter(([, value]) => value !== null && value !== undefined));
  const parsed = ModelOperation.safeParse(present);
  if (!parsed.success) return { ok: false, message: `${wire.kind}: ${parsed.error.issues[0]?.message ?? "malformed"}` };
  return { ok: true, operation: parsed.data };
}

export type OperationRefusal = { index: number; message: string; needsConfirmation: boolean; elementIds: string[] };
export type AppliedOperation = { index: number; kind: ModelOperation["kind"]; summary: string; targets: string[] };
export type OperationResult =
  | { ok: true; model: Geometry; applied: AppliedOperation[] }
  | { ok: false; refusals: OperationRefusal[] };

type Step =
  | { ok: true; model: Geometry; targets: string[]; summary: string }
  | { ok: false; message: string; needsConfirmation?: boolean; elementIds?: string[] };

const ELEMENT_LISTS = ["walls", "slabs", "stairs", "pergolas", "columns"] as const;

function elementIds(model: Geometry): string[] {
  return ELEMENT_LISTS.flatMap((key) => ((model[key] as { id: string }[] | undefined) ?? []).map((item) => item.id));
}

function nextId(taken: string[], prefix: string) {
  let n = taken.length + 1;
  while (taken.includes(`${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
}

/** Protection applies to architecture confirmed before the plan started, not to walls the plan itself creates. */
function refuseConfirmed(origin: Geometry, id: string, acknowledge: boolean | undefined): Step | null {
  if (isConfirmed(origin, id) && !acknowledge) {
    return { ok: false, message: `${id} is confirmed. Confirm the change to replace it.`, needsConfirmation: true, elementIds: [id] };
  }
  return null;
}

function viaEdit(model: Geometry, edit: Parameters<typeof applyEdit>[1], targets: string[], summary: string): Step {
  const result = applyEdit(model, edit);
  if (!result.ok) return { ok: false, message: result.message };
  return { ok: true, model: result.model, targets, summary };
}

function applyOne(model: Geometry, op: ModelOperation, origin: Geometry): Step {
  switch (op.kind) {
    case "add_wall": {
      const length = Math.hypot(op.b[0] - op.a[0], op.b[1] - op.a[1]);
      if (length < 0.05) return { ok: false, message: "A new wall must be longer than 5 cm." };
      const id = op.id ?? nextId(elementIds(model), "wall");
      if (elementIds(model).includes(id)) return { ok: false, message: `${id} is already used.` };
      const next = structuredClone(model);
      next.walls.push({ id, a: op.a, b: op.b, thickness: op.thickness, height: op.height, base: op.base, provenance: "confirmed" });
      return { ok: true, model: next, targets: [id], summary: `Added wall ${id}.` };
    }
    case "set_wall_height": {
      const blocked = refuseConfirmed(origin, op.wallId, op.acknowledge);
      if (blocked) return blocked;
      return viaEdit(model, { kind: "set_wall_height", wallId: op.wallId, height: op.height, acknowledge: true }, [op.wallId], `Set wall ${op.wallId} to ${op.height} high.`);
    }
    case "move_wall_end": {
      const blocked = refuseConfirmed(origin, op.wallId, op.acknowledge);
      if (blocked) return blocked;
      return viaEdit(model, { kind: "move_wall_end", wallId: op.wallId, end: op.end, to: op.to, acknowledge: true }, [op.wallId], `Moved the ${op.end === "a" ? "start" : "end"} of wall ${op.wallId}.`);
    }
    case "remove_wall": {
      const wall = model.walls.find((item) => item.id === op.wallId);
      if (!wall) return { ok: false, message: `No wall ${op.wallId}.` };
      const blocked = refuseConfirmed(origin, op.wallId, op.acknowledge);
      if (blocked) return blocked;
      const openings = model.openings.filter((item) => item.wallId === op.wallId).map((item) => item.id);
      const rooms = (model.rooms ?? []).filter((room) => room.wallIds.includes(op.wallId)).map((room) => room.id);
      return viaEdit(model, { kind: "remove_element", elementId: op.wallId, acknowledge: true }, [op.wallId, ...openings, ...rooms], `Removed wall ${op.wallId}.`);
    }
    case "add_opening": {
      const wall = model.walls.find((item) => item.id === op.wallId);
      if (!wall) return { ok: false, message: `No wall ${op.wallId}.` };
      const blocked = refuseConfirmed(origin, op.wallId, op.acknowledge);
      if (blocked) return blocked;
      const length = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
      if (op.offset + op.width > length + 1e-9) return { ok: false, message: `The opening is longer than wall ${op.wallId}.` };
      if (op.sill + op.height > wall.height + 1e-9) return { ok: false, message: `The opening is taller than wall ${op.wallId}.` };
      const clash = model.openings.some((item) => item.wallId === op.wallId && op.offset < item.offset + item.width && item.offset < op.offset + op.width);
      if (clash) return { ok: false, message: `An opening already occupies that place on wall ${op.wallId}.` };
      const id = op.id ?? nextId(model.openings.map((item) => item.id), "opening");
      if (model.openings.some((item) => item.id === id)) return { ok: false, message: `${id} is already used.` };
      const next = structuredClone(model);
      next.openings.push({ id, wallId: op.wallId, kind: op.openingKind, offset: op.offset, width: op.width, height: op.height, sill: op.sill });
      return { ok: true, model: next, targets: [id], summary: `Added a ${op.openingKind} to wall ${op.wallId}.` };
    }
    case "remove_opening": {
      if (!model.openings.some((item) => item.id === op.openingId)) return { ok: false, message: `No opening ${op.openingId}.` };
      const next = structuredClone(model);
      next.openings = next.openings.filter((item) => item.id !== op.openingId);
      return { ok: true, model: next, targets: [op.openingId], summary: `Removed opening ${op.openingId}.` };
    }
    case "set_roof": {
      const next = structuredClone(model);
      next.roof = { kind: op.roofKind, pitchDeg: op.pitchDeg };
      return { ok: true, model: next, targets: ["roof"], summary: `Set the roof to ${op.roofKind}.` };
    }
    case "set_element_material": {
      if (!elementIds(model).includes(op.elementId)) return { ok: false, message: `No element ${op.elementId}.` };
      return viaEdit(model, { kind: "set_material", elementId: op.elementId, material: op.material, color: materialColour(op.material) }, [op.elementId], `Set ${op.elementId} to ${op.material}.`);
    }
    case "set_surface_material": {
      const next = structuredClone(model);
      next.materials = { ...next.materials, [op.surface]: materialColour(op.material) };
      return { ok: true, model: next, targets: [`surface:${op.surface}`], summary: `Set the ${op.surface} to ${op.material}.` };
    }
  }
}

/** Ids of every element whose value differs between two models. Surfaces are reported as `surface:<name>`. */
export function changedTargets(before: Geometry, after: Geometry): string[] {
  const changed = new Set<string>();
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  keys.delete("revision");
  for (const key of keys) {
    const a = (before as Record<string, unknown>)[key];
    const b = (after as Record<string, unknown>)[key];
    if (key === "materials") {
      for (const surface of ["floor", "walls", "ceiling", "roof"] as const) {
        if ((before.materials as Record<string, string>)[surface] !== (after.materials as Record<string, string>)[surface]) changed.add(`surface:${surface}`);
      }
      continue;
    }
    const identified = (list: unknown) => Array.isArray(list) && list.every((item) => item !== null && typeof item === "object" && ("id" in item || "elementId" in item));
    if ((Array.isArray(a) || Array.isArray(b)) && (identified(a) || a === undefined) && (identified(b) || b === undefined)) {
      const itemsA = new Map(((a ?? []) as Record<string, unknown>[]).map((item) => [String(item.id ?? item.elementId), JSON.stringify(item)]));
      const itemsB = new Map(((b ?? []) as Record<string, unknown>[]).map((item) => [String(item.id ?? item.elementId), JSON.stringify(item)]));
      for (const id of new Set([...itemsA.keys(), ...itemsB.keys()])) if (itemsA.get(id) !== itemsB.get(id)) changed.add(id);
      continue;
    }
    if (JSON.stringify(a) !== JSON.stringify(b)) changed.add(key);
  }
  return [...changed];
}

/**
 * Applies operations in order. The plan is atomic: if any operation is refused, or the change would touch an
 * element outside that operation's targets, or the result is invalid, the model is returned unchanged.
 */
export function applyOperations(model: Geometry, operations: ModelOperation[]): OperationResult {
  let current = model;
  const applied: AppliedOperation[] = [];
  const refusals: OperationRefusal[] = [];

  operations.forEach((op, index) => {
    const step = applyOne(current, op, model);
    if (!step.ok) {
      refusals.push({ index, message: step.message, needsConfirmation: step.needsConfirmation ?? false, elementIds: step.elementIds ?? [] });
      return;
    }
    const allowed = new Set(step.targets);
    const stray = changedTargets(current, step.model).filter((id) => !allowed.has(id));
    if (stray.length > 0) {
      refusals.push({ index, message: `Refused: this change would also alter ${stray.join(", ")}.`, needsConfirmation: false, elementIds: stray });
      return;
    }
    current = step.model;
    applied.push({ index, kind: op.kind, summary: step.summary, targets: step.targets });
  });

  if (refusals.length > 0) return { ok: false, refusals };
  const validation = validateGeometry(current);
  if (!validation.ok) {
    return { ok: false, refusals: [{ index: -1, message: validation.errors[0]?.message ?? "The change would make the model invalid.", needsConfirmation: false, elementIds: [] }] };
  }
  return { ok: true, model: { ...current, revision: (model.revision ?? 0) + 1 }, applied };
}

/** A compact, id-keyed description of the model for the language model to refer to. Rooms are the slabs, labelled by space. */
export function describeModel(model: Geometry): string {
  const walls = model.walls.map((wall) => `wall ${wall.id}${wall.spaceId ? ` (space ${wall.spaceId})` : ""}: (${wall.a[0]}, ${wall.a[1]}) to (${wall.b[0]}, ${wall.b[1]}), height ${wall.height}${wall.provenance === "confirmed" ? ", confirmed" : ""}`);
  const openings = model.openings.map((item) => `opening ${item.id}: ${item.kind} on wall ${item.wallId}, offset ${item.offset}, width ${item.width}, height ${item.height}, sill ${item.sill}`);
  const rooms = (model.slabs ?? []).map((slab) => `room slab ${slab.id}: "${slab.label}" (space ${slab.spaceId}), base ${slab.base}${slab.provenance === "confirmed" ? ", confirmed" : ""}`);
  const stairs = (model.stairs ?? []).map((stair) => `stair ${stair.id}: "${stair.label}"${stair.provenance === "confirmed" ? ", confirmed" : ""}`);
  const pergolas = (model.pergolas ?? []).map((item) => `pergola ${item.id}: "${item.label}", height ${item.height}`);
  const levels = (model.levels ?? []).map((level) => `level ${level.id}: "${level.name}", base ${level.base}, height ${level.height}`);
  return [
    `units: ${model.units}`,
    `roof: ${model.roof.kind}, pitch ${model.roof.pitchDeg} degrees`,
    `materials: floor ${model.materials.floor}, walls ${model.materials.walls}, ceiling ${model.materials.ceiling}, roof ${model.materials.roof}`,
    `surfaces you can change with set_surface_material: floor, walls, ceiling, roof`,
    ...levels,
    ...rooms,
    ...walls,
    ...openings,
    ...stairs,
    ...pergolas,
  ].join("\n");
}

/**
 * Makes an AI plan safe to show and apply. Any operation that does not validate is dropped and named in
 * `unsupported`; any acknowledgement the model wrote is removed, because only the user can agree to change
 * confirmed architecture. The plan is never applied here.
 */
export function sanitisePlan(plan: OperationPlan): OperationPlan {
  const operations: WireOperation[] = [];
  const unsupported = [...plan.unsupported];
  plan.operations.forEach((wire, index) => {
    const stripped: WireOperation = { ...wire, acknowledge: undefined };
    const checked = normaliseOperation(stripped);
    if (checked.ok) operations.push(stripped);
    else unsupported.push(`Operation ${index + 1} was left out: ${checked.message}`);
  });
  return {
    operations,
    summary: plan.summary.slice(0, 300),
    unsupported: unsupported.slice(0, 5).map((item) => item.slice(0, 200)),
  };
}

export const INTERPRETER_SYSTEM = [
  "You translate an architect's request into operations on an existing building model.",
  "Output JSON only: {\"operations\": [...], \"summary\": \"...\", \"unsupported\": [...]}.",
  "Use only the ids listed in the model. Never invent an id. Lengths are in the model's units.",
  "Each operation has a kind from the allowed list and only the fields that kind needs.",
  "Put in \"unsupported\" any part of the request no operation can express, such as a new room name or a new floor.",
  "Set acknowledge to true only when the user explicitly asked to change a confirmed element.",
].join(" ");

export type InterpreterCall = (request: { system: string; user: string }) => Promise<unknown>;

export type InterpretResult =
  | { ok: true; plan: OperationPlan; operations: ModelOperation[]; unsupported: string[] }
  | { ok: false; message: string };

/**
 * Asks the interpreter for a plan and validates it. It does not apply the plan: the caller shows the plan
 * and applies it with applyOperations after the user agrees. `call` is injected, so the request path, budget
 * and logging belong to the caller.
 */
export async function interpretRequest(model: Geometry, text: string, call: InterpreterCall): Promise<InterpretResult> {
  const raw = await call({ system: INTERPRETER_SYSTEM, user: `${describeModel(model)}\n\nRequest: ${text}` });
  const parsed = OperationPlan.safeParse(raw);
  if (!parsed.success) return { ok: false, message: "The request could not be read as a plan. Nothing was changed." };
  const operations: ModelOperation[] = [];
  for (const wire of parsed.data.operations) {
    const normalised = normaliseOperation(wire);
    if (!normalised.ok) return { ok: false, message: `${normalised.message}. Nothing was changed.` };
    operations.push(normalised.operation);
  }
  return { ok: true, plan: parsed.data, operations, unsupported: parsed.data.unsupported };
}
