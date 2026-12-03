import { describe, expect, it } from "vitest";
import { planRendering } from "@/lib/vision/render-method";
import { diagnoseReport } from "@/lib/vision/failure";
import { compileCorrection, manualDesignSpec } from "@/lib/vision/compiler";
import type { VerificationReport } from "@/lib/vision/schemas";

describe("planRendering", () => {
  it("colours plans deterministically and keeps the prompt optional", () => {
    const plan = planRendering({ deliverables: ["rendered_floor_plan"], imageKind: "floor_plan", geometryReady: false, planStyleAvailable: true });
    expect(plan.primary).toBe("plan_styling");
    expect(plan.steps.map((s) => s.method)).toEqual(["plan_styling", "generative_prompt"]);
    expect(plan.steps[1].role).toBe("support");
  });

  it("routes sheets to the layout engine", () => {
    expect(planRendering({ deliverables: ["competition_sheet"], imageKind: "render", geometryReady: false, planStyleAvailable: false }).primary)
      .toBe("presentation_sheet");
  });

  it("uses the 3D reference for elevations only when geometry is confirmed", () => {
    const ready = planRendering({ deliverables: ["front_elevation"], imageKind: "hand_sketch", geometryReady: true, planStyleAvailable: false });
    expect(ready.primary).toBe("geometry_reference");
    const missing = planRendering({ deliverables: ["front_elevation"], imageKind: "hand_sketch", geometryReady: false, planStyleAvailable: false });
    expect(missing.primary).toBe("generative_prompt");
    expect(missing.note).toMatch(/Confirm the main dimensions/);
  });

  it("keeps photorealistic perspectives generative, with the 3D capture as support", () => {
    const plan = planRendering({ deliverables: ["exterior_visualisation"], imageKind: "model_screenshot", geometryReady: true, planStyleAvailable: false });
    expect(plan.steps.map((s) => [s.method, s.role])).toEqual([["generative_prompt", "primary"], ["geometry_reference", "support"]]);
  });

  it("defaults to a prompt when nothing is detected", () => {
    expect(planRendering({ deliverables: [], imageKind: "other", geometryReady: false, planStyleAvailable: false }).primary).toBe("generative_prompt");
  });
});

const finding = (over: Partial<VerificationReport["findings"][number]>): VerificationReport["findings"][number] => ({
  id: "f1", description: "Roof changed", element: "Roof", category: "roof", severity: "high", status: "deviation",
  expected: "Single-pitch roof", observed: "Gable roof", region: null, evidence: "", correction: "Restore the single-pitch roof.", uncertainty: "",
  ...over,
});

describe("diagnoseReport", () => {
  const spec = { ...manualDesignSpec("Render the exterior. Keep the single-pitch roof."), preserve: [{ elementId: null, text: "Keep the single-pitch roof" }] };

  it("separates prompt ambiguity, model limitation, missing information and conflicts", () => {
    const report = { findings: [
      finding({ id: "a" }),
      finding({ id: "b", category: "windows", element: "Window count", description: "Extra window" }),
      finding({ id: "c", category: "materials", element: "Facade", status: "cannot_verify" }),
    ] };
    const vague = diagnoseReport(report, { spec, prompt: "A nice house at dusk." });
    expect(vague.diagnoses.find((d) => d.id === "a")?.cause).toBe("prompt_ambiguity");
    expect(vague.diagnoses.find((d) => d.id === "b")?.cause).toBe("missing_information");
    expect(vague.diagnoses.find((d) => d.id === "c")?.cause).toBe("missing_information");

    const explicit = diagnoseReport(report, { spec, prompt: "Keep the single-pitch roof exactly." });
    expect(explicit.diagnoses.find((d) => d.id === "a")?.cause).toBe("model_limitation");

    const conflicted = diagnoseReport(report, { spec: { ...spec, conflicts: [{ description: "Roof pitch differs between plan and sketch", resolution: "" }] }, prompt: "" });
    expect(conflicted.diagnoses.find((d) => d.id === "a")?.cause).toBe("architectural_inconsistency");
  });

  it("recommends another method only after the same geometry failure repeats", () => {
    const report = { findings: [finding({ id: "a" }), finding({ id: "ok", status: "consistent", element: "Entrance canopy", category: "shape" })] };
    const first = diagnoseReport(report, { spec, prompt: "Keep the single-pitch roof." });
    expect(first.recommendation).toBeNull();
    expect(first.preserved).toEqual(["Entrance canopy"]);
    const again = diagnoseReport(report, { spec, prompt: "Keep the single-pitch roof.", history: [{ findings: [finding({ id: "old" })] }] });
    expect(again.recommendation?.method).toBe("geometry_reference");
    expect(again.diagnoses[0].attempts).toBe(2);
  });
});

it("correction prompts keep the elements that already match", () => {
  const text = compileCorrection({ summary: "", findings: [finding({}), finding({ id: "ok", status: "consistent", element: "Entrance canopy" })] });
  expect(text).toContain("Restore the single-pitch roof.");
  expect(text).toMatch(/already match.*Entrance canopy/);
});
