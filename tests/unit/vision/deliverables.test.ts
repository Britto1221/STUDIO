import { expect, it } from "vitest";
import { checkPromptConstraints, compilePrompt, manualDesignSpec } from "@/lib/vision/compiler";
import { automaticPlanStyle, classifyDeliverables, DELIVERY_PROFILES, sheetPaperFromInstruction, unseenGeometryNote } from "@/lib/vision/deliverables";

const examples = [
  ["Rendered floor plan", "rendered_floor_plan"], ["Rendered site plan", "rendered_site_plan"], ["Top view", "top_view"],
  ["Front elevation", "front_elevation"], ["Rear elevation", "rear_elevation"], ["Left-side elevation", "left_side_elevation"],
  ["Right-side elevation", "right_side_elevation"], ["Architectural section", "architectural_section"],
  ["Sectional perspective", "sectional_perspective"], ["Isometric view", "isometric_view"], ["Axonometric view", "axonometric_view"],
  ["Exploded axonometric", "exploded_axonometric"], ["Aerial view", "aerial_view"], ["Human-eye perspective", "human_eye_perspective"],
  ["Interior visualisation", "interior_visualisation"], ["Exterior visualisation", "exterior_visualisation"], ["Concept sketch", "concept_sketch"],
  ["Form evolution diagram", "form_evolution_diagram"], ["Concept sheet", "concept_sheet"], ["Site analysis sheet", "site_analysis_sheet"],
  ["Material study sheet", "material_study_sheet"], ["Competition presentation sheet", "competition_sheet"], ["Architectural portfolio sheet", "portfolio_sheet"],
] as const;

it.each(examples)("recognises %s and includes its own protection and evidence rule", (text, id) => {
  const request = "Create a " + text.toLowerCase() + ".";
  const spec = manualDesignSpec(request);
  expect(spec.deliverables).toEqual([id]);
  const compiled = compilePrompt(spec, "chatgpt");
  expect(compiled.detailed).toContain(DELIVERY_PROFILES[id].protect);
  expect(compiled.detailed).toContain(DELIVERY_PROFILES[id].evidence);
  expect(checkPromptConstraints(spec, compiled.concise)).toEqual([]);
});

it("keeps grouped side requests separate and excludes input drawings and unwanted views", () => {
  const request = "Prepare front, rear, left and right elevations and an exploded axonometric using the attached floor plan. Do not add a top view.";
  expect(classifyDeliverables(request)).toEqual(["front_elevation", "rear_elevation", "left_side_elevation", "right_side_elevation", "exploded_axonometric"]);
  expect(unseenGeometryNote(["rear_elevation"], "exterior_photo")).toMatch(/hidden and opposite surfaces unknown/);
});

it("keeps cinematic camera suggestions out of orthographic drawings and preserves plan linework", () => {
  const spec = manualDesignSpec("Render this floor plan in watercolour.");
  spec.tasteProfile = "editorial";
  spec.scene.camera = "Use a cinematic low lens.";
  const compiled = compilePrompt(spec, "chatgpt");
  expect(compiled.detailed).toContain("overhead orthographic");
  expect(compiled.detailed).toContain("door swings");
  expect(compiled.detailed).not.toMatch(/cinematic|architectural photography/);
  expect(automaticPlanStyle(spec.objective, ["rendered_floor_plan"], "floor_plan")).toBe("watercolour");
  expect(automaticPlanStyle("Top view", ["top_view"], "floor_plan")).toBeUndefined();
  expect(automaticPlanStyle(spec.objective, ["rendered_floor_plan"], "render")).toBeUndefined();
  expect(sheetPaperFromInstruction("Prepare an A2 portrait competition sheet.")).toEqual({ size: "A2", orientation: "portrait" });
});
