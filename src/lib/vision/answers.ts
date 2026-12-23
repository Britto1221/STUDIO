import { askedQuestions, projectKeyFor } from "./plan";
import { SpecFact, type Analysis, type AnswerValue, type Answers, type ClarifyQuestion, type SketchModel } from "./schemas";

// The one question system. Questions come from the planner (plan.ts). Their answers are stored once,
// as AnswerValue in the session state, and mapped here to canonical architectural facts. The resolve step,
// the prompt compiler and the geometry pipeline all read those facts; nothing reads a second question set.

/** What the user said, as the planner reads it. "skip" and "decide" are not values. */
export function answerText(answer: AnswerValue): string | undefined {
  switch (answer.kind) {
    case "measurement": return `${answer.value} ${answer.unit}`;
    case "value": {
      const value = answer.value;
      if (typeof value === "boolean") return value ? "yes" : "no";
      if (typeof value === "number") return String(value);
      if (Array.isArray(value)) return value.join(", ") || undefined;
      return value.trim() || undefined;
    }
    case "unknown": return "skip";
    case "decide": return "decide";
    case "region": return undefined;
  }
}

/** Answers as the planner reads them, keyed by question id. */
export function answerTexts(answers: Answers): Record<string, string> {
  return Object.fromEntries(Object.entries(answers).flatMap(([id, answer]) => {
    const text = answerText(answer);
    return text === undefined ? [] : [[id, text]];
  }));
}

// Planner questions whose answer is one canonical architectural fact, shared with the project specification.
const CANONICAL: Record<string, string> = {
  "concept.type": "building_type",
  "concept.floors": "building_floor_count",
  "concept.size": "building_footprint",
  "concept.roof": "roof_form",
  "vertical.floors": "building_floor_count",
  "vertical.height": "floor_floor_to_ceiling_height",
  "roof.form": "roof_form",
  "materials.palette": "materials_palette",
};

/** Every question asked for this analysis, as the resolve step and the sheet need them to map answers. */
export function askedQuestionsFor(analysis: Analysis, facts: SpecFact[], answers: Answers, instruction: string): ClarifyQuestion[] {
  return askedQuestions({
    instruction, analysis, imageCount: analysis.sources?.length ?? 1, facts, answers: answerTexts(answers),
  });
}

/** A project specification as the answers need it: what it is called and whether it is confirmed. */
export type HeldSpec = { key: string; value: unknown; unit: string | null; provenance: string; source: string | null };

/**
 * Rows to add to the project's specifications for answers the project does not hold yet. A key the project
 * already has is never returned, so an existing confirmed value is not overwritten by a later answer.
 */
export function projectSpecRows(analysis: Analysis, answers: Answers, instruction: string, held: HeldSpec[]) {
  const known = new Set(held.map((row) => row.key));
  const projectFacts: SpecFact[] = held.flatMap((row): SpecFact[] => {
    const parsed = SpecFact.safeParse({
      key: row.key, label: row.key, category: "project",
      value: typeof row.value === "string" ? row.value : JSON.stringify(row.value), unit: row.unit ?? null,
      provenance: row.provenance, source: row.source ?? "Project",
    });
    return parsed.success ? [parsed.data] : [];
  });
  const facts = factsFromPlanAnswers(askedQuestionsFor(analysis, projectFacts, answers, instruction), answers, projectFacts);
  const rows = new Map(facts.filter((fact) => !known.has(fact.key)).map((fact) => [fact.key, {
    key: fact.key, label: (fact.label || fact.key).slice(0, 120), category: fact.category.slice(0, 40),
    value: fact.value, unit: fact.unit, provenance: "confirmed" as const, source: fact.source.slice(0, 300),
  }]));
  return [...rows.values()];
}

const TO_METRES: Record<string, number> = { m: 1, cm: 0.01, mm: 0.001, ft: 0.3048, in: 0.0254 };

