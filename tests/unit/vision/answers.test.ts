import { describe, expect, it } from "vitest";
import { answerText, answerTexts, factsFromPlanAnswers, projectSpecRows, askedQuestionsFor, type HeldSpec } from "@/lib/vision/answers";
import { buildVisionPlan } from "@/lib/vision/plan";
import { Analysis, Answers, type AnswerValue, type SpecFact } from "@/lib/vision/schemas";

// One question system: the planner asks, the answers are stored once, and they become canonical facts that the
// resolve step, the prompt and the next session all read. The analyses here are constructed, not Gemini output.

function analysis(over: Partial<Analysis> = {}): Analysis {
  return Analysis.parse({
    imageKind: "elevation", drawingType: "front elevation", recommendedMode: "render_floor_plan", designIntent: "Model the building.",
    requestedChanges: [], elements: [], relationships: [], scale: { present: false, note: "" }, visibleDimensions: [],
    uncertainDimensions: [], missingInformation: [], conflicts: [], questions: [], preparation: [], visualisationRequirements: [],
    limitations: [], ignoredInstructions: [], sources: [
      { imageIndex: 0, view: "elevation", side: "front", level: "", sameDrawingAs: null, sameBuildingAs: null, evidence: "front" },
    ],
    ...over,
  });
}
const WHOLE = "Model the complete building from these references.";

describe("answer values", () => {
  it("reads every answer kind as the planner's text", () => {
    expect(answerText({ kind: "measurement", value: 3.2, unit: "m" })).toBe("3.2 m");
    expect(answerText({ kind: "value", value: true })).toBe("yes");
    expect(answerText({ kind: "value", value: false })).toBe("no");
    expect(answerText({ kind: "value", value: 4 })).toBe("4");
    expect(answerText({ kind: "value", value: "  " })).toBeUndefined();
    expect(answerText({ kind: "unknown" })).toBe("skip");
    expect(answerText({ kind: "decide" })).toBe("decide");
  });

  it("stores answers in the session's answer schema without loss", () => {
    const stored: Record<string, AnswerValue> = {
      "vertical.height": { kind: "measurement", value: 3.4, unit: "m" },
      "vertical.floors": { kind: "value", value: 3 },
      "facade.group": { kind: "value", value: false },
      "roof.form": { kind: "decide" },
    };
    const round = Answers.parse(JSON.parse(JSON.stringify(stored)));
    expect(round).toEqual(stored);
  });
});

describe("question consolidation", () => {
  it("asks each question once, with at most three first", () => {
    const plan = buildVisionPlan({ instruction: WHOLE, analysis: analysis(), imageCount: 1, facts: [] });
    const ids = plan.questions.map((question) => question.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeLessThanOrEqual(3);
  });

  it("shows the per-side questions once the group answer says the façades differ", () => {
    const before = buildVisionPlan({ instruction: WHOLE, analysis: analysis(), imageCount: 1, facts: [] });
    expect(before.questions.map((question) => question.id)).toContain("facade.group");
    expect(before.questions.some((question) => question.id === "facade.rear.openings")).toBe(false);

    const after = buildVisionPlan({
      instruction: WHOLE, analysis: analysis(), imageCount: 1, facts: [], answers: { "facade.group": "no" },
    });
    const asked = after.questions.map((question) => question.id);
    expect(asked.some((id) => /^facade\.(rear|left|right)\.openings$/.test(id))).toBe(true);
    expect(asked).not.toContain("facade.shared.openings");
  });
});

describe("answers become canonical facts", () => {
  const questions = askedQuestionsFor(analysis(), [], { "facade.group": { kind: "value", value: false } }, WHOLE);

  it("maps a measured storey height to the canonical height fact in metres", () => {
    const facts = factsFromPlanAnswers(questions, { "vertical.height": { kind: "measurement", value: 3.4, unit: "m" } });
    expect(facts).toMatchObject([{ key: "floor_floor_to_ceiling_height", value: "3.4", unit: "m", provenance: "confirmed" }]);
  });

  it("uses the project's own key when the project already holds that fact", () => {
    const held: SpecFact[] = [{ key: "floor.floor_to_ceiling_height", label: "Height", category: "dimensions", value: "3.2", unit: "m", provenance: "confirmed", source: "project" }];
    const facts = factsFromPlanAnswers(questions, { "vertical.height": { kind: "measurement", value: 3.4, unit: "m" } }, held);
    expect(facts[0].key).toBe("floor.floor_to_ceiling_height");
  });

  it("gives a shared façade description one fact per side it covers, and ignores routing and skipped answers", () => {
    const shared = askedQuestionsFor(analysis(), [], { "facade.group": { kind: "value", value: true } }, WHOLE);
    const facts = factsFromPlanAnswers(shared, {
      "facade.group": { kind: "value", value: true },
      "facade.shared.openings": { kind: "value", value: "Entrance centred, punched windows" },
      "vertical.floors": { kind: "unknown" },
      "roof.form": { kind: "decide" },
    });
    const keys = facts.map((fact) => fact.key).sort();
    expect(keys).toEqual(["facade_left_openings", "facade_rear_openings", "facade_right_openings"]);
    expect(new Set(facts.map((fact) => fact.value))).toEqual(new Set(["Entrance centred, punched windows"]));
  });
});

describe("persisted answers carry into the next session", () => {
  it("writes confirmed answers as project rows, once per key", () => {
    const answers: Answers = { "vertical.height": { kind: "measurement", value: 3.4, unit: "m" } };
    const rows = projectSpecRows(analysis(), answers, WHOLE, []);
    expect(rows).toEqual([expect.objectContaining({ key: "floor_floor_to_ceiling_height", value: "3.4", unit: "m", provenance: "confirmed" })]);
  });

  it("does not write a key the project already holds, so a confirmed value is never overwritten", () => {
    const answers: Answers = { "vertical.height": { kind: "measurement", value: 3.4, unit: "m" } };
    const held: HeldSpec[] = [{ key: "floor.floor_to_ceiling_height", value: "3.2", unit: "m", provenance: "confirmed", source: "project" }];
    expect(projectSpecRows(analysis(), answers, WHOLE, held)).toEqual([]);
  });

  it("does not ask a second session a question the first answered", () => {
    const answers: Answers = { "vertical.height": { kind: "measurement", value: 3.4, unit: "m" } };
    const rows = projectSpecRows(analysis(), answers, WHOLE, []);
    const held: HeldSpec[] = rows.map((row) => ({ key: row.key, value: row.value, unit: row.unit, provenance: row.provenance, source: row.source }));
    const next = buildVisionPlan({
      instruction: WHOLE, analysis: analysis(), imageCount: 1, facts: held.map((row) => ({
        key: row.key, label: row.key, category: "clarification", value: String(row.value), unit: row.unit,
        provenance: "confirmed" as const, source: row.source ?? "project",
      })),
    });
    expect(next.questions.map((question) => question.id)).not.toContain("vertical.height");
  });
});
