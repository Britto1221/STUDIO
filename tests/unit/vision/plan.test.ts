import { describe, expect, it } from "vitest";
import { buildVisionPlan, confirmedFromFacts, referencesFrom } from "@/lib/vision/plan";
import { findContradictions } from "@/lib/vision/contradictions";
import { Analysis, type SpecFact } from "@/lib/vision/schemas";

// Planner checks use constructed analyses. They test the precedence and rule logic, not Gemini's reading.

type Analysed = Analysis;
function analysis(over: Partial<Analysed> = {}): Analysed {
  return Analysis.parse({
    imageKind: "floor_plan", drawingType: "plan", recommendedMode: "render_floor_plan", designIntent: "Plan.",
    requestedChanges: [], elements: [{ id: "room-1", type: "classroom", label: "Classroom", region: null, attributes: [], dimension: null,
      evidence: "label", confidence: "high", suggestedIntent: "unspecified" }],
    relationships: [], scale: { present: false, note: "" }, visibleDimensions: [], uncertainDimensions: [], missingInformation: [],
    conflicts: [], questions: [], preparation: [], visualisationRequirements: [], limitations: [], ignoredInstructions: [],
    ...over,
  });
}
const fact = (over: Partial<SpecFact>): SpecFact => ({
  key: "number_of_floors", label: "Floors", category: "Building", value: "3", unit: null, provenance: "confirmed", source: "test", ...over,
});
const source = (over: Partial<NonNullable<Analysed["sources"]>[number]>) => ({
  imageIndex: 0, view: "plan" as const, level: "", sameDrawingAs: null, sameBuildingAs: null, evidence: "t", ...over,
});

describe("precedence: explicit wording, then deliverables, then Gemini, then default", () => {
  it("explicit wording beats Gemini's reading", () => {
    const plan = buildVisionPlan({
      instruction: "Only the base model for now", analysis: analysis({ intent: { requestedScope: "complete_building", wantsConceptual: false, summary: "" } }),
      imageCount: 1, facts: [],
    });
    expect(plan.scope).toBe("base_model");
    expect(plan.scopeSource).toBe("explicit");
  });
  it("an explicitly named deliverable beats Gemini's reading", () => {
    const plan = buildVisionPlan({
      instruction: "Render a floor plan of this", analysis: analysis({ intent: { requestedScope: "complete_building", wantsConceptual: false, summary: "" } }),
      imageCount: 1, facts: [],
    });
    expect(plan.scope).toBe("plan_drawing");
    expect(plan.scopeSource).toBe("deliverable");
  });
  it("Gemini's reading decides when the wording does not", () => {
    const plan = buildVisionPlan({
      instruction: "Make this into something I can show my tutor", analysis: analysis({ intent: { requestedScope: "complete_building", wantsConceptual: false, summary: "" } }),
      imageCount: 1, facts: [],
    });
    expect(plan.scope).toBe("complete_building");
    expect(plan.scopeSource).toBe("model");
  });
  it("defaults to a base model from the plan when nothing else applies", () => {
    const plan = buildVisionPlan({ instruction: "Understand this", analysis: analysis(), imageCount: 1, facts: [] });
    expect(plan.scope).toBe("base_model");
    expect(plan.scopeSource).toBe("default");
    expect(plan.ready).toBe(true);
    expect(plan.questions).toEqual([]);
  });
  it("Gemini cannot turn a text-only request into a reconstruction", () => {
    const plan = buildVisionPlan({
      instruction: "A clinic", analysis: analysis({ intent: { requestedScope: "complete_building", wantsConceptual: false, summary: "" } }),
      imageCount: 0, facts: [],
    });
    expect(plan.scope).toBe("concept_text");
    expect(plan.modelling).toBe("conceptual");
  });
});

