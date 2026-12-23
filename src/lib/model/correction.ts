import { applyEdit, isConfirmed, type Edit } from "./canonical";
import type { Geometry } from "@/lib/vision/schemas";
import { MATERIAL_NAMES, materialColour } from "./materials";

// Deterministic corrections. A sentence is either turned into one canonical edit or refused with the reason.
// Nothing is guessed: an element must be named, and a change to confirmed architecture must say so.

/** Materials named in a sentence, with the colour the model stores for them. */
const MATERIALS = [...MATERIAL_NAMES].sort((a, b) => b.length - a.length).map((name) => ({
  name,
  pattern: new RegExp(`\\b${name.replaceAll("-", "(?:-|\\s+)")}\\b`, "i"),
}));

export type CorrectionResult =
  | { ok: true; model: Geometry; summary: string }
  | { ok: false; message: string; needsConfirmation?: boolean };

/** A wall is named by its number in the list ("wall 3") or its id ("wall classroom-1.w0"). */
function wallRef(text: string, model: Geometry): string | null {
  const byNumber = /\bwall\s+(\d{1,3})\b/i.exec(text);
  if (byNumber) {
    const index = Number(byNumber[1]) - 1;
    return model.walls[index]?.id ?? null;
  }
  const byId = /\bwall\s+([a-z0-9][a-z0-9._-]{0,79})\b/i.exec(text);
  if (byId && model.walls.some((wall) => wall.id === byId[1])) return byId[1];
  return null;
}

function metres(text: string): number | null {
  const match = /(\d+(?:\.\d+)?)\s*(m|metres?|meters?)\b/i.exec(text);
  return match ? Number(match[1]) : null;
}

function refuse(message: string, needsConfirmation = false): CorrectionResult {
  return { ok: false, message, needsConfirmation };
}

/**
 * Turns one correction into one canonical edit. Only the named element changes. A confirmed wall changes only
 * when the sentence says so ("anyway" or "confirmed change").
 */
export function applyCorrection(model: Geometry, sentence: string): CorrectionResult {
  const text = sentence.trim();
  if (!text) return refuse("Describe the change, for example “make wall 3 0.3 m higher”.");
  const wallId = wallRef(text, model);
  const acknowledge = /\b(anyway|confirmed change)\b/i.test(text);
  let edit: Edit | null = null;
  let summary = "";

  const removal = /\b(remove|delete)\b/i.exec(text);
  const confirm = /\bconfirm\b/i.test(text) && !removal;
  const height = /\b(higher|taller|lower|shorter|height)\b/i.test(text) ? metres(text) : null;
  const move = /\bmove\b.*\bend\b.*?(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)/i.exec(text);
  const material = MATERIALS.find(({ pattern }) => pattern.test(text))?.name;

  if (!wallId) {
    if (removal || confirm || height !== null || material || move) return refuse("Name the element, for example “wall 3”.");
    return refuse("I could not turn that into a change. Name a wall and what to change: height, material, or the position of one end.");
  }

  if (removal) {
    edit = { kind: "remove_element", elementId: wallId, acknowledge };
    summary = `Removed wall ${wallId}.`;
  } else if (confirm) {
    edit = { kind: "confirm_element", elementId: wallId };
    summary = `Confirmed wall ${wallId}.`;
  } else if (move) {
    const to: [number, number] = [Number(move[1]), Number(move[2])];
    const end = /\bstart\b/i.test(text) ? "a" : "b";
    edit = { kind: "move_wall_end", wallId, end, to, acknowledge };
    summary = `Moved the ${end === "a" ? "start" : "end"} of wall ${wallId}.`;
  } else if (height !== null) {
    const signed = /\b(lower|shorter)\b/i.test(text) ? -height : /\b(higher|taller)\b/i.test(text) ? height : 0;
    const current = model.walls.find((wall) => wall.id === wallId)?.height ?? 0;
    const target = /\bheight\b/i.test(text) && !/\b(higher|taller|lower|shorter)\b/i.test(text) ? height : current + signed;
    if (target <= 0) return refuse("A wall must stay taller than zero.");
    edit = { kind: "set_wall_height", wallId, height: Math.round(target * 1000) / 1000, acknowledge };
    summary = `Set the height of wall ${wallId} to ${Math.round(target * 1000) / 1000} m.`;
  } else if (material) {
    if (!acknowledge && isConfirmed(model, wallId) && model.elementMaterials?.some((finish) => finish.elementId === wallId)) {
      return refuse(`Wall ${wallId} has a confirmed finish. Say “anyway” to change it.`, true);
    }
    edit = { kind: "set_material", elementId: wallId, material, color: materialColour(material) };
    summary = `Set wall ${wallId} to ${material.replaceAll("-", " ")}.`;
  } else {
    return refuse("I could not tell which change to make. Say the height, the material, the end to move, or remove or confirm the wall.");
  }

  const result = applyEdit(model, edit);
  if (!result.ok) {
    const confirmed = /confirmed/i.test(result.message);
    return refuse(confirmed ? `Wall ${wallId} is confirmed. Say “anyway” to change it.` : result.message, confirmed);
  }
  return { ok: true, model: result.model, summary };
}
