import { roomBoundary, roomOverlap } from "../geometry/room-boundary";
import { validateGeometry } from "../geometry/validate";
import { changedTargets, type ModelOperation } from "../model/operations";
import { compileConstruction } from "./construction";
import { ConstructionPlan } from "./construction-schema";
import { compiledMassId } from "./massing";
import { Geometry, type SpecFact } from "./schemas";
import type { SpatialProgram } from "./spatial-program";

export function compiledMassCandidates(plan: ConstructionPlan) {
  return (plan.masses ?? []).flatMap((mass, index) => mass.subtract || mass.visibleIn?.length || mass.on || mass.assembly
    ? [] : [{ id: compiledMassId(index, mass.label), label: mass.label, index }]);
}

/** Recompile a coupled source mass, then transfer only the proven construction delta to the saved model. */
export function editCompiledMass(model: Geometry, plan: ConstructionPlan, operation: Extract<ModelOperation, { kind: "edit_mass" }>,
  facts?: SpecFact[], spatial?: SpatialProgram) {
  const refuse = (error: string) => ({ ok: false as const, error });
  const candidate = compiledMassCandidates(plan).find(({ id }) => id === operation.massId);
  if (!candidate || model.units !== "m" || !model.footprints?.some(({ id }) => id.startsWith(`${operation.massId}-`))) {
    return refuse("This mass has no verified co-compiled recipe in this model's units.");
  }
  const { index } = candidate;
  const mass = plan.masses![index];
  const { material, materialColor, ...changes } = operation.changes ?? {};
  if (changes.label !== undefined || changes.fromLevelId !== undefined || changes.toLevelId !== undefined ||
      changes.slabThicknesses !== undefined || changes.courtyard !== undefined || changes.detached !== undefined) {
    return refuse("Keep the source mass identity, storey range, court and attachment type when editing a coupled mass.");
  }
  const updated = { ...mass, ...changes };
  if (material || materialColor) {
    const finish = material ?? mass.finish?.material;
    if (!finish) return refuse("Specify a mass finish material with its colour.");
    updated.finish = { material: finish, color: materialColor ?? (material === mass.finish?.material ? mass.finish?.color : undefined) };
  }
  if (operation.transform) {
    const { pivot = updated.outline[0], rotationDeg = 0, translate = [0, 0], planScale = 1 } = operation.transform;
    const theta = rotationDeg * Math.PI / 180, cos = Math.cos(theta) * planScale, sin = Math.sin(theta) * planScale;
    const vector = ([x, y]: [number, number]): [number, number] => [x * cos - y * sin, x * sin + y * cos];
    const point = ([x, y]: [number, number]): [number, number] => {
      const [u, v] = vector([x - pivot[0], y - pivot[1]]);
      return [u + pivot[0] + translate[0], v + pivot[1] + translate[1]];
    };
    updated.outline = updated.outline.map(point);
    if (updated.plateStep) updated.plateStep = { ...updated.plateStep, pivot: point(updated.plateStep.pivot),
      shift: updated.plateStep.shift && vector(updated.plateStep.shift) };
  }
  const revised = ConstructionPlan.safeParse({ ...plan, masses: plan.masses!.map((item, i) => i === index ? updated : item) });
  if (!revised.success) return refuse("The proposed coupled mass exceeds the existing construction bounds.");
  const sources = Math.max(0, ...plan.references.map(({ source }) => source + 1));
  const before = compileConstruction(plan, sources, facts, spatial).geometry;
  const afterResult = compileConstruction(revised.data, sources, facts, spatial);
  const after = afterResult.geometry;
  if (!before || !after) return refuse(afterResult.issues[0] ?? "The source or revised composition could not be compiled safely.");
  const delta = new Set(changedTargets(before, after));
  if (!delta.size) return refuse("The coupled mass edit produces no architectural changes.");
  const editableGroups = new Set(["walls", "slabs", "openings", "forms", "footprints", "elementMaterials"]);
  const oldFields = before as Record<string, unknown>, newFields = after as Record<string, unknown>;
  if ([...new Set([...Object.keys(before), ...Object.keys(after)])].some((key) => !editableGroups.has(key) &&
      JSON.stringify(oldFields[key]) !== JSON.stringify(newFields[key]))) {
    return refuse("The coupled edit would change an unsupported source relationship or model field.");
  }

  const handled = new Set<string>();
  const structural = new Set<string>();
  let conflict: string | undefined;
  function merge<T>(existing: T[] | undefined, original: T[] | undefined, revised: T[] | undefined,
    idOf: (item: T) => string, changesStructure = false): T[] | undefined {
    const old = new Map(original?.map((item) => [idOf(item), item]));
    const next = new Map(revised?.map((item) => [idOf(item), item]));
    const active = new Map(existing?.map((item) => [idOf(item), item]));
    for (const id of new Set([...old.keys(), ...next.keys()])) {
      const prior = old.get(id), replacement = next.get(id), current = active.get(id);
      if (JSON.stringify(prior) === JSON.stringify(replacement)) continue;
      handled.add(id);
      if (changesStructure) structural.add(id);
      const provenance = (current as { provenance?: string } | undefined)?.provenance;
      // Serialized geometry can omit undefined fields retained by a fresh compile.
      if (JSON.stringify(current) !== JSON.stringify(prior) || provenance === "observed" || provenance === "confirmed") {
        conflict ??= id;
        continue;
      }
      if (replacement) active.set(id, replacement);
      else active.delete(id);
    }
    return active.size || existing ? [...active.values()] : undefined;
  }
  const idOf = ({ id }: { id: string }) => id;
  const next = { ...model, revision: (model.revision ?? 0) + 1,
    walls: merge(model.walls, before.walls, after.walls, idOf, true) ?? [],
    slabs: merge(model.slabs, before.slabs, after.slabs, idOf, true),
    openings: merge(model.openings, before.openings, after.openings, idOf),
    forms: merge(model.forms, before.forms, after.forms, idOf, true),
    footprints: merge(model.footprints, before.footprints, after.footprints, idOf),
    elementMaterials: merge(model.elementMaterials, before.elementMaterials, after.elementMaterials, ({ elementId }) => elementId),
  };
  if (conflict) return refuse(`The coupled edit would overwrite an independent or protected change to ${conflict}.`);
  if ([...delta].some((id) => !handled.has(id))) return refuse("The coupled edit would change geometry outside the supported source boundary.");
  if ([...model.walls, ...model.openings, ...(model.slabs ?? []), ...(model.forms ?? [])].some(({ id, provenance }) =>
    handled.has(id) && (provenance === "observed" || provenance === "confirmed"))) return refuse("The coupled edit would change a protected architectural element.");
  const ownedOpenings = new Map(before.openings.map((opening) => [opening.id, JSON.stringify(opening)]));
  if (model.openings.some((opening) => structural.has(opening.wallId) && ownedOpenings.get(opening.id) !== JSON.stringify(opening)) ||
      model.forms?.some(({ restsOn }) => restsOn && structural.has(restsOn)) ||
      model.editableMasses?.some(({ memberIds }) => memberIds.some((id) => handled.has(id)))) {
    return refuse("An independently edited opening, assembly or mass depends on this coupled geometry.");
  }
  for (const room of model.rooms ?? []) {
    if (!room.outline || !room.levelId || (!room.wallIds.some((id) => structural.has(id)) && !(room.slabId && structural.has(room.slabId)))) continue;
    const boundary = roomBoundary(next, room.levelId, room.outline);
    if (!boundary || boundary.slabId !== room.slabId || room.wallIds.some((id) => !boundary.wallIds.includes(id))) {
      return refuse(`The coupled edit would change the room boundary or host of ${room.label}.`);
    }
  }
  // Retain any independently modelled slabs outside the compiler's source graph.
  const sourceSlabs = new Set(after.slabs?.filter(({ role }) => role !== "site").map(({ id }) => id));
  for (const slab of (next.slabs ?? []).filter(({ id, role }) => !role && structural.has(id))) {
    if (next.slabs?.some((other) => other.id !== slab.id && other.role !== "roof" && !sourceSlabs.has(other.id) && !handled.has(other.id) &&
        Math.abs(other.base - slab.base) < 0.05 && roomOverlap(other.outline, slab.outline, slab.holes) > 0.01)) {
      return refuse("The coupled edit would overlap a saved site area or independently edited slab.");
    }
  }
  const parsed = Geometry.safeParse(next);
  if (!parsed.success || !validateGeometry(parsed.data).ok) return refuse("The merged coupled edit did not pass canonical geometry validation.");
  return { ok: true as const, model: parsed.data, source: revised.data, targets: [...delta], summary: `Recompiled ${candidate.label} and its verified shared boundaries.` };
}
