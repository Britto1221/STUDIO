import { LengthUnit, type Analysis, type Answers, type AnswerValue, type Depth, type Question, type SpecFact } from "./schemas";

const aesthetics = new Set(["materials", "colours", "lighting", "style"]);
const delegated = /\b(?:decide for me|surprise me|up to you|you (?:can )?(?:choose|decide)|(?:choose|decide) (?:the )?(?:aesthetics|style|materials|colours|colors|lighting) (?:for me|yourself))\b/i;

const specAliases: Record<string, string[]> = {
  building_floor_count: ["number_of_floors", "floor_count"],
  floor_floor_to_ceiling_height: ["floor_to_ceiling_height", "ceiling_height"],
  materials_palette: ["material_palette"],
  colours_palette: ["colour_palette", "color_palette", "colors_palette"],
  style_architectural: ["architectural_style"],
  walls_thickness: ["wall_thickness"],
};
const specKey = (key: string) => key.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

export function projectAnswerFact(question: Pick<Question, "specKey">, facts: SpecFact[]) {
  if (!question.specKey) return;
  const key = specKey(question.specKey);
  const confirmed = facts.filter((fact) => fact.provenance === "confirmed");
  return confirmed.find((fact) => fact.key === question.specKey) ?? confirmed.find((fact) => {
    const aliases = [key, ...(specAliases[key] ?? [])];
    return aliases.includes(specKey(fact.key)) || aliases.includes(specKey(fact.label));
  });
}

export function selectQuestions(
  analysis: Analysis,
  depth: Depth,
  facts: SpecFact[] = [],
  answers: Answers = {},
  instruction = "",
): Question[] {
  const delegateStyle = delegated.test(instruction);
  const ids = new Set<string>();
  const keys = new Set<string>();
  const eligible = [...analysis.questions]
    .sort((a, b) => a.priority - b.priority || Number(b.required) - Number(a.required))
    .filter((question) => {
      if (ids.has(question.id) || projectAnswerFact(question, facts) || (question.specKey && keys.has(question.specKey))) return false;
      if (!question.depths.includes(depth) || (delegateStyle && aesthetics.has(question.category))) return false;
      if (depth === "quick" && question.priority > 2) return false;
      if (depth === "guided" && question.priority > 3) return false;
      if (question.dependsOn) {
        const answer = answers[question.dependsOn.questionId];
        if (answer?.kind !== "value") return false;
        const values = Array.isArray(answer.value) ? answer.value : [String(answer.value)];
        if (!question.dependsOn.equals.some((value) => values.includes(value))) return false;
      }
      ids.add(question.id);
      if (question.specKey) keys.add(question.specKey);
      return true;
    });
  const limit = depth === "precision" ? 30 : 3;
  const answered = eligible.filter(({ id }) => Object.hasOwn(answers, id)).slice(0, limit);
  const idsToShow = new Set([
    ...answered,
    ...eligible.filter(({ id }) => !Object.hasOwn(answers, id)).slice(0, limit - answered.length),
  ].map(({ id }) => id));
  return eligible.filter(({ id }) => idsToShow.has(id))
    .map((question) => question.category === "dimensions" || question.control === "measurement"
      ? { ...question, defaultValue: null }
      : question);
}

export function currentAnswers(analysis: Analysis, depth: Depth, facts: SpecFact[], answers: Answers, instruction: string): Answers {
  const prefilled = prefillAnswers(analysis, facts);
  const combined = { ...answers, ...prefilled };
  const visible = new Set(selectQuestions(analysis, depth, facts, combined, instruction).map(({ id }) => id));
  return Object.fromEntries(Object.entries(combined).filter(([id]) => visible.has(id) || Object.hasOwn(prefilled, id)));
}

export function prefillAnswers(analysis: Analysis, facts: SpecFact[]): Answers {
  return Object.fromEntries(analysis.questions.flatMap((question): [string, AnswerValue][] => {
    const fact = projectAnswerFact(question, facts);
    if (!fact) return [];
    const unit = LengthUnit.safeParse(fact.unit);
    const number = Number(fact.value);
    if (question.control === "measurement" && unit.success && Number.isFinite(number) && number > 0) {
      return [[question.id, { kind: "measurement", value: number, unit: unit.data }]];
    }
    return [[question.id, { kind: "value", value: fact.value }]];
  }));
}
