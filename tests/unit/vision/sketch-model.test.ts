import { describe, expect, it } from "vitest";
import { Analysis, AnalysisProviderSchema, type Element } from "@/lib/vision/schemas";
import { manualDesignSpec } from "@/lib/vision/compiler";
import { applySketchModel, buildSketchModel, convertShape, describeShape, sketchConstraints, sketchSvg } from "@/lib/vision/sketch-model";
import { toGeminiSchema } from "@/lib/gemini/policy";

// A hand-written fixture shaped like an analysis of two notebook photos of one school plan.
// It is not model output: it tests what the deterministic code does with such an analysis.
const element = (id: string, label: string, changes: Partial<Element>): Element => ({
  id, type: "room", label, region: null, attributes: [], dimension: null, evidence: `Labelled “${label}”`,
  confidence: "high", suggestedIntent: "preserve", provenance: "observed", imageIndex: 0, shape: null, level: "ground floor", ...changes,
});

const analysis = Analysis.parse({
  imageKind: "hand_sketch", drawingType: "Hand-drawn school plan", recommendedMode: "exterior",
  designIntent: "Primary school around a circular art room", requestedChanges: [],
  elements: [
    element("art_room", "Art room", { shape: { kind: "circle", points: [], center: [0.5, 0.45], radiusX: 0.12, radiusY: null } }),
    element("classroom_1", "Classroom 1", { shape: { kind: "polygon", points: [[0.1, 0.1], [0.3, 0.1], [0.3, 0.3], [0.1, 0.3]], center: null, radiusX: null, radiusY: null } }),
    element("stair", "Curved stair", { type: "stair", shape: { kind: "arc", points: [[0.7, 0.7], [0.75, 0.62], [0.82, 0.6]], center: null, radiusX: null, radiusY: null } }),
    element("pergola", "Pergola", { type: "pergola", provenance: "inferred", confidence: "medium",
      shape: { kind: "polyline", points: [[0.2, 0.8], [0.5, 0.85], [0.8, 0.8]], center: null, radiusX: null, radiusY: null } }),
    element("art_room", "Art room", { imageIndex: 1, shape: { kind: "circle", points: [], center: [0.48, 0.5], radiusX: 0.1, radiusY: null } }),
    element("arrow", "Entry arrow", { type: "annotation", shape: { kind: "polyline", points: [[0.1, 0.9], [0.2, 0.9]], center: null, radiusX: null, radiusY: null } }),
    element("window", "Window", { type: "window" }),
  ],
  relationships: [], scale: { present: false, note: "" }, visibleDimensions: [], uncertainDimensions: [],
  missingInformation: ["Storey heights"], conflicts: [], questions: [], preparation: [], visualisationRequirements: [],
  limitations: [], ignoredInstructions: [],
  sources: [
    { imageIndex: 0, view: "plan", level: "ground floor", sameDrawingAs: null, sameBuildingAs: null, evidence: "" },
    { imageIndex: 1, view: "plan", level: "ground floor", sameDrawingAs: 0, sameBuildingAs: 0, evidence: "Same sheet, closer" },
  ],
  nonArchitecturalMarks: [{ kind: "notebook_line", imageIndex: 0, region: null, note: "Ruled lines" }],
});

describe("sketch model", () => {
  const model = buildSketchModel(analysis)!;

  it("keeps outlines with their sources, merges the same element across photos and leaves out non-spaces", () => {
    expect(model.spaces.map((s) => s.id)).toEqual(["art_room", "classroom_1", "stair", "pergola"]);
    expect(model.spaces[0]).toMatchObject({ source: 0, alsoIn: [1], shape: { kind: "circle" } });
    expect(model.spaces.find((s) => s.id === "pergola")!.provenance).toBe("inferred");
    expect(model.hasScale).toBe(false);
    expect(model.unresolved).toContain("Storey heights");
    expect(model.reviewed).toBe(false);
  });

  it("keeps curves curved in the prompt and never turns an inference into a requirement", () => {
    const { preserve, notes } = sketchConstraints(model);
    const text = (id: string) => preserve.find((p) => p.elementId === id)?.text ?? "";
    expect(text("art_room")).toMatch(/circular.*do not square off/);
    expect(text("stair")).toMatch(/curved.*do not straighten/);
    expect(text("classroom_1")).toMatch(/rectangular/);
    expect(text("pergola")).toBe("");
    expect(notes.join(" ")).toMatch(/do not invent measurements/);
    expect(notes.join(" ")).toMatch(/not yet confirmed: Pergola/);
    // Positions are relative to the sketch: no compass direction without a north point.
    expect(preserve.map((p) => p.text).join(" ")).not.toMatch(/\b(north|south|east|west)\b/i);
  });

  it("turns a confirmed pergola into an open-structure constraint", () => {
    const confirmed = { ...model, spaces: model.spaces.map((s) => s.id === "pergola" ? { ...s, provenance: "confirmed" as const } : s) };
    expect(sketchConstraints(confirmed).preserve.find((p) => p.elementId === "pergola")!.text).toMatch(/open pergola.*do not enclose/);
  });

  it("adds to a spec without displacing what is already protected", () => {
    const spec = manualDesignSpec("Render the school");
    const withArt = { ...spec, preserve: [{ elementId: "art_room", text: "Art room stays as drawn" }] };
    const merged = applySketchModel(withArt, model);
    expect(merged.preserve.filter((p) => p.elementId === "art_room")).toEqual([{ elementId: "art_room", text: "Art room stays as drawn" }]);
    expect(merged.preserve.some((p) => p.elementId === "stair")).toBe(true);
    expect(applySketchModel(spec, undefined)).toBe(spec);
  });

  it("changes a shape only on request and describes what it became", () => {
    const circle = model.spaces[0].shape;
    const polygon = convertShape(circle, "polygon");
    expect(polygon.points).toHaveLength(24);
    expect(describeShape(polygon)).toBe("24-sided");
    expect(describeShape(convertShape(model.spaces[1].shape, "ellipse"))).toBe("oval");
  });

  it("draws a vector redraw with the source's proportions and escaped labels", () => {
    const svg = sketchSvg({ ...model, spaces: [{ ...model.spaces[0], label: "Art <room>" }] }, 0, 4 / 3);
    expect(svg).toContain('viewBox="0 0 1200 900"');
    expect(svg).toContain('rx="144.0" ry="144.0"');
    expect(svg).toContain("Art &lt;room&gt;");
  });
});

it("gives Gemini a schema for outlines it accepts", () => {
  const schema = JSON.stringify(toGeminiSchema(AnalysisProviderSchema));
  expect(schema).not.toMatch(/prefixItems|additionalProperties|\$schema/);
  expect(schema).toContain('"nonArchitecturalMarks"');
  // The construction planner's decomposition and components reach the model as flat, Gemini-expressible fields.
  for (const field of ['"strategy"', '"assemblies"', '"components"', '"radial"', '"mirror"', '"on"',
    '"design"', '"concepts"', '"alternatives"', '"sides"', '"chhatri"', '"mughal"', '"rhythm"']) expect(schema).toContain(field);
  // Library ids and 23 parametric component families reach the model as enums, while staying compact.
  expect(schema.length).toBeLessThan(45_000);
  expect(schema).not.toMatch(/"oneOf"|"discriminator"/);
});
