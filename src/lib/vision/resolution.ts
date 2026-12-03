import { validateGeometry } from "@/lib/geometry/validate";
import { METRES_PER } from "@/lib/geometry/units";
import { confirmedAnnotationFacts } from "./compiler";
import { intendedDeliverables, isSheetDeliverable, type Deliverable } from "./deliverables";
import { projectAnswerFact } from "./questions";
import { DesignSpec, LengthUnit, type Analysis, type Annotation, type Answers, type SheetContent, type SpecFact } from "./schemas";

const physical = /\b(?:dimension|dimensions|width|length|height|depth|area|distance|thickness|spacing|clearance)\b/i;
const isPhysical = (category: string, key: string, unit: string | null) =>
  physical.test(`${category} ${key.replaceAll("_", " ")}`) || /^(?:mm|cm|m|in|ft|m²|m2|sq ft)$/i.test(unit ?? "");

function factsFromAnswers(analysis: Analysis, answers: Answers, projectFacts: SpecFact[]): SpecFact[] {
  return analysis.questions.flatMap((question): SpecFact[] => {
    const answer = answers[question.id];
    if (!answer || answer.kind === "region" || answer.kind === "decide") return [];
    const project = projectAnswerFact(question, projectFacts);
    const key = project?.key ?? (question.specKey && /^[a-z0-9_.-]+$/.test(question.specKey)
      ? question.specKey
      : `answer.${question.id}`);
    const counts = /\bcount\b|number of/i.test(`${key.replaceAll("_", " ")} ${question.label}`);
    const numeric = question.control === "measurement" || (!counts && isPhysical(question.category, key, question.unit));
    const confirmed = answer.kind === "measurement" || (answer.kind === "value" && !numeric);
    const value = answer.kind === "measurement" ? String(answer.value) : answer.kind === "value" ? String(answer.value) : "";
    return [{
      key, label: question.label.slice(0, 120), category: question.category, value: confirmed ? value.trim().slice(0, 2000) : "",
      unit: answer.kind === "measurement" ? answer.unit : null,
      provenance: confirmed && value.trim() ? "confirmed" : "unknown", source: "Clarification answer",
    }];
  });
}

/** Reapply authoritative data after the model chooses language and visual direction. */
export function resolveDesignSpec(
  proposal: DesignSpec,
  analysis: Analysis,
  answers: Answers,
  annotations: Annotation[],
  projectFacts: SpecFact[],
  sourceInstruction?: string,
  deliverableOverride?: Deliverable,
): DesignSpec {
  const labelled = annotations.filter((annotation) => annotation.label.trim());
  const explicitlySet = new Map(labelled.flatMap((annotation) =>
    annotation.elementId ? [[annotation.elementId, annotation.intent] as const] : []));
  const known = new Map(projectFacts.map((fact) => [fact.key, fact]));
  const conflicts = [...proposal.conflicts];
  const choices = factsFromAnswers(analysis, answers, projectFacts);

  for (const fact of choices) {
    const saved = known.get(fact.key);
    const same = saved && ((saved.value === fact.value && saved.unit === fact.unit) ||
      (fact.unit === null && (saved.value === fact.value || [saved.value, saved.unit].filter(Boolean).join(" ") === fact.value)));
    if (saved && fact.provenance === "confirmed" && !same) {
      conflicts.unshift({
        description: `The answer for ${saved.label} differs from the confirmed project specification.`.slice(0, 300),
        resolution: `Keep the confirmed project value ${saved.value} ${saved.unit ?? ""}.`.slice(0, 300),
      });
    }
    if (!saved) known.set(fact.key, fact);
  }

  for (const fact of confirmedAnnotationFacts(labelled)) {
    if (!known.has(fact.key)) known.set(fact.key, fact);
  }

  for (const [index, dimension] of analysis.visibleDimensions.entries()) {
    if (!dimension.evidence.trim()) continue;
    if (projectAnswerFact({ specKey: dimension.label }, projectFacts)) continue;
    const key = `drawing.measurement-${index + 1}`;
    if (!known.has(key)) known.set(key, {
      key, label: dimension.label, category: "dimensions", value: String(dimension.value),
      unit: dimension.unit, provenance: "extracted", source: dimension.evidence,
    });
  }

  for (const fact of proposal.facts) {
    if (known.has(fact.key) || projectAnswerFact({ specKey: fact.key }, projectFacts)) continue;
    if (isPhysical(fact.category, fact.key, fact.unit)) {
      known.set(fact.key, { ...fact, value: "", unit: null, provenance: "unknown", source: "Unconfirmed dimension" });
    } else {
      known.set(fact.key, fact.provenance === "confirmed" ? { ...fact, provenance: "inferred", source: "AI interpretation" } : fact);
    }
  }

  const describe = (annotation: Annotation) => ({
    elementId: annotation.elementId ?? annotation.id,
    text: [annotation.label, annotation.note].filter(Boolean).join(" — ").slice(0, 300),
  });
  const preserve = labelled.filter((annotation) => annotation.intent === "preserve").map(describe);
  const modify = labelled.filter((annotation) => annotation.intent === "modify").map(describe);
  const protectedIds = new Set(preserve.flatMap((item) => item.elementId ? [item.elementId] : []));
  const requestedIds = new Set(analysis.requestedChanges.flatMap((item) => item.elementId ? [item.elementId] : []));
  const suggestedPreserve = analysis.elements.filter((element) =>
    element.suggestedIntent === "preserve" && !requestedIds.has(element.id) && !explicitlySet.has(element.id));
  const resolvedPreserve = dedupe([
    ...preserve,
    ...suggestedPreserve.map((element) => ({ elementId: element.id, text: element.label })),
    ...proposal.preserve.filter((item) => !item.elementId || (!requestedIds.has(item.elementId) && !explicitlySet.has(item.elementId))),
  ]);
  const lockedIds = new Set([...protectedIds, ...resolvedPreserve.flatMap((item) => item.elementId ? [item.elementId] : [])]);
  const resolvedModify = dedupe([
    ...modify,
    ...analysis.requestedChanges.map((item) => ({ elementId: item.elementId, text: item.description })),
    ...proposal.modify.filter((item) => !item.elementId || !explicitlySet.has(item.elementId)),
  ]).filter((item) => {
    if (!item.elementId || !lockedIds.has(item.elementId)) return true;
    conflicts.unshift({
      description: `A requested change overlaps the protected element ${item.elementId}.`,
      resolution: "Retain the protected element. Review its annotation before requesting a change.",
    });
    return false;
  });

  const facts = [...known.values()].slice(0, 80);
  const trustedMeasurements = facts.filter((fact) =>
    (fact.provenance === "confirmed" || fact.provenance === "extracted") &&
    fact.unit && Number.isFinite(Number(fact.value)) && Number(fact.value) > 0);
  const canProposeGeometry = analysis.imageKind === "floor_plan" && proposal.geometry &&
    matchesPlanMeasurements(proposal.geometry, trustedMeasurements);
  const observedRelationships = analysis.relationships.slice(0, 3).map((relation) => `The source suggests ${relation}`.slice(0, 200));
  const deliverables = intendedDeliverables(sourceInstruction ?? "", analysis.deliverables ?? proposal.deliverables, deliverableOverride);
  return DesignSpec.parse({
    ...proposal,
    sourceInstruction: sourceInstruction?.trim().slice(0, 4000) || undefined,
    deliverables,
    sheetContent: deliverables.some(isSheetDeliverable) ? groundedSheetContent(proposal.sheetContent, projectFacts) : undefined,
    objective: analysis.designIntent.trim().slice(0, 600) || proposal.objective,
    preserve: resolvedPreserve.slice(0, 40),
    modify: resolvedModify.slice(0, 40),
    facts,
    conflicts: conflicts.slice(0, 20),
    structuralReferences: [...new Set([...observedRelationships, ...proposal.structuralReferences ?? []])].slice(0, 4),
    geometry: canProposeGeometry ? proposal.geometry : null,
    geometryNote: canProposeGeometry
      ? "Approximate reference geometry. Review the footprint, walls and openings against the source before using it."
      : "Geometry needs a dimensioned plan and enough explicit measurements to model it. You can enter measurements manually.",
  });
}

