import { exteriorSide } from "../geometry/exterior-side";
import { sideOf } from "./develop";
import { formTop } from "../geometry/form-stack";
import { isRoofCover } from "../geometry/form-schema";
import type { ConstructionPlan } from "./construction-schema";
import type { Geometry } from "./schemas";

/** Check the compiled document against the authored observations after compilation or targeted edits. */
export function inspectReferenceCoverage(plan: ConstructionPlan | undefined, model: Geometry) {
  if (plan?.referenceIntent !== "reconstruction") return undefined;
  if (!plan.referenceFeatures?.length) {
    return { recorded: false, missing: [], unlinked: [], checked: 0 };
  }

  const candidates = new Map<string, { id: string; level: string | undefined; label?: string; count: number }[]>();
  const add = (kind: string, id: string, level?: string, label?: string, count = 1) => {
    const group = candidates.get(kind) ?? [];
    group.push({ id, level, label, count });
    candidates.set(kind, group);
  };
  const elevations = new Map<string,string>();
  if (plan.referenceFeatures.some((item) => item.elevation)) {
    for (const wall of model.walls) {
      const out = exteriorSide(wall, model);
      if (out) elevations.set(wall.id, sideOf(wall.a, wall.b, out > 0));
    }
    for (const opening of model.openings) {
      const side = elevations.get(opening.wallId);
      if (side) elevations.set(opening.id, side);
    }
  }
  const levelByWall = new Map(model.walls.map((wall) => [wall.id, wall.levelId]));
  for (const wall of model.walls) {
    add("wall", wall.id, wall.levelId);
    if (wall.curveOffset) add("curved-wall", wall.id, wall.levelId);
  }
  for (const opening of model.openings) add(opening.kind, opening.id, opening.levelId ?? levelByWall.get(opening.wallId));
  for (const slab of model.slabs ?? []) {
    add(slab.role === "roof" ? "roof" : "slab", slab.id, slab.levelId, slab.label);
    if (slab.holes?.length) add("void", slab.id, slab.levelId, slab.label, slab.holes.length);
  }
  if (model.roof.kind !== "none") {
    const level = model.levels?.at(-1)?.id;
    add("roof", "roof", level);
    if (model.roof.holes?.length) add("void", "roof", level, undefined, model.roof.holes.length);
  }
  for (const stair of model.stairs ?? []) add("stair", stair.id, stair.fromLevelId, stair.label);
  for (const column of model.columns ?? []) add("column", column.id, column.levelId);
  for (const form of model.forms ?? []) {
    const count = (form.kind !== "component" || form.component.type === "landscape" ? form.instances?.length : undefined) || 1;
    const deckLevel = form.role === "balcony" || form.role === "bridge"
      ? model.levels?.find((level) => Math.abs(level.base - formTop(form)) < 1e-6)?.id : undefined;
    add(isRoofCover(form) ? "roof" : form.role, form.id, form.levelId ?? deckLevel, form.label, count);
    if (form.kind === "extrude" && form.holes?.length) {
      add("void", form.id, form.levelId, form.label, form.holes.length * count);
    }
  }

  const origins = new Set(model.sourceLinks?.map(({ source, elementId }) => `${source}:${elementId}`));
  const references = new Set(plan.references.filter(({ role }) => role !== "appearance").map(({ source }) => source));
  const missing: { label: string; source: number; required: number; present: number }[] = [];
  const unlinked: { label: string; source: number }[] = [];
  for (const feature of plan.referenceFeatures) {
    const minimum = feature.minimum ?? 1;
    const level = feature.level === undefined ? undefined : model.levels?.[feature.level]?.id;
    const matching = (candidates.get(feature.kind) ?? []).filter((element) =>
      (!feature.elevation || elevations.get(element.id) === feature.elevation) &&
      (feature.level === undefined || (level !== undefined && element.level === level)) &&
      (!feature.elementLabel || element.label?.toLowerCase() === feature.elementLabel.toLowerCase()));
    const present = matching.reduce((sum, element) => sum + element.count, 0);
    const linked = matching.reduce((sum, element) => sum + (origins.has(`${feature.source}:${element.id}`) ? element.count : 0), 0);
    if (present < minimum) missing.push({ label: feature.label, source: feature.source, required: minimum, present });
    else if (!references.has(feature.source) || linked < minimum) unlinked.push({ label: feature.label, source: feature.source });
  }
  return { recorded: true, missing, unlinked, checked: plan.referenceFeatures.length };
}
