import { completeness, requiredSides, sideEstablished, type Completeness, type Side, type Stage, type WorkflowInput } from "./workflow";
import type { ClarifyQuestion } from "./schemas";

// Builds the questions a request actually needs. Every question comes from the requested scope and the
// evidence that is missing, never from a fixed questionnaire. Pure code.

export type Question = ClarifyQuestion;

export type ClarificationInput = WorkflowInput & {
  /** Text describing what the references show: element labels and types from the analysis. */
  evidenceText?: string;
  /** Answers given so far, keyed by question id. A dependent question is asked once its parent answer matches. */
  answers?: Record<string, string>;
};

export type Clarification = {
  completeness: Completeness;
  /** At most three questions, asked first. Questions that depend on another answer are never in this list. */
  initial: Question[];
  /** Asked only when the answer they depend on requires them. */
  later: Question[];
};

const FEATURES: { id: string; label: string; pattern: RegExp }[] = [
  { id: "balcony", label: "balconies", pattern: /balcon/i },
  { id: "stair", label: "external stairs", pattern: /\bexternal stair|\boutdoor stair|\bstair(?:case)?s?\b/i },
  { id: "canopy", label: "canopies or porches", pattern: /canop|porch|awning/i },
  { id: "skylight", label: "skylights or rooflights", pattern: /skylight|rooflight/i },
  { id: "parapet", label: "parapets", pattern: /parapet/i },
  { id: "shading", label: "shading devices", pattern: /\bshading\b|louvre|brise/i },
];

const FACADE_CHOICES: Question["choices"] = ["provide", "upload", "suggest", "skip"];

function listSides(sides: Side[]) {
  return sides.length <= 1 ? sides.join("") : `${sides.slice(0, -1).join(", ")} and ${sides[sides.length - 1]}`;
}

function featureQuestions(evidence: string, confirmed: ReadonlySet<string>): Question[] {
  return FEATURES.filter((feature) => feature.pattern.test(evidence) && !confirmed.has(`feature_${feature.id}`)).map((feature) => ({
    id: `feature.${feature.id}`,
    stage: "openings" as const,
    text: `The drawing or request shows ${feature.label}. Which façade do they belong to, and how many are there?`,
    reason: `${feature.label[0].toUpperCase()}${feature.label.slice(1)} appear in the references or request, so their position matters.`,
    control: "text" as const,
    choices: ["provide", "skip"] as Question["choices"],
  }));
}