function groundedSheetContent(suggested: SheetContent | undefined, confirmed: SpecFact[]): SheetContent | undefined {
  if (!suggested) return;
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return { sections: Object.fromEntries(Object.entries(suggested.sections).flatMap(([section, suggestion]) => {
    if (!suggestion) return [];
    const proposed = normalize(suggestion);
    const selected = confirmed.filter((fact) => {
      const keys = [fact.key, fact.label, fact.value].map(normalize).filter((value) => value.length >= 4);
      return fact.provenance === "confirmed" && fact.value.trim() && keys.some((value) => (" " + proposed + " ").includes(" " + value + " "));
    });
    // Keep the model's placement while taking every printed claim from a confirmed fact.
    const lines: string[] = [];
    for (const fact of selected) {
      const line = fact.label + " — " + [fact.value, fact.unit].filter(Boolean).join(" ");
      if (lines.join("\n").length + line.length + 1 <= 700) lines.push(line);
    }
    return lines.length ? [[section, lines.join("\n")]] : [];
  })) };
}

function matchesPlanMeasurements(geometry: NonNullable<DesignSpec["geometry"]>, facts: SpecFact[]) {
  const measure = (pattern: RegExp) => {
    const fact = facts.find((item) => pattern.test(item.label) || pattern.test(item.key.replace(/[._-]/g, " ")));
    const unit = LengthUnit.safeParse(fact?.unit?.toLowerCase());
    return fact && unit.success ? Number(fact.value) * METRES_PER[unit.data] : 0;
  };
  const width = measure(/\b(?:room|floor|building|space|overall|internal) width\b|^width$/i);
  const length = measure(/\b(?:room|floor|building|space|overall|internal) length\b|^length$/i);
  const height = measure(/\b(?:ceiling|wall|room) height\b/i);
  const thickness = measure(/\bwall(?:s)? thickness\b/i);
  if (!(width && length && height && thickness && geometry.walls.length && validateGeometry(geometry).ok)) return false;
  const scale = METRES_PER[geometry.units];
  const span = (axis: 0 | 1) => {
    const values = geometry.floor.map((point) => point[axis]);
    return (Math.max(...values) - Math.min(...values)) * scale;
  };
  const same = (a: number, b: number) => Math.abs(a - b) < 0.001;
  const matchingFootprint = (same(span(0), width) && same(span(1), length)) || (same(span(1), width) && same(span(0), length));
  return matchingFootprint && geometry.walls.every((wall) => same(wall.height * scale, height) && same(wall.thickness * scale, thickness));
}

function dedupe(items: DesignSpec["preserve"]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = item.text.trim().replace(/\s+/g, " ").toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
