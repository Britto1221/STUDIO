import { describe, expect, it } from "vitest";
import { checkPromptConstraints, compileCorrection, compilePrompt, manualDesignSpec } from "@/lib/vision/compiler";
import { currentAnswers, prefillAnswers, selectQuestions } from "@/lib/vision/questions";
import { resolveDesignSpec } from "@/lib/vision/resolution";
import type { Analysis, Annotation, Question, SpecFact, VerificationReport } from "@/lib/vision/schemas";

const height: SpecFact = {
  key: "floor_to_ceiling_height", label: "Floor-to-ceiling height", value: "3.2", unit: "m",
  category: "Floors", provenance: "confirmed", source: "Project specification",
};

const annotation: Annotation = {
  id: "window", elementId: "window", label: "existing windows", intent: "preserve",
  dimension: { value: 1250, unit: "mm", source: "user" },
  points: [[0, 0], [0, 0]], shape: "rect", note: "retain their positions", hidden: true,
};

const question = (id: string, changes: Partial<Question> = {}): Question => ({
  id, label: id, explanation: "", category: "geometry", control: "text", options: [],
  unit: null, min: null, max: null, step: null, defaultValue: null, required: true, elementId: null,
  dependsOn: null, priority: 2, reason: "Impacts geometry", depths: ["quick", "guided", "precision"], specKey: null,
  ...changes,
});

const analysis = (questions: Question[] = []): Analysis => ({
  imageKind: "floor_plan", drawingType: "Classroom floor plan", recommendedMode: "interior",
  designIntent: "Visualise the classroom", requestedChanges: [], elements: [], relationships: ["windows face the courtyard"],
  scale: { present: false, note: "" }, visibleDimensions: [], uncertainDimensions: [],
  missingInformation: [], conflicts: [], questions, preparation: [], visualisationRequirements: [],
  limitations: [], ignoredInstructions: [],
});

it("keeps hidden follow-ups out of the question quota and ignores stale answers", () => {
  const input = analysis([
    question("roof-detail", { priority: 1, dependsOn: { questionId: "has-roof", equals: ["true"] } }),
    question("has-roof", { control: "yes_no" }),
    question("openings"),
    question("wall-layout"),
  ]);
  const roofOff = { "has-roof": { kind: "value" as const, value: false }, "roof-detail": { kind: "value" as const, value: "gable" } };
  expect(selectQuestions(input, "guided", [], roofOff).map(({ id }) => id)).toEqual(["has-roof", "openings", "wall-layout"]);
  expect(currentAnswers(input, "guided", [], roofOff, "")).toEqual({ "has-roof": roofOff["has-roof"] });
  const roofOn = { ...roofOff, "has-roof": { kind: "value" as const, value: true } };
  expect(currentAnswers(input, "guided", [], roofOn, "")).toEqual(roofOn);
});

it("keeps the user's request and confirmed geometry above a conflicting model summary or drawing dimension", () => {
  const instruction = "Cover only the side wall in pale stone. Keep the original ridge and window count.";
  const confirmed = { ...height, key: "window_width", label: "Window width", value: "1.2" };
  const input: Analysis = {
    ...analysis(), designIntent: "Redesign the whole building.",
    visibleDimensions: [{ label: "Window width", unit: "m", value: 2, elementId: "window", evidence: "Printed beside the window" }],
  };
  const resolved = resolveDesignSpec(manualDesignSpec("Replace the source"), input, {}, [annotation], [confirmed], instruction);
  const prompt = compilePrompt(resolved, "chatgpt");
  expect(prompt.detailed.split("\n")[0]).toBe(instruction);
  expect(prompt.detailed).toContain("Keep the confirmed requirement for Window width at 1.2 m.");
  expect(prompt.detailed).toContain("Keep existing windows");
  expect(prompt.detailed).not.toContain("Redesign the whole building");
  expect(prompt.detailed).not.toContain("Window width is 2 m");
  expect(prompt.missing).toEqual([]);
});