export function clarify(input: ClarificationInput): Clarification {
  const state = completeness(input);
  const { scope, blocking } = state;
  const evidence = `${input.instruction}\n${input.evidenceText ?? ""}`;
  const ordered: Question[] = [];
  const missing = (stage: Stage) => blocking.includes(stage);

  if (scope === "element_edit") return { completeness: state, initial: [], later: [] };

  if (scope === "concept_text") {
    // No references: ask only what the design needs, and say that the result is conceptual.
    ordered.push(
      { id: "concept.type", stage: "footprint", text: "What kind of building is it?", reason: "The building type sets the room arrangement and the form.",
        control: "choice", options: ["residential", "educational", "commercial", "institutional", "healthcare", "hospitality", "industrial", "mixed-use", "other"],
        choices: ["provide", "suggest", "skip"] },
      { id: "concept.floors", stage: "verticalGeometry", text: "How many floors should it have?", reason: "The number of floors defines the massing.",
        control: "number", choices: ["provide", "suggest", "skip"] },
      { id: "concept.size", stage: "footprint", text: "What overall footprint should it have, in metres?", reason: "A size is needed for a conceptual model to read at true proportion.",
        control: "measurement", choices: ["provide", "suggest", "skip"] },
      { id: "concept.roof", stage: "roof", text: "Which roof form do you want?", reason: "The roof form shapes the silhouette.",
        control: "choice", options: ["flat", "pitched", "hipped", "mono-pitch", "curved", "suggest one"], choices: ["provide", "suggest", "skip"] },
    );
  }

  if (scope === "complete_building" || scope === "section") {
    // Each vertical question is asked only while its own fact is missing, so a value held from an earlier session is not asked again.
    if (missing("verticalGeometry") && !input.confirmed.has("building_floor_count")) {
      ordered.push({ id: "vertical.floors", stage: "verticalGeometry", text: "How many floors does the building have?", reason: "Levels are needed to stack the model.",
        control: "number", choices: ["provide", "upload", "suggest", "skip"], upload: { view: "section", side: null } });
    }
    if (missing("verticalGeometry") && !input.confirmed.has("floor_floor_to_ceiling_height")) {
      ordered.push({ id: "vertical.height", stage: "verticalGeometry", text: "What is the floor-to-floor height?", reason: "Storey height sets every vertical dimension.",
        control: "measurement", choices: ["provide", "suggest", "skip"] });
    }
  }

  if (scope === "complete_building" || scope === "elevation") {
    const needed = requiredSides(scope, input.deliverables);
    const missingSides = needed.filter((side) => !sideEstablished(side, { references: input.references, confirmed: input.confirmed }));
    if (missingSides.length >= 2) {
      // One question for the whole group, then a shared description or one per side. Never one per side up front.
      ordered.push({
        id: "facade.group", stage: "facades",
        text: `Do the ${listSides(missingSides)} façades share the same openings and wall treatment?`,
        reason: "Several façades are not shown. Asking once avoids repeating the same question for each side.",
        control: "yes_no", sides: missingSides, choices: FACADE_CHOICES, upload: { view: "elevation", side: null },
      });
      ordered.push({
        id: "facade.shared.openings", stage: "facades",
        text: `Describe the openings and entrances that the ${listSides(missingSides)} façades share.`,
        reason: "You said the façades are alike, so one description covers them.",
        control: "text", sides: missingSides, dependsOn: { questionId: "facade.group", equals: "yes" }, choices: FACADE_CHOICES,
      });
      for (const side of missingSides) {
        ordered.push({
          id: `facade.${side}.openings`, stage: "facades",
          text: `Describe the openings and entrances on the ${side} façade.`,
          reason: `The ${side} façade is not shown in any reference.`,
          control: "text", sides: [side], dependsOn: { questionId: "facade.group", equals: "no" },
          choices: FACADE_CHOICES, upload: { view: "elevation", side },
        });
      }
    } else if (missingSides.length === 1) {
      const side = missingSides[0];
      ordered.push({
        id: `facade.${side}.openings`, stage: "facades",
        text: `Describe the openings and entrances on the ${side} façade.`,
        reason: `The ${side} façade is not shown in any reference.`,
        control: "text", sides: [side], choices: FACADE_CHOICES, upload: { view: "elevation", side },
      });
    }
  }

  if (scope === "complete_building" && missing("roof")) {
    ordered.push({
      id: "roof.form", stage: "roof", text: "What is the roof form?", reason: "No reference shows the roof.",
      control: "choice", options: ["flat", "pitched", "hipped", "mono-pitch", "curved", "mixed", "not sure"],
      choices: ["provide", "upload", "suggest", "skip"], upload: { view: "section", side: null },
    });
  }

  if ((scope === "complete_building" || scope === "interior") && missing("materials")) {
    ordered.push({
      id: "materials.palette", stage: "materials", text: "Which materials should the building use?",
      reason: "The requested visualisation needs materials, and none are confirmed.",
      control: "text", choices: ["provide", "suggest", "skip"],
    });
  }

  if (scope === "complete_building" || scope === "elevation" || scope === "interior") {
    ordered.push(...featureQuestions(evidence, input.confirmed));
  }

  // Zero to three questions first. A dependent question is active only once the answer it depends on matches.
  // Unresolved questions take the three places before answered ones, so a skipped answer never hides the next question.
  const answered = input.answers ?? {};
  const active = ordered.filter((question) => !question.dependsOn || answered[question.dependsOn.questionId] === question.dependsOn.equals);
  const unresolved = active.filter((question) => answered[question.id] === undefined);
  const resolved = active.filter((question) => answered[question.id] !== undefined);
  const initial = [...unresolved, ...resolved].slice(0, 3);
  const later = ordered.filter((question) => !initial.includes(question));
  return { completeness: state, initial, later };
}

/**
 * Turns the user's answers into confirmed facts. A value is only confirmed when it was given (not skipped)
 * and when the question it answers is part of this plan.
 */
export function confirmedFromAnswers(answers: Record<string, string>, questions: Question[]): Set<string> {
  const given = (id: string) => {
    const value = answers[id]?.trim();
    return value && value !== "skip" && value !== "decide" ? value : undefined;
  };
  const confirmed = new Set<string>();
  if (given("vertical.floors") && Number.isFinite(Number(given("vertical.floors")))) confirmed.add("building_floor_count");
  if (given("vertical.height")) confirmed.add("floor_floor_to_ceiling_height");
  if (given("roof.form") && given("roof.form") !== "not sure") confirmed.add("roof_form");
  if (given("materials.palette")) confirmed.add("materials_palette");
  for (const question of questions) {
    const side = question.sides?.length === 1 ? question.sides[0] : undefined;
    if (side && /^facade\.[a-z]+\.openings$/.test(question.id) && given(question.id)) confirmed.add(`facade_${side}_confirmed`);
  }
  if (answers["facade.group"] === "yes" && given("facade.shared.openings")) {
    const group = questions.find((question) => question.id === "facade.group");
    for (const side of group?.sides ?? []) confirmed.add(`facade_${side}_confirmed`);
  }
  return confirmed;
}