describe("answers and confirmed facts", () => {
  it("answers confirm what they establish, and a complete plan then needs only review", () => {
    const base = { instruction: "Reconstruct the complete building", analysis: analysis(), imageCount: 1, facts: [] };
    const first = buildVisionPlan(base);
    expect(first.blocking).toEqual(expect.arrayContaining(["facades", "roof", "verticalGeometry", "reviewed"]));
    expect(first.questions.length).toBeLessThanOrEqual(3);
    const answered = buildVisionPlan({
      ...base,
      answers: {
        "vertical.floors": "3", "vertical.height": "3.3", "roof.form": "pitched",
        "facade.group": "yes", "facade.shared.openings": "Regular windows and one entrance.",
      },
    });
    expect(answered.blocking).toEqual(["reviewed"]);
    expect(answered.ready).toBe(false);
  });
  it("a skipped answer confirms nothing", () => {
    const plan = buildVisionPlan({
      instruction: "Reconstruct the complete building", analysis: analysis(), imageCount: 1, facts: [],
      answers: { "vertical.floors": "skip", "roof.form": "skip" },
    });
    expect(plan.blocking).toEqual(expect.arrayContaining(["verticalGeometry", "roof"]));
  });
  it("project facts that are confirmed establish stages; proposed ones do not", () => {
    expect(confirmedFromFacts([fact({ key: "number_of_floors" })]).has("building_floor_count")).toBe(true);
    expect(confirmedFromFacts([fact({ key: "number_of_floors", provenance: "suggested" })]).has("building_floor_count")).toBe(false);
  });
});

describe("references and contradictions", () => {
  it("uses per-source views when the analysis has them", () => {
    const refs = referencesFrom(analysis({ sources: [source({ view: "elevation", imageIndex: 0 })] }), 2);
    expect(refs).toEqual([{ view: "elevation", side: null }]);
  });
  it("two unlinked elevations of one façade conflict", () => {
    const found = findContradictions([
      source({ imageIndex: 0, view: "elevation", side: "front" }),
      source({ imageIndex: 1, view: "elevation", side: "front" }),
    ]);
    expect(found.map((c) => c.kind)).toEqual(["duplicate_side"]);
  });
  it("a drawing marked as the same reference but shown as another view conflicts", () => {
    const found = findContradictions([
      source({ imageIndex: 0, view: "plan", sameDrawingAs: 1 }),
      source({ imageIndex: 1, view: "elevation", sameDrawingAs: 0 }),
    ]);
    expect(found.map((c) => c.kind)).toEqual(["view_mismatch"]);
  });
  it("one drawing marked with two different levels conflicts", () => {
    const found = findContradictions([
      source({ imageIndex: 0, view: "plan", level: "ground floor", sameDrawingAs: 1 }),
      source({ imageIndex: 1, view: "plan", level: "first floor", sameDrawingAs: 0 }),
    ]);
    expect(found.map((c) => c.kind)).toEqual(["same_drawing_different_level"]);
  });
  it("a façade side on a non-elevation is a type conflict", () => {
    const found = findContradictions([source({ imageIndex: 0, view: "plan", side: "rear" })]);
    expect(found.map((c) => c.kind)).toEqual(["type_conflict"]);
  });
  it("a photo of a plan is not a conflict with the plan", () => {
    const found = findContradictions([
      source({ imageIndex: 0, view: "plan", sameDrawingAs: 1 }),
      source({ imageIndex: 1, view: "photo", sameDrawingAs: 0 }),
    ]);
    expect(found).toEqual([]);
  });
  it("a plan with two unrelated elevations is not a conflict", () => {
    const found = findContradictions([
      source({ imageIndex: 0, view: "elevation", side: "front" }),
      source({ imageIndex: 1, view: "elevation", side: "left" }),
    ]);
    expect(found).toEqual([]);
  });
  it("the plan reports contradictions it finds", () => {
    const plan = buildVisionPlan({
      instruction: "Understand these", imageCount: 2, facts: [],
      analysis: analysis({ sources: [source({ imageIndex: 0, view: "elevation", side: "front" }), source({ imageIndex: 1, view: "elevation", side: "front" })] }),
    });
    expect(plan.contradictions.map((c) => c.kind)).toEqual(["duplicate_side"]);
  });
});

describe("modelling and rendering", () => {
  it("a base request is base geometry rendered as a plan", () => {
    const plan = buildVisionPlan({ instruction: "Generate the base model", analysis: analysis(), imageCount: 1, facts: [] });
    expect(plan.modelling).toBe("base_geometry");
  });
  it("a complete request asks for complete geometry", () => {
    const plan = buildVisionPlan({ instruction: "Reconstruct the complete building", analysis: analysis(), imageCount: 1, facts: [] });
    expect(plan.modelling).toBe("complete_geometry");
  });
});
