import { describe, expect, it } from "vitest";
import { analysisAllowance, callsFor, planRecognition } from "@/lib/vision/allocation";
import { applyJointReading, type JointReading } from "@/lib/vision/joint";
import type { Analysis, Element } from "@/lib/vision/schemas";

// Synthetic references with generic rooms. These test the rules: what is linked, what is refused, how calls are shared.

function element(id: string, imageIndex: number, over: Partial<Element> = {}): Element {
  return {
    id, type: "classroom", label: "Classroom", region: null, attributes: [], dimension: null, evidence: "test",
    confidence: "medium", suggestedIntent: "unspecified", provenance: "observed", imageIndex, ...over,
  };
}

function analysis(elements: Element[]): Analysis {
  return {
    imageKind: "floor_plan", drawingType: "test", recommendedMode: "render_floor_plan", designIntent: "test",
    requestedChanges: [{ description: "keep", elementId: "r1-a", intent: "preserve" }], elements, relationships: [],
    scale: { present: false, note: "" }, visibleDimensions: [], uncertainDimensions: [], missingInformation: [], conflicts: [],
    questions: [], preparation: [], visualisationRequirements: [], limitations: [], ignoredInstructions: [],
    sources: [
      { imageIndex: 0, view: "plan", level: "ground floor", sameDrawingAs: null, sameBuildingAs: null, evidence: "" },
      { imageIndex: 1, view: "unknown", level: "", sameDrawingAs: null, sameBuildingAs: null, evidence: "" },
      { imageIndex: 2, view: "plan", level: "first floor", sameDrawingAs: null, sameBuildingAs: null, evidence: "" },
    ],
  } as unknown as Analysis;
}

const reading = (correspondences: JointReading["correspondences"], references: JointReading["references"] = []): JointReading =>
  ({ references, correspondences, levels: [], summary: "" });

describe("joint reading", () => {
  const base = analysis([element("a", 0), element("r1-a", 1), element("r2-a", 2), element("b", 0, { type: "toilet", label: "WC" })]);

  it("links one element across two references by giving it one id, and rewrites references to it", () => {
    const out = applyJointReading(base, reading([{ a: "a", b: "r1-a", relation: "same_element", evidence: "" }]));
    expect(out.linked).toBe(1);
    expect(out.analysis.elements.filter((e) => e.id === "a").map((e) => e.imageIndex)).toEqual([0, 1]);
    expect(out.analysis.requestedChanges[0].elementId).toBe("a");
  });

  it("refuses a link between different kinds, within one reference, or across floors", () => {
    const out = applyJointReading(base, reading([
      { a: "a", b: "b", relation: "same_element", evidence: "" },
      { a: "b", b: "r1-a", relation: "same_element", evidence: "" },
      { a: "a", b: "r2-a", relation: "same_element", evidence: "" },
    ]));
    expect(out.linked).toBe(0);
    expect(out.refused).toHaveLength(3);
    expect(out.analysis.elements.map((e) => e.id)).toEqual(["a", "r1-a", "r2-a", "b"]);
  });

  it("refuses a second link to the same reference: links are one-to-one", () => {
    const twice = analysis([element("a", 0), element("r1-a", 1), element("r1-c", 1)]);
    const out = applyJointReading(twice, reading([
      { a: "a", b: "r1-a", relation: "same_element", evidence: "" },
      { a: "a", b: "r1-c", relation: "same_element", evidence: "" },
    ]));
    expect(out.linked).toBe(1);
    expect(out.analysis.elements.map((e) => e.id)).toEqual(["a", "a", "r1-c"]);
  });

  it("keeps floor relations as notes and fills an unknown view, but reports a disagreement instead of overwriting", () => {
    const out = applyJointReading(base, reading(
      [{ a: "r2-a", b: "a", relation: "above", evidence: "" }],
      [
        { imageIndex: 1, view: "elevation", level: null, side: "front", role: "supplementary", evidence: "" },
        { imageIndex: 2, view: "section", level: null, side: null, role: "supplementary", evidence: "" },
      ],
    ));
    expect(out.analysis.relationships[0]).toMatch(/reference 3\) is above/);
    expect(out.analysis.sources![1]).toMatchObject({ view: "elevation", side: "front" });
    expect(out.analysis.sources![2].view).toBe("plan");
    expect(out.analysis.conflicts.some((c) => c.description.includes("Reference 3"))).toBe(true);
  });
});

describe("call allocation", () => {
  it("never takes the calls the session keeps for corrections", () => {
    expect(analysisAllowance({ perAnalysis: 10, sessionUsed: 1, sessionLimit: 12 })).toBe(8);
    expect(analysisAllowance({ perAnalysis: 10, sessionUsed: 1, sessionLimit: 40 })).toBe(9);
    expect(analysisAllowance({ perAnalysis: 10, sessionUsed: 9, sessionLimit: 12 })).toBe(0);
  });

  it("reuses a duplicate photograph's drawing and keeps a call for the joint pass", () => {
    const plan = planRecognition({ indexes: [0, 1, 2], duplicates: [{ a: 0, b: 1 }], referenceCount: 3, allowance: 8 });
    expect(plan.jobs).toEqual([0, 2]);
    expect(plan.reused).toEqual([{ index: 1, of: 0 }]);
    expect(plan.jointCalls).toBe(1);
  });

  it("skips references it cannot give outlines, and says so", () => {
    const plan = planRecognition({ indexes: [0, 1, 2], duplicates: [], referenceCount: 3, allowance: 4 });
    expect(plan.jobs).toEqual([0]);
    expect(plan.skipped).toEqual([1, 2]);
    expect(plan.notes.join(" ")).toMatch(/keeps 3 calls for corrections/);
  });

  it("gives the current reference what later references and the joint pass do not need", () => {
    expect(callsFor({ remaining: 8, laterJobs: 1, jointCalls: 1, perReference: 9 })).toBe(5);
    expect(callsFor({ remaining: 3, laterJobs: 0, jointCalls: 1, perReference: 9 })).toBe(2);
  });
});

describe("which references are recognised in full", () => {
  it("orders references: primary, plans and outlined ones, then any other view; elevations and sections stay out", async () => {
    const { recognitionSources } = await import("@/lib/vision/allocation");
    const square = { kind: "polygon" as const, center: null, points: [[0.1, 0.1], [0.5, 0.1], [0.5, 0.5], [0.1, 0.5]] as [number, number][], radiusX: null, radiusY: null };
    const line = { ...square, kind: "polyline" as const };
    const views = ["perspective", "axonometric", "plan", "elevation", "perspective", "section"];
    const sources = views.map((view, imageIndex) => ({ imageIndex, view }));
    // Reference 5 is called a perspective but has a closed outline; reference 4 (an elevation) has only a line.
    const elements = [element("a", 0), element("b", 4, { shape: square }), element("c", 3, { type: "stair", shape: line })];
    expect(recognitionSources({ sources, elements } as never, 6)).toEqual([0, 2, 4, 1]);
  });

  it("gives calls in the given order, so the last reference is the one left out", () => {
    const plan = planRecognition({ indexes: [0, 2, 1], duplicates: [], referenceCount: 3, allowance: 5 });
    expect(plan.jobs).toEqual([0, 2]);
    expect(plan.skipped).toEqual([1]);
  });
});