/** Read an explicitly stated external-wall thickness without assigning it to interior partitions. */
export function externalWallThicknessFact(message: string): SpecFact | undefined {
  const matches = [...message.matchAll(/\b(?:external|exterior)\s+walls?\s+(?:thickness\s*(?:is|=|:)?\s*|(?:are|is)\s+)?(\d+(?:\.\d+)?)\s*(mm|cm|m|ft|in)\b/gi)];
  if (matches.length !== 1) return undefined;
  const [, amount, unit] = matches[0];
  const metres = Number(amount) * TO_METRES[unit.toLowerCase()];
  if (!Number.isFinite(metres) || metres < 0.05 || metres > 2) return undefined;
  return { key: "walls.external_thickness", label: "External wall thickness", category: "walls",
    value: String(metres), unit: "m", provenance: "confirmed", source: "User brief" };
}

export function uniformStoreyHeightFact(message: string): SpecFact | undefined {
  const stated = [...message.matchAll(/\b(?:each|every)\s+(?:floor|storey|story)\s+(?:is|must be|should be|at)\s+(\d+(?:\.\d+)?)\s*(feet|foot|ft|metres?|meters?|m)\s+(?:high\b|tall\b|floor[- ]to[- ]floor\b)/gi)];
  if (stated.length !== 1) return undefined;
  const [, amount, unit] = stated[0];
  const metres = Number(amount) * (/^f/i.test(unit) ? TO_METRES.ft : 1);
  if (metres < 1.8 || metres > 30) return undefined;
  return { key: "building.uniform_storey_height", label: "Floor-to-floor height of every storey", category: "building",
    value: String(metres), unit: "m", provenance: "confirmed", source: "User brief" };
}

/**
 * The sketch model with the storey height the user confirmed (an answer, or a project fact), in metres. The
 * reconstruction then uses that height instead of assuming one. A value outside a plausible storey is ignored.
 */
export function confirmedStoreyHeight(facts: SpecFact[]): number | undefined {
  const height = facts.find((fact) => fact.provenance === "confirmed"
    && /(?:^|[._])floor_to_ceiling_height$|^floor_floor_to_ceiling_height$|^building\.uniform_storey_height$/.test(fact.key));
  const factor = height?.unit ? TO_METRES[height.unit] : undefined;
  const metres = height && factor !== undefined ? Number(height.value) * factor : NaN;
  if (!Number.isFinite(metres) || metres < 1.8 || metres > 8) return undefined;
  return metres;
}

export function sketchWithAnswers(model: SketchModel, facts: SpecFact[]): SketchModel {
  const height = confirmedStoreyHeight(facts);
  const wall = facts.find((fact) => fact.provenance === "confirmed" && /(?:^|[._])external_(?:wall_)?thickness$/.test(fact.key));
  const factor = wall?.unit ? TO_METRES[wall.unit.toLowerCase()] : undefined;
  const thickness = wall && factor !== undefined ? Number(wall.value) * factor : NaN;
  return { ...model, ...(height === undefined ? {} : { storeyHeight: height }),
    ...(thickness >= 0.05 && thickness <= 2 ? { externalWallThickness: thickness } : {}) };
}

/**
 * Canonical facts from the answers. A skipped or delegated answer is not a fact, and neither is a routing
 * answer (facade.group). Facade answers become one fact per side they cover.
 */
export function factsFromPlanAnswers(questions: ClarifyQuestion[], answers: Answers, projectFacts: SpecFact[] = []): SpecFact[] {
  const byId = new Map(questions.map((question) => [question.id, question]));
  return Object.entries(answers).flatMap(([id, answer]): SpecFact[] => {
    if (id === "facade.group") return [];
    const text = answerText(answer);
    if (!text || text === "skip" || text === "decide") return [];
    const question = byId.get(id);
    const label = (question?.text ?? id).slice(0, 120);
    const unit = answer.kind === "measurement" ? answer.unit : null;
    const value = answer.kind === "measurement" ? String(answer.value) : text;
    const base = { label, category: "clarification", value: value.slice(0, 2000), unit, provenance: "confirmed" as const, source: "Clarification answer" };
    if (id.startsWith("facade.")) {
      return (question?.sides ?? []).map((side) => ({ ...base, key: `facade_${side}_openings` }));
    }
    if (id.startsWith("feature.")) {
      return [{ ...base, key: `feature_${id.slice("feature.".length).replace(/[^a-z0-9_]/g, "_")}` }];
    }
    const canonical = CANONICAL[id];
    const key = canonical ? projectKeyFor(canonical, projectFacts) : `answer_${id.replace(/[^a-z0-9]+/g, "_")}`;
    return [{ ...base, key }];
  });
}
