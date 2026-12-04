import { intendedDeliverables, type Deliverable } from "./deliverables";
import { clarify, confirmedFromAnswers, type Question } from "./clarify";
import { findContradictions } from "./contradictions";
import { planRendering } from "./render-method";
import { resolveScopeDetail, type Reference, type Scope, type ViewKind } from "./workflow";
import type { Analysis, SpecFact, VisionPlan } from "./schemas";

// The one place that decides what a request needs. Precedence, highest first:
//   1. Explicit wording in the user's instruction (for example "only the base model").
//   2. Deliverables the instruction names explicitly.
//   3. Gemini's reading of the instruction (analysis.intent).
//   4. The default: a base model from whatever plan there is.
// Confirmed facts and answers never get overwritten by an inferred value; they only add to what is known.

const IMAGE_VIEW: Record<string, ViewKind> = {
  floor_plan: "plan", site_plan: "plan", landscape_layout: "plan", elevation: "elevation", section: "section",
  interior_photo: "photo", exterior_photo: "photo", model_screenshot: "photo", render: "photo",
};

const FACT_ALIASES: Record<string, string[]> = {
  building_floor_count: ["number_of_floors", "floor_count", "floors"],
  floor_floor_to_ceiling_height: ["floor_to_ceiling_height", "ceiling_height", "storey_height"],
  roof_form: ["roof", "roof_type"],
  materials_palette: ["material_palette", "materials"],
};

export type PlanInput = {
  instruction: string;
  analysis: Analysis;
  /** Number of references the request sent. Used when the analysis has no per-source detail. */
  imageCount: number;
  facts: SpecFact[];
  /** Answers to earlier clarification questions, keyed by question id. */
  answers?: Record<string, string>;
  /** A confirmed canonical model already exists for the project. */
  hasModel?: boolean;
};

const normalise = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

/** Canonical confirmed keys that the project's own confirmed facts already establish. */
export function confirmedFromFacts(facts: SpecFact[]): Set<string> {
  const confirmed = new Set<string>();
  for (const fact of facts) {
    if (fact.provenance !== "confirmed") continue;
    const key = normalise(fact.key);
    for (const [canonical, aliases] of Object.entries(FACT_ALIASES)) {
      if (key === canonical || aliases.includes(key)) confirmed.add(canonical);
    }
    if (key === "building_dimensions" || key === "building_dimension") confirmed.add("building_dimensions");
  }
  return confirmed;
}

/**
 * The key the project already uses for a canonical fact, so an answer is compared with that value and not
 * stored beside it under a second name.
 */
export function projectKeyFor(canonical: string, facts: SpecFact[]): string {
  const aliases = [canonical, ...(FACT_ALIASES[canonical] ?? [])];
  const match = facts.find((fact) => fact.provenance === "confirmed" && aliases.includes(normalise(fact.key)));
  return match?.key ?? canonical;
}

export function referencesFrom(analysis: Analysis, imageCount: number): Reference[] {
  if (analysis.sources?.length) {
    return analysis.sources.map((source) => ({ view: source.view as ViewKind, side: source.side ?? null }));
  }
  const view = IMAGE_VIEW[analysis.imageKind] ?? "unknown";
  return Array.from({ length: Math.max(0, imageCount) }, () => ({ view, side: null }));
}

function decide(input: PlanInput, confirmed: Set<string>) {
  const { instruction, analysis } = input;
  const references = referencesFrom(analysis, input.imageCount);
  const deliverables = intendedDeliverables(instruction, analysis.deliverables) as Deliverable[];
  const explicitDeliverables = intendedDeliverables(instruction, []).length > 0;
  const hasModel = Boolean(input.hasModel);
  const detail = resolveScopeDetail({ instruction, deliverables, references, confirmed, hasModel });

  let scope: Scope = detail.scope;
  let scopeSource: VisionPlan["scopeSource"] = detail.source === "explicit" ? "explicit"
    : detail.source === "deliverable" ? (explicitDeliverables ? "deliverable" : "model") : "default";

  // Gemini's reading applies only when the wording and the explicit deliverables do not decide the scope.
  const requested = analysis.intent?.requestedScope;
  if (references.length && (scopeSource === "default" || scopeSource === "model") && requested && requested !== "unclear"
    && !(requested === "concept_text") && !(requested === "element_edit" && !hasModel)) {
    scope = requested;
    scopeSource = "model";
  }
  return { references, deliverables, scope, scopeSource, hasModel, confirmed };
}

function planContext(input: PlanInput) {
  const first = decide(input, confirmedFromFacts(input.facts));
  const common = {
    instruction: input.instruction, deliverables: first.deliverables, references: first.references,
    hasModel: first.hasModel, scopeOverride: first.scope,
    evidenceText: input.analysis.elements.map((element) => `${element.type} ${element.label}`).join("\n"),
  };
  return { first, common };
}

/**
 * Every question this request asks, answered or not, before those answers confirm anything. A question that
 * an answer has confirmed drops out of the plan, but its answer still maps to a fact, so mapping reads this list.
 */
export function askedQuestions(input: PlanInput): Question[] {
  const { first, common } = planContext(input);
  const pass1 = clarify({ ...common, confirmed: first.confirmed, answers: input.answers });
  return [...pass1.initial, ...pass1.later];
}

export function buildVisionPlan(input: PlanInput): VisionPlan {
  const { first, common } = planContext(input);
  // Pass one finds the questions; the answers then confirm what they establish; pass two plans with that.
  const pass1 = clarify({ ...common, confirmed: first.confirmed, answers: input.answers });
  const asked: Question[] = [...pass1.initial, ...pass1.later];
  const fromAnswers = confirmedFromAnswers(input.answers ?? {}, asked);
  const confirmed = new Set([...first.confirmed, ...fromAnswers]);
  const second = clarify({ ...common, confirmed, answers: input.answers });
  const { completeness: state } = second;
  const modelling = state.scope === "concept_text" ? "conceptual"
    : state.scope === "complete_building" ? "complete_geometry"
    : state.scope === "elevation" ? "elevation_reference"
    : state.scope === "element_edit" ? "element_edit" : "base_geometry";
  const rendering = planRendering({
    deliverables: first.deliverables, imageKind: input.analysis.imageKind,
    geometryReady: state.ready && modelling !== "conceptual", planStyleAvailable: false,
  }).primary;
  const contradictions = findContradictions(input.analysis.sources ?? []);
  const note = state.ready
    ? `Ready: ${first.scope.replace(/_/g, " ")} (${first.scopeSource}).`
    : `Needs ${state.blocking.join(", ")} before this scope is complete (${first.scopeSource}).`;
  return {
    scope: state.scope,
    scopeSource: first.scopeSource,
    ready: state.ready,
    proportional: state.proportional,
    modelling,
    rendering,
    blocking: state.blocking,
    contradictions,
    questions: second.initial,
    later: second.later,
    note,
  };
}
