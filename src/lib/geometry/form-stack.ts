import { componentExtent, type ComponentType } from "./component-schema";
import type { Form } from "./form-schema";

/** The form role a placed component takes. */
export const COMPONENT_ROLE: Record<ComponentType, Form["role"]> = {
  dome: "dome", drum: "dome", tower: "tower", arcade: "arcade", gateway: "gateway", vault: "vault", plinth: "plinth",
  colonnade: "colonnade", spire: "spire", moulding: "ornament", screen: "screen", buttress: "buttress", seating: "seating",
  truss: "truss", canopy: "canopy", louver: "screen", balcony: "balcony", skylight: "roof",
  staircase: "core", ramp: "core", furniture: "fixture", fixture: "fixture", landscape: "landscape",
};

/** Highest point of a form, in model units: what a form resting on it stands on. */
export function formTop(form: Form): number {
  switch (form.kind) {
    case "component": return form.base + componentExtent(form.component).height;
    case "sweep": {
      const zMax = form.elevations ? Math.max(...form.elevations) : 0;
      return form.base + zMax + Math.max(form.height, form.endHeight ?? form.height);
    }
    case "loft": return form.base + Math.max(...form.profiles.map(({ elevation }) => elevation));
    case "revolve": return form.base + Math.max(...form.profile.map(([, y]) => y));
    case "extrude": return form.base + form.height;
    case "mesh": return form.base + Math.max(...form.vertices.map(([, , z]) => z));
  }
}

/**
 * After a form changes, every form that rests on it, directly or through others, moves to stay seated on its
 * support: a taller drum lifts its dome and the dome's finial. Returns the new list and the ids that moved.
 */
export function restack(forms: Form[], changedIds: Iterable<string>): { forms: Form[]; moved: string[] } {
  const byId = new Map(forms.map((form) => [form.id, form]));
  const moved = new Set<string>();
  const queue = [...changedIds];
  const seen = new Set<string>();
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const support = byId.get(id);
    if (!support) continue;
    const top = formTop(support);
    for (const form of byId.values()) {
      if (form.restsOn !== id || Math.abs(form.base - top) < 1e-9) {
        if (form.restsOn === id) queue.push(form.id);
        continue;
      }
      byId.set(form.id, { ...form, base: top });
      moved.add(form.id);
      queue.push(form.id);
    }
  }
  return { forms: forms.map((form) => byId.get(form.id)!), moved: [...moved] };
}

/** Ids of the forms resting on the given ones, transitively. */
export function dependents(forms: Form[], ids: Iterable<string>): Set<string> {
  const out = new Set<string>();
  const queue = [...ids];
  while (queue.length) {
    const id = queue.shift()!;
    for (const form of forms) if (form.restsOn === id && !out.has(form.id)) { out.add(form.id); queue.push(form.id); }
  }
  return out;
}
