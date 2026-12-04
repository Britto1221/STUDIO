import { describe, expect, it } from "vitest";
import { clarify, type ClarificationInput } from "@/lib/vision/clarify";
import { completeness, resolveScope, stageStates, type Reference } from "@/lib/vision/workflow";

// Planner-level checks of the intent-driven workflow. Inputs are constructed cases, not model output:
// they test the deterministic rules, not Gemini's reading of any drawing.

const PLAN: Reference = { view: "plan", side: null };
const ELEV = (side: "front" | "rear" | "left" | "right"): Reference => ({ view: "elevation", side });
const SECTION: Reference = { view: "section", side: null };

function input(over: Partial<ClarificationInput> & { instruction: string }): ClarificationInput {
  return { deliverables: [], references: [PLAN], confirmed: new Set(), hasModel: false, ...over };
}

describe("resolveScope follows the request, not the number of images", () => {
  it("a plan with a base-model request is a base model", () => {
    expect(resolveScope(input({ instruction: "Generate the base model from this plan" }))).toBe("base_model");
  });
  it("a top view input is not a top-view output", () => {
    expect(resolveScope(input({ instruction: "Build an isometric view", deliverables: ["isometric_view"] }))).toBe("base_model");
  });
  it("a rendered floor plan request is a plan drawing", () => {
    expect(resolveScope(input({ instruction: "Render this floor plan", deliverables: ["rendered_floor_plan"] }))).toBe("plan_drawing");
  });
  it("an explicit base-model request overrides a complete-building deliverable list", () => {
    const scope = resolveScope(input({
      instruction: "Only the base model and footprint for now", deliverables: ["exterior_visualisation", "front_elevation"],
    }));
    expect(scope).toBe("base_model");
  });
  it("a complete-building request is a complete building", () => {
    expect(resolveScope(input({ instruction: "Reconstruct the complete building in 3D" }))).toBe("complete_building");
  });
  it("one elevation is an elevation drawing", () => {
    expect(resolveScope(input({ instruction: "Draw the front elevation", deliverables: ["front_elevation"] }))).toBe("elevation");
  });
  it("an interior request is an interior, not a whole building", () => {
    expect(resolveScope(input({ instruction: "Render the interior", deliverables: ["interior_visualisation"] }))).toBe("interior");
  });
  it("no references means a conceptual text design", () => {
    expect(resolveScope(input({ instruction: "A two-storey clinic with a courtyard", references: [] }))).toBe("concept_text");
  });
});

describe("scenario A: single floor plan, base-model request", () => {
  it("is ready immediately, asks nothing, and is labelled proportional", () => {
    const result = clarify(input({ instruction: "Generate the base model" }));
    expect(result.completeness.scope).toBe("base_model");
    expect(result.completeness.ready).toBe(true);
    expect(result.initial).toEqual([]);
    expect(result.later).toEqual([]);
    expect(result.completeness.proportional).toBe(true);
  });
});

describe("scenario B: single floor plan, complete-building request", () => {
  const result = clarify(input({ instruction: "Reconstruct the complete building in 3D", deliverables: ["exterior_visualisation"] }));
  it("blocks on the stages the whole building needs", () => {
    expect(result.completeness.ready).toBe(false);
    expect(result.completeness.blocking).toEqual(expect.arrayContaining(["facades", "roof", "verticalGeometry", "reviewed", "materials"]));
  });
  it("asks at most three questions first", () => {
    expect(result.initial.length).toBeGreaterThan(0);
    expect(result.initial.length).toBeLessThanOrEqual(3);
  });
  it("asks once for the missing façades rather than once per side", () => {
    const group = [...result.initial, ...result.later].filter((q) => q.id === "facade.group");
    expect(group).toHaveLength(1);
    expect(group[0].sides).toEqual(["front", "rear", "left", "right"]);
    expect(group[0].upload).toEqual({ view: "elevation", side: null });
  });
  it("does not ask about balconies or stairs when nothing shows them", () => {
    const all = [...result.initial, ...result.later].map((q) => q.id);
    expect(all.some((id) => id.startsWith("feature."))).toBe(false);
  });
});

describe("scenario C: multiple photographs of the same drawing", () => {
  it("is the same scope and needs no more references", () => {
    const one = clarify(input({ instruction: "Generate the base model" }));
    const three = clarify(input({ instruction: "Generate the base model", references: [PLAN, PLAN, PLAN] }));
    expect(three.completeness.scope).toBe(one.completeness.scope);
    expect(three.completeness.ready).toBe(true);
    expect(three.initial).toEqual([]);
  });
});

