import { validateGeometry } from "@/lib/geometry/validate";
import type { Geometry } from "@/lib/vision/schemas";

// The authoritative architectural model is the shared Geometry contract. This module changes it only
// through targeted, validated edits, keeps confirmed architecture from being replaced silently, and keeps
// undo and redo. Pure code: no I/O.

type Confirmable = { id: string; provenance?: string };

/** Every element that carries provenance, across the element kinds the model holds. */
function elements(model: Geometry): Confirmable[] {
  return [
    ...model.walls, ...model.openings, ...(model.slabs ?? []), ...(model.stairs ?? []), ...(model.pergolas ?? []), ...(model.columns ?? []), ...(model.forms ?? []),
  ];
}

export function isConfirmed(model: Geometry, id: string) {
  return elements(model).some((element) => element.id === id && element.provenance === "confirmed");
}

export function confirmedIds(model: Geometry): string[] {
  return elements(model).filter((element) => element.provenance === "confirmed").map((element) => element.id);
}

/**
 * Confirmed elements in `previous` that `next` removes or downgrades. Removal needs an explicit list of
 * element ids; without it, the save is refused rather than losing confirmed architecture.
 */
export function preserveConfirmed(previous: Geometry, next: Geometry, removals: readonly string[] = []) {
  const current = new Map(elements(next).map((element) => [element.id, element]));
  const lost = confirmedIds(previous).filter((id) => {
    const now = current.get(id);
    const kept = now !== undefined && now.provenance === "confirmed";
    return !kept && !removals.includes(id);
  });
  return { ok: lost.length === 0, lost };
}

const COLLECTIONS = ["walls", "openings", "slabs", "stairs", "pergolas", "columns", "forms"] as const;

/**
 * Refinement from further references: `next` is rebuilt from more evidence, but every element the user
 * confirmed in `previous` stays as confirmed (same id, same values, same finish). Confirmed elements the
 * refinement no longer contains are returned in `lost`, never dropped silently; the result is validated.
 */
export function carryConfirmed(previous: Geometry, next: Geometry): { ok: true; model: Geometry; kept: string[]; lost: string[] } | { ok: false; message: string } {
  const model = structuredClone(next);
  const kept: string[] = [], lost: string[] = [];
  for (const key of COLLECTIONS) {
    const before = (previous[key] ?? []) as Confirmable[];
    const after = model[key] as Confirmable[] | undefined;
    for (const element of before) {
      if (element.provenance !== "confirmed") continue;
      const index = after?.findIndex((item) => item.id === element.id) ?? -1;
      if (index < 0) { lost.push(element.id); continue; }
      after![index] = structuredClone(element);
      kept.push(element.id);
    }
  }
  const finishes = (previous.elementMaterials ?? []).filter((item) => kept.includes(item.elementId));
  if (finishes.length) model.elementMaterials = [...(model.elementMaterials ?? []).filter((item) => !kept.includes(item.elementId)), ...finishes];
  const result = validateGeometry(model);
  if (!result.ok) return { ok: false, message: result.errors[0]?.message ?? "The refined model conflicts with confirmed elements." };
  return { ok: true, model, kept, lost };
}

export type Edit =
  | { kind: "move_wall_end"; wallId: string; end: "a" | "b"; to: [number, number]; acknowledge?: boolean }
  | { kind: "set_wall_height"; wallId: string; height: number; acknowledge?: boolean }
  | { kind: "set_material"; elementId: string; material: string; color: string }
  | { kind: "confirm_element"; elementId: string }
  | { kind: "remove_element"; elementId: string; acknowledge?: boolean };

export type EditResult = { ok: true; model: Geometry } | { ok: false; message: string };

const CONFIRMED_MESSAGE = "This element is confirmed. Confirm the change to replace it.";