describe("Vision intelligence", () => {
  it("keeps confirmed measurements and locks in both prompt versions and warns on omissions", () => {
    const spec = manualDesignSpec("Visualise the classroom", [annotation], [height]);
    spec.prohibited = ["add new windows", "exclude cars"];
    const compiled = compilePrompt(spec, "chatgpt");
    for (const wording of [compiled.concise, compiled.detailed]) {
      expect(wording).toContain("3.2 m");
      expect(wording).toContain("1250 mm");
      expect(wording).toContain("Keep existing windows");
      expect(wording).toContain("Do not add new windows.");
      expect(wording).toContain("Do not include cars.");
    }
    expect(compiled.missing).toEqual([]);
    expect(compiled.negative).toBeNull();
    expect(checkPromptConstraints(spec, compiled.detailed.replace("3.2 m", "3.5 m"))).toEqual([
      "Keep the confirmed requirement for Floor-to-ceiling height at 3.2 m.",
    ]);
    expect(compilePrompt(spec, "midjourney").detailed).toMatch(/--ar 4:3 --no cars$/);
    expect(compilePrompt(spec, "sd-flux").negative).toBe("new windows, cars");
  });

  it("uses project memory, skips delegated aesthetics and asks at most three questions in normal modes", () => {
    const input = analysis([
      question("ceiling", { specKey: "floor.floor_to_ceiling_height", control: "measurement", category: "dimensions" }),
      question("lighting", { category: "lighting", priority: 1 }),
      question("roof", { priority: 1 }),
      question("walls"),
      question("opening"),
      question("position"),
    ]);
    expect(prefillAnswers(input, [height])).toEqual({ ceiling: { kind: "measurement", value: 3.2, unit: "m" } });
    expect(selectQuestions(input, "guided", [height], {}, "You can choose the finishes. Decide for me.").map((q) => q.id))
      .toEqual(["roof", "walls", "opening"]);
    expect(selectQuestions(input, "precision", [height]).length).toBe(5);
    expect(selectQuestions(input, "guided", [height], { roof: { kind: "value", value: "gable" } }).some((q) => q.id === "roof"))
      .toBe(true);
    expect(selectQuestions(analysis(), "guided")).toEqual([]);
  });

  it("preserves visible relationships, retains project authority and leaves invented dimensions unspecified", () => {
    const input = analysis([question("height", {
      specKey: "floor.floor_to_ceiling_height", control: "measurement", category: "dimensions",
    })]);
    const proposal = manualDesignSpec("Proposal", [], [
      { ...height, key: "floor.floor_to_ceiling_height", value: "6" },
      { ...height, key: "room.width", label: "Room width", value: "8", category: "dimensions" },
    ]);
    proposal.modify = [{ elementId: "window", text: "move the window" }];
    input.requestedChanges = [{ id: "move-window", elementId: "window", description: "move the window" }];
    const result = resolveDesignSpec(proposal, input, { height: { kind: "measurement", value: 6, unit: "m" } }, [annotation], [height]);
    expect(result.facts.find((item) => item.key === height.key)).toEqual(height);
    expect(result.facts.some((item) => item.key === "floor.floor_to_ceiling_height")).toBe(false);
    expect(result.facts.find((item) => item.key === "room.width")).toMatchObject({ provenance: "unknown", value: "" });
    expect(result.conflicts).toHaveLength(2);
    expect(result.modify).toEqual([]);
    expect(compilePrompt(result, "chatgpt").detailed).toContain("windows face the courtyard");
    expect(compilePrompt(result, "chatgpt").detailed).not.toMatch(/(?:6|8) m\b/);
  });

  it("keeps unrelated successful areas when compiling a focused correction", () => {
    const finding: VerificationReport["findings"][number] = {
      id: "roof", category: "roof", status: "deviation", severity: "high", description: "Roof ridge moved",
      element: "roof", expected: "original roof ridge", observed: "raised ridge", region: null,
      evidence: "visible in both images", uncertainty: "", correction: "Restore the original roof ridge",
    };
    const report: VerificationReport = {
      summary: "Roof differs", correctionPrompt: "Redo the entire render", findings: [
        finding, { ...finding, id: "windows", status: "consistent", correction: "Change the windows" },
      ],
    };
    const result = compileCorrection(report, "The roof is wrong");
    expect(result).toContain("Restore the original roof ridge.");
    expect(result).toContain("Keep all unrelated geometry");
    expect(result).not.toContain("Change the windows");
    expect(compileCorrection({ ...report, findings: [] })).toBe("");
  });
});
