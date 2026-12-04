import { describe, expect, it } from "vitest";
import { normaliseSources, reconcileAnalysis, uncertaintyOf } from "@/lib/vision/reconcile";
import { Analysis, type Element } from "@/lib/vision/schemas";

// Synthetic references: generic rooms and views, not any particular building. Reconciliation is judged on the
// rules it applies, not on how closely it matches a drawing.

const square = [[0.1, 0.1], [0.4, 0.1], [0.4, 0.4], [0.1, 0.4]] as [number, number][];

function element(overrides: Partial<Element> & { id: string }): Element {
  return {
    type: "classroom", label: "Room A", region: null, attributes: [], dimension: null,
    evidence: "test", confidence: "medium", suggestedIntent: "unspecified",
    provenance: "observed", imageIndex: 0,
    shape: { kind: "polygon", points: square, center: null, radiusX: null, radiusY: null },
    ...overrides,
  };
}

function analysis(overrides: Partial<Analysis> = {}): Analysis {
  return {
    imageKind: "floor_plan", drawingType: "test", recommendedMode: "render_floor_plan", designIntent: "test",
    requestedChanges: [], elements: [], relationships: [], scale: { present: false, note: "" },
    visibleDimensions: [], uncertainDimensions: [], missingInformation: [], conflicts: [], questions: [],
    preparation: [], visualisationRequirements: [], limitations: [], ignoredInstructions: [],
    sources: [
      { imageIndex: 0, view: "plan", level: "ground", sameDrawingAs: null, sameBuildingAs: null, evidence: "plan" },
      { imageIndex: 1, view: "plan", level: "ground", sameDrawingAs: null, sameBuildingAs: null, evidence: "plan" },
      { imageIndex: 2, view: "elevation", level: "ground", sameDrawingAs: null, sameBuildingAs: 0, side: "front", evidence: "elevation" },
    ],
    ...overrides,
  } as Analysis;
}

describe("source relations", () => {
  it("makes a same-drawing link symmetric and drops self links", () => {
    const out = normaliseSources([
      { imageIndex: 0, view: "plan", level: "", sameDrawingAs: null, sameBuildingAs: 0, evidence: "" },
      { imageIndex: 1, view: "plan", level: "", sameDrawingAs: 0, sameBuildingAs: null, evidence: "" },
    ]);
    expect(out?.[0]).toMatchObject({ sameDrawingAs: 1, sameBuildingAs: null });
    expect(out?.[1]).toMatchObject({ sameDrawingAs: 0 });
  });

  it("links a pair that the local fingerprint found, even when the model said nothing", () => {
    const out = normaliseSources(analysis().sources, [{ a: 0, b: 1 }]);
    expect(out?.[0].sameDrawingAs).toBe(1);
    expect(out?.[1].sameDrawingAs).toBe(0);
  });

  it("does not change the analysis it is given", () => {
    const input = analysis();
    const before = structuredClone(input);
    reconcileAnalysis(input, { duplicates: [{ a: 0, b: 1 }] });
    expect(input).toEqual(before);
  });
});

describe("cross-reference agreement", () => {
  it("records a conflict when one id names two different kinds of element", () => {
    const result = reconcileAnalysis(analysis({
      elements: [element({ id: "x-1", type: "classroom", imageIndex: 0 }), element({ id: "x-1", type: "toilet", label: "WC", imageIndex: 1 })],
    }));
    expect(result.conflicts.some((c) => c.severity === "high" && c.description.includes("x-1"))).toBe(true);
    expect(result.elements.every((e) => e.uncertainty?.level === "high")).toBe(true);
  });

  it("records a medium conflict when one id carries two labels", () => {
    const result = reconcileAnalysis(analysis({
      elements: [element({ id: "room-1", label: "Office", imageIndex: 0 }), element({ id: "room-1", label: "Store", imageIndex: 1 })],
    }));
    expect(result.conflicts.some((c) => c.severity === "medium")).toBe(true);
  });

  it("does not merge elements the references do not link, even when their labels match", () => {
    const input = [element({ id: "room-1", imageIndex: 0 }), element({ id: "room-2", imageIndex: 1 })];
    const result = reconcileAnalysis(analysis({ elements: input }));
    expect(result.elements.map((e) => e.id)).toEqual(["room-1", "room-2"]);
    expect(result.missingInformation.some((line) => line.includes("different ids"))).toBe(true);
  });

  it("reports a labelled kind that the elements of its reference do not account for", () => {
    const result = reconcileAnalysis(analysis({
      elements: [element({ id: "classroom-1", imageIndex: 0 })],
      labels: [
        { text: "Classroom", imageIndex: 0, region: null, elementId: null, confidence: "high" },
        { text: "classroom", imageIndex: 0, region: null, elementId: null, confidence: "high" },
      ],
    }));
    expect(result.missingInformation.some((line) => line.includes("2 written classroom labels, 1 located"))).toBe(true);
  });

  it("reports a kind shown only in a non-plan reference", () => {
    const result = reconcileAnalysis(analysis({
      elements: [element({ id: "room-1", imageIndex: 0 }), element({ id: "pergola-1", type: "pergola", label: "Pergola", imageIndex: 2 })],
    }));
    expect(result.missingInformation.some((line) => line.includes("pergola") && line.includes("not located in any plan"))).toBe(true);
  });
});

describe("uncertainty is about the geometry, not the renderer", () => {
  it("a confirmed element is low uncertainty", () => {
    expect(uncertaintyOf(element({ id: "a", provenance: "confirmed" }), { conflicted: false, sourceCount: 1, view: "plan" }).level).toBe("low");
  });

  it("an inferred element is high uncertainty and says it is inferred, not that it is undrawn", () => {
    const u = uncertaintyOf(element({ id: "a", provenance: "inferred" }), { conflicted: false, sourceCount: 1, view: "plan" });
    expect(u.level).toBe("high");
    expect(u.reason).toMatch(/Inferred/);
    expect(u.reason).not.toMatch(/drawn|draw|undrawn/i);
  });

  it("an outline traced from a plan is medium, and from another view is medium with the view named", () => {
    const plan = uncertaintyOf(element({ id: "a" }), { conflicted: false, sourceCount: 1, view: "plan" });
    const view = uncertaintyOf(element({ id: "a" }), { conflicted: false, sourceCount: 1, view: "perspective" });
    expect(plan.level).toBe("medium");
    expect(view.reason).toMatch(/perspective view/);
  });

  it("an element seen in several references is less uncertain than the same element seen in one", () => {
    const one = uncertaintyOf(element({ id: "a" }), { conflicted: false, sourceCount: 1, view: "plan" });
    const two = uncertaintyOf(element({ id: "a" }), { conflicted: false, sourceCount: 2, view: "plan" });
    expect(one.level).toBe("medium");
    expect(two.level).toBe("low");
  });

  it("an element with no outline is high uncertainty", () => {
    expect(uncertaintyOf(element({ id: "a", shape: null }), { conflicted: false, sourceCount: 1, view: "plan" }).level).toBe("high");
  });

  it("reconciliation writes the uncertainty onto each element and keeps provenance unchanged", () => {
    const result = reconcileAnalysis(analysis({ elements: [element({ id: "a", provenance: "inferred" })] }));
    expect(result.elements[0]?.provenance).toBe("inferred");
    expect(result.elements[0]?.uncertainty?.level).toBe("high");
  });
});