/** Applies one targeted edit. Other elements keep their ids and values. The result must validate. */
export function applyEdit(model: Geometry, edit: Edit): EditResult {
  const next = structuredClone(model);
  const bump = (value: Geometry) => ({ ...value, revision: (model.revision ?? 0) + 1 });
  const guard = (id: string, acknowledged?: boolean) => {
    if (isConfirmed(model, id) && !acknowledged) return CONFIRMED_MESSAGE;
    return null;
  };

  switch (edit.kind) {
    case "move_wall_end": {
      const wall = next.walls.find((w) => w.id === edit.wallId);
      if (!wall) return { ok: false, message: "No wall has that id." };
      const blocked = guard(wall.id, edit.acknowledge);
      if (blocked) return { ok: false, message: blocked };
      if (edit.end === "a") wall.a = edit.to; else wall.b = edit.to;
      wall.provenance = "confirmed";
      break;
    }
    case "set_wall_height": {
      const wall = next.walls.find((w) => w.id === edit.wallId);
      if (!wall) return { ok: false, message: "No wall has that id." };
      const blocked = guard(wall.id, edit.acknowledge);
      if (blocked) return { ok: false, message: blocked };
      wall.height = edit.height;
      wall.provenance = "confirmed";
      break;
    }
    case "set_material": {
      if (!elements(next).some((element) => element.id === edit.elementId)) return { ok: false, message: "No element has that id." };
      const others = (next.elementMaterials ?? []).filter((item) => item.elementId !== edit.elementId);
      next.elementMaterials = [...others, { elementId: edit.elementId, material: edit.material, color: edit.color }];
      break;
    }
    case "confirm_element": {
      const element = elements(next).find((item) => item.id === edit.elementId);
      if (!element) return { ok: false, message: "No element has that id." };
      element.provenance = "confirmed";
      break;
    }
    case "remove_element": {
      const blocked = guard(edit.elementId, edit.acknowledge);
      if (blocked) return { ok: false, message: blocked };
      next.walls = next.walls.filter((w) => w.id !== edit.elementId);
      next.openings = next.openings.filter((o) => o.wallId !== edit.elementId && o.id !== edit.elementId);
      if (next.slabs) next.slabs = next.slabs.filter((s) => s.id !== edit.elementId);
      if (next.stairs) next.stairs = next.stairs.filter((s) => s.id !== edit.elementId);
      if (next.pergolas) next.pergolas = next.pergolas.filter((p) => p.id !== edit.elementId);
      if (next.columns) next.columns = next.columns.filter((c) => c.id !== edit.elementId);
      if (next.forms) next.forms = next.forms.filter((form) => form.id !== edit.elementId);
      next.elementMaterials = (next.elementMaterials ?? []).filter((item) => item.elementId !== edit.elementId);
      if (next.uncertainty) next.uncertainty = next.uncertainty.filter((item) => item.elementId !== edit.elementId);
      if (next.sourceLinks) next.sourceLinks = next.sourceLinks.filter((item) => item.elementId !== edit.elementId);
      // A room keeps its own id; it only stops listing the removed wall.
      if (next.rooms) next.rooms = next.rooms.map((room) => (room.wallIds.includes(edit.elementId) ? { ...room, wallIds: room.wallIds.filter((id) => id !== edit.elementId) } : room));
      break;
    }
  }

  const result = validateGeometry(next);
  if (!result.ok) return { ok: false, message: result.errors[0]?.message ?? "The change would make the model invalid." };
  return { ok: true, model: bump(next) };
}

/** JSON with object keys sorted, so a model read back from the database (jsonb reorders keys) compares equal. */
function sortedJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(sortedJson).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj).filter((k) => obj[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${sortedJson(obj[k])}`).join(",")}}`;
}

/** Whether two models describe the same architecture. The revision counter is bookkeeping and is ignored. */
export function sameModel(a: Geometry, b: Geometry): boolean {
  return a === b || sortedJson({ ...a, revision: undefined }) === sortedJson({ ...b, revision: undefined });
}

// ---- Undo and redo --------------------------------------------------------------------------------

export const HISTORY_LIMIT = 50;
export type History = { past: Geometry[]; present: Geometry; future: Geometry[] };

export function createHistory(present: Geometry): History {
  return { past: [], present, future: [] };
}

/** Records a new present; the previous one becomes undoable and any redo branch is discarded. */
export function commit(history: History, next: Geometry): History {
  return { past: [...history.past, history.present].slice(-HISTORY_LIMIT), present: next, future: [] };
}

export function undo(history: History): History {
  const previous = history.past[history.past.length - 1];
  if (!previous) return history;
  return { past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future] };
}

export function redo(history: History): History {
  const [next, ...rest] = history.future;
  if (!next) return history;
  return { past: [...history.past, history.present].slice(-HISTORY_LIMIT), present: next, future: rest };
}