describe("scenario D: floor plan with supplementary elevations", () => {
  it("asks only about the façades that are not shown, and does not ask for supplied ones", () => {
    const result = clarify(input({
      instruction: "Reconstruct the complete building", references: [PLAN, ELEV("front"), ELEV("rear")],
    }));
    const group = [...result.initial, ...result.later].find((q) => q.id === "facade.group");
    expect(group?.sides).toEqual(["left", "right"]);
    const requests = [...result.initial, ...result.later].flatMap((q) => (q.upload?.side ? [q.upload.side] : []));
    expect(requests).not.toContain("front");
    expect(requests).not.toContain("rear");
  });
});

describe("scenario E: incomplete sketch, no dimensions", () => {
  it("is labelled proportional and still reports the missing stages", () => {
    const result = clarify(input({ instruction: "Reconstruct the complete building", references: [PLAN] }));
    expect(result.completeness.proportional).toBe(true);
    expect(result.completeness.states.footprint).toBe("established");
    expect(result.completeness.states.facades).toBe("missing");
  });
});

describe("scenario F: complete drawing set with confirmed information", () => {
  const refs: Reference[] = [PLAN, ELEV("front"), ELEV("rear"), ELEV("left"), ELEV("right"), SECTION];
  it("is ready once the vertical, roof and review facts are confirmed", () => {
    const confirmed = new Set(["building_floor_count", "floor_floor_to_ceiling_height", "roof_form", "materials_palette", "model_reviewed"]);
    const state = completeness(input({ instruction: "Reconstruct the complete building", references: refs, confirmed }));
    expect(state.ready).toBe(true);
    expect(state.blocking).toEqual([]);
  });
  it("is not ready until the model is reviewed", () => {
    const confirmed = new Set(["building_floor_count", "floor_floor_to_ceiling_height", "roof_form", "materials_palette"]);
    const state = completeness(input({ instruction: "Reconstruct the complete building", references: refs, confirmed }));
    expect(state.blocking).toEqual(["reviewed"]);
  });
});

describe("scenario G: text only", () => {
  it("asks for the building basics and says the result is conceptual", () => {
    const result = clarify(input({ instruction: "A two-storey clinic with a courtyard", references: [] }));
    expect(result.completeness.scope).toBe("concept_text");
    expect(result.initial.map((q) => q.id)).toEqual(["concept.type", "concept.floors", "concept.size"]);
    expect(result.initial.some((q) => q.upload)).toBe(false);
  });
});

describe("scenario I: progressive development keeps earlier evidence", () => {
  it("a later reference never lowers an earlier stage", () => {
    const session1 = stageStates({ references: [PLAN], confirmed: new Set() });
    const session2 = stageStates({ references: [PLAN], confirmed: new Set(["building_floor_count", "floor_floor_to_ceiling_height"]) });
    const session3 = stageStates({ references: [PLAN, ELEV("front")], confirmed: new Set(["building_floor_count", "floor_floor_to_ceiling_height"]) });
    expect(session1.footprint).toBe("established");
    expect(session2.footprint).toBe("established");
    expect(session2.verticalGeometry).toBe("established");
    expect(session3.verticalGeometry).toBe("established");
    expect(session3.facades).toBe("partial");
  });
});

describe("scenario J: modify one element", () => {
  it("is an element edit with no questions when a model exists", () => {
    const result = clarify(input({ instruction: "Change only the rear window", hasModel: true }));
    expect(result.completeness.scope).toBe("element_edit");
    expect(result.initial).toEqual([]);
    expect(result.later).toEqual([]);
  });
  it("is not an element edit without a model", () => {
    expect(resolveScope(input({ instruction: "Change only the rear window", hasModel: false }))).not.toBe("element_edit");
  });
});

describe("questions only come from the request and the evidence", () => {
  it("asks about balconies only when the evidence shows them", () => {
    const withoutEvidence = clarify(input({ instruction: "Reconstruct the complete building" }));
    const withEvidence = clarify(input({ instruction: "Reconstruct the complete building", evidenceText: "two balconies on the first floor" }));
    const ids = (r: typeof withEvidence) => [...r.initial, ...r.later].map((q) => q.id);
    expect(ids(withoutEvidence).some((id) => id === "feature.balcony")).toBe(false);
    expect(ids(withEvidence)).toContain("feature.balcony");
  });
});
