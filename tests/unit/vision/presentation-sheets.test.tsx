/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { SheetStudio } from "@/features/vision/sheets/sheet-studio";
import { SheetDraft, type SpecFact } from "@/lib/vision/schemas";
import { automaticSheetKind, drawingPreferences, modelSheetContent } from "@/features/vision/sheets/model";
import { compileConstruction } from "@/lib/vision/construction";
import { benchmarks } from "../../fixtures/architecture/benchmarks";
import { SheetBoard } from "@/features/vision/sheets/board";

afterEach(cleanup);

it("uses the brief's drawing deliverables and preserves explicit sheet controls", () => {
  const preferences = drawingPreferences(["rendered_floor_plan", "exploded_axonometric", "sectional_perspective"]);
  expect(preferences).toEqual({ style: "material", exploded: true, perspectives: true });
  const draft = SheetDraft.parse({ drawing: { ...preferences, style: "technical", scale: 100, cutA: 0.75, northDeg: 35 } });
  expect(draft.drawing).toMatchObject({ style: "technical", scale: 100, cutA: 0.75, northDeg: 35 });
});

it("selects a site analysis template only when a site fact is confirmed and no model is available", () => {
  const site = { key: "setting", label: "Site Location", value: "Reading court", unit: null, category: "Site", source: "Owner" };
  expect(automaticSheetKind(null, [{ ...site, provenance: "confirmed" }])).toBe("site_analysis_sheet");
  expect(automaticSheetKind(null, [{ ...site, provenance: "inferred" }])).toBe("concept_sheet");
  const { geometry } = compileConstruction(benchmarks[0].plan, benchmarks[0].sources);
  expect(geometry).toBeTruthy();
  expect(automaticSheetKind(geometry, [{ ...site, provenance: "confirmed" }])).toBe("competition_sheet");
});

it("labels an automatically captured overhead view without presenting it as a measured plan", () => {
  render(<SheetBoard title="Study" kind="competition_sheet" size="A4" orientation="landscape" sections={[{ id: "plans", image: { src: "/model.png", label: "Overhead model view with roof hidden" } }]} />);
  expect(screen.getByRole("heading", { name: "Overhead model view" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Architectural plans" })).toBeNull();
});

it("derives only actual model display colours and explicit material assignments", () => {
  const built = compileConstruction(benchmarks[0].plan, benchmarks[0].sources);
  if (!built.geometry) throw new Error("Fixture model did not compile");
  const palette = modelSheetContent({ ...built.geometry, elementMaterials: [{ elementId: "wall-1", material: "brick", color: "#b5654a" }] });
  expect(palette.materials).toBe("Model material assignments: brick");
  expect(palette.colours).toContain(built.geometry.materials.walls.toLowerCase());
  expect(palette.annotations).toContain(`${built.geometry.walls.length} walls`);
  expect(palette.annotations).toContain(`${built.geometry.openings.filter(({ kind }) => kind === "door").length} door`);
  if (built.geometry.rooms?.length) expect(palette.spatial_intent).toContain(built.geometry.rooms[0].label);
  const withIntent = { ...built.geometry, design: { typology: "library", composition: "courtyard", intent: "A shaded reading court" } };
  expect(modelSheetContent(withIntent).concept).toBe("Model design intent (proposed): A shaded reading court");
  expect(modelSheetContent({ ...built.geometry, design: { typology: "library", composition: "courtyard" } }).concept)
    .toBe("Model concept (proposed): library · courtyard composition");
  expect(modelSheetContent()).toEqual({});
});

it("updates automatic sheet captions when the canonical model changes", () => {
  const built = compileConstruction(benchmarks[0].plan, benchmarks[0].sources);
  if (!built.geometry) throw new Error("Fixture model did not compile");
  const earlier = modelSheetContent(built.geometry).annotations;
  const revised = modelSheetContent({ ...built.geometry, walls: built.geometry.walls.slice(1), revision: (built.geometry.revision ?? 0) + 1 });
  expect(revised.annotations).toContain(`${built.geometry.walls.length - 1} walls`);
  expect(revised.annotations).not.toBe(earlier);
});

it("uses confirmed facts and lets users edit their title, copy, and image selection", () => {
  const facts: SpecFact[] = [
    { key: "site_context", label: "Site context", value: "Existing library courtyard", unit: null, category: "site", provenance: "confirmed", source: "Project" },
    { key: "prevailing_wind", label: "Prevailing wind", value: "North east", unit: null, category: "climate", provenance: "inferred", source: "Image" },
  ];
  const assets = [
    { id: "base", label: "Site plan", src: "/site-plan.png" },
    { id: "revision", label: "Revised site plan", src: "/revised.png" },
  ];
  render(<SheetStudio kind="site_analysis_sheet" projectTitle="Library" initialSize="A2" initialOrientation="portrait" confirmedFacts={facts} assets={assets} />);
  const board = within(screen.getByRole("article", { name: "Sheet preview" }));
  expect(screen.getByText("A2 · 420 × 594 mm")).toBeTruthy();
  expect(board.getByText("Site context — Existing library courtyard")).toBeTruthy();
  expect(board.queryByText(/North east/)).toBeNull();

  fireEvent.change(screen.getByLabelText("Project title"), { target: { value: "South Library" } });
  fireEvent.change(screen.getByLabelText("Site context"), { target: { value: "Existing south courtyard" } });
  fireEvent.change(screen.getByLabelText("Use a session image"), { target: { value: "base" } });
  expect(board.getByRole("img", { name: "Site plan" }).getAttribute("src")).toBe("/site-plan.png");
  fireEvent.change(screen.getByLabelText("Use a session image"), { target: { value: "revision" } });
  expect(board.getByRole("img", { name: "Revised site plan" }).getAttribute("src")).toBe("/revised.png");

  fireEvent.change(screen.getByLabelText("Sheet type"), { target: { value: "competition_sheet" } });
  fireEvent.change(screen.getByLabelText("Paper size"), { target: { value: "A0" } });
  fireEvent.change(screen.getByLabelText("Orientation"), { target: { value: "portrait" } });
  expect(board.getByRole("heading", { name: "South Library" })).toBeTruthy();
  expect(board.getByText("Existing south courtyard")).toBeTruthy();
  expect(screen.getByText("A0 · 841 × 1189 mm")).toBeTruthy();

  fireEvent.change(screen.getByLabelText("Edit section"), { target: { value: "site_context" } });
  fireEvent.click(screen.getByRole("button", { name: "Remove image" }));
  expect(board.queryByRole("img")).toBeNull();
});

it("restores saved sheet settings, section text and session image references", () => {
  const saved = SheetDraft.parse(JSON.parse(JSON.stringify({ kind: "competition_sheet", size: "A1", orientation: "portrait", title: "Library jury",
    sections: { concept: { text: "A courtyard reading room" }, plans: { assetId: "plan-1" } } })));
  render(<SheetStudio projectTitle="Original" initialDraft={saved} assets={[{ id: "plan-1", label: "Plan", src: "/plan.png" }]} />);
  expect(screen.getByLabelText("Project title")).toHaveProperty("value", "Library jury");
  expect(screen.getByLabelText("Paper size")).toHaveProperty("value", "A1");
  const board = within(screen.getByRole("article", { name: "Sheet preview" }));
  expect(board.getByText("A courtyard reading room")).toBeTruthy();
  expect(board.getByRole("img", { name: "Plan" }).getAttribute("src")).toBe("/plan.png");
  expect(SheetDraft.safeParse({ size: "A9" }).success).toBe(false);
});
