import { describe, expect, it, vi } from "vitest";
import * as inspection from "@/lib/architecture/inspect";
import { ArchitecturalToolContext, ARCHITECTURAL_TOOL_DECLARATIONS, chatToolDeclarations, executeArchitecturalTool } from "@/lib/vision/tools";
import { materialColour } from "@/lib/model/materials";
import { compileAndInspectConstruction, deriveKnowledgeContext, runArchitecturalPipeline } from "@/lib/vision/pipeline";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { SketchModel } from "@/lib/vision/schemas";
import { SpatialProgram } from "@/lib/vision/spatial-program";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";

const basePlan = (): ConstructionPlan => ConstructionPlan.parse({
  title: "Station Canopy Pavilion",
  references: [],
  strategy: {
    typology: "transit pavilion",
    composition: "linear",
    primary: "Hall",
    assemblies: [
      { name: "Hall", role: "primary-mass", method: "perimeter-walls" },
      { name: "Canopy", role: "roof-system", method: "repetition" },
    ],
  },
  design: {
    intent: "Long-span public concourse pavilion with modular trussed canopy bays.",
    confirmed: [],
    missing: [],
    styles: ["contemporary"],
    principles: ["proportion"],
    roofStrategy: "Cantilevered truss canopy over concourse.",
    materialStrategy: "Stone base with metal roof structure.",
  },
  levels: [{
    name: "Concourse",
    height: 4.5,
    perimeter: [
      { at: [0, 0], thickness: 0.3, openings: [{ kind: "door", offset: 4.8, width: 2.4, height: 3, sill: 0, assembly: "glazed" }] },
      { at: [12, 0], thickness: 0.3, openings: [{ kind: "window", offset: 3, width: 4, height: 2.2, sill: 1 }] },
      { at: [12, 8], thickness: 0.3 },
      { at: [0, 8], thickness: 0.3 },
    ],
    slabThickness: 0.3,
  }],
  roof: { kind: "none", pitchDeg: 0 },
  materials: { floor: "#d8d2c6", walls: "#ebe6dc", ceiling: "#f4f1ea", roof: "#4c535c" },
  assumptions: [],
});

describe("architectural tool registry and bounded reasoning pipeline", () => {
  it("exposes valid Gemini function declarations for all architectural tools", () => {
    expect(ARCHITECTURAL_TOOL_DECLARATIONS.length).toBeGreaterThanOrEqual(14);
    for (const decl of ARCHITECTURAL_TOOL_DECLARATIONS) {
      expect(decl.name).toBeTruthy();
      expect(decl.description).toBeTruthy();
      expect(decl.parametersJsonSchema).toBeTruthy();
    }
    const planSchema = ARCHITECTURAL_TOOL_DECLARATIONS.find((decl) => decl.name === "create_architectural_program")?.parametersJsonSchema as {
      properties?: { plan?: { properties?: Record<string, unknown> } };
    };
    expect(planSchema.properties?.plan?.properties).toHaveProperty("levels");
    expect(planSchema.properties?.plan?.properties).toHaveProperty("programs");
    const spatialSchema = ARCHITECTURAL_TOOL_DECLARATIONS.find((decl) => decl.name === "create_spatial_program")?.parametersJsonSchema as {
      properties?: { program?: { properties?: Record<string, unknown> } };
    };
    expect(spatialSchema.properties?.program?.properties).toHaveProperty("spaces");
    const executeSchema = ARCHITECTURAL_TOOL_DECLARATIONS.find((decl) => decl.name === "execute_construction_program")?.parametersJsonSchema as {
      properties?: Record<string, unknown>;
    };
    expect(executeSchema.properties ?? {}).not.toHaveProperty("plan");
  });

  it("derives bounded knowledge & precedent context", () => {
    const ctx = deriveKnowledgeContext({
      text: "branching airport terminal truss canopy with daylighting atrium",
      styles: ["contemporary"],
    });
    expect(ctx.knowledge.concepts.length).toBeGreaterThan(0);
    expect(ctx.knowledgeDigest).toBeTruthy();
    expect(ctx.precedents.length).toBeGreaterThan(0);
    expect(ctx.precedentDigest).toBeTruthy();
  });

  it("appends storeys before compiling and exposes only the tools needed at each stage", () => {
    const ctx: ArchitecturalToolContext = { sourceCount: 0 };
    const declarations = () => chatToolDeclarations(ctx, true);
    const toolNames = () => declarations().map(({ name }) => name);
    expect(toolNames()).toContain("create_spatial_program");
    expect(toolNames()).not.toContain("create_architectural_program");
    const program = SpatialProgram.parse({ typology: "Studio", intent: "Two floors", siteContext: "Urban infill",
      spaces: [0, 1].map((level) => ({ id: `studio-${level}`, name: `Studio ${level}`, category: level ? "program" : "arrival",
        zone: "public", level, targetAreaM2: 70, daylight: "filtered", acoustics: "buffered" })),
      circulation: { primarySpine: "Entrance", verticalCores: ["Stair"], entrances: ["Front door"] },
      hierarchy: { level1Site: "Street", level2Massing: "Stacked", level3Structure: "Frame", level4Envelope: "Walls", level5Detailing: "Finish" } });
    expect(executeArchitecturalTool("create_spatial_program", { program }, ctx).ok).toBe(true);
    const primary = declarations().find(({ name }) => name === "create_architectural_program");
    const full = ARCHITECTURAL_TOOL_DECLARATIONS.find(({ name }) => name === "create_architectural_program");
    expect(JSON.stringify(primary).length).toBeLessThan(JSON.stringify(full).length / 2);
    const [ground] = basePlan().levels;
    expect(executeArchitecturalTool("create_architectural_program", { plan: basePlan() }, ctx).ok).toBe(true);
    expect(toolNames()).toContain("stage_construction_storey");
    expect(toolNames()).toContain("explore_architectural_concepts");
    const upper = { ...ground, name: "Upper studio", rooms: [{ spaceId: "studio-1", label: "Upper studio", outline: ground.perimeter.map(({ at }) => at) }] };
    expect(executeArchitecturalTool("stage_construction_storey", { index: 2, storey: upper }, ctx).ok).toBe(false);
    expect(ctx.plan?.levels).toEqual([ground]);
    const arrivalStairs = [{ name: "Main stair", path: [[1, 4], [4, 4]], width: 1.2 }];
    expect(executeArchitecturalTool("stage_construction_storey", { index: 0, storey: ground, arrivalStairs }, ctx).ok).toBe(false);
    const outdoorAreas = [{ spaceId: "reading-terrace", label: "Reading terrace", outline: [[8, 0], [12, 0], [12, 4], [8, 4]] }];
    expect(executeArchitecturalTool("stage_construction_storey", { index: 1, storey: upper, arrivalStairs, outdoorAreas }, ctx).ok).toBe(true);
    expect(ctx.plan?.stairs).toEqual([{ ...arrivalStairs[0], from: 0 }]);
    expect(ctx.plan?.siteAreas).toEqual([{ ...outdoorAreas[0], level: 1 }]);
    expect(executeArchitecturalTool("stage_construction_storey", { index: 1, storey: upper }, ctx).ok).toBe(true);
    expect(ctx.plan?.stairs).toHaveLength(1);
    expect(ctx.plan?.siteAreas).toHaveLength(1);
    expect(executeArchitecturalTool("stage_construction_storey", { index: 1, storey: upper, arrivalStairs: [], outdoorAreas: [] }, ctx).ok).toBe(true);
    expect(ctx.plan?.levels[0]).toEqual(ground);
    expect(executeArchitecturalTool("execute_construction_program", {}, ctx).ok).toBe(true);
    expect(ctx.model?.rooms).toEqual([expect.objectContaining({ programSpaceId: "studio-1", levelId: "level-2" })]);
    expect(ctx.model?.walls[0]).toMatchObject({ id: "level-1-wall-1", a: ground.perimeter[0].at });
    expect(toolNames()).toContain("apply_targeted_correction");
    expect(toolNames()).not.toContain("execute_construction_program");
    expect(toolNames()).not.toContain("create_reusable_assembly");
    ctx.stage = "planning";
    expect(toolNames()).toContain("apply_architectural_operation");
    expect(executeArchitecturalTool("apply_architectural_operation", { operation: { kind: "add_stair", id: "bad" } }, ctx))
      .toMatchObject({ ok: false, error: expect.stringContaining("upperSlabId") });
    expect(executeArchitecturalTool("list_available_components", { category: "opening", needsCustomDefinition: true }, ctx).ok).toBe(true);
    expect(toolNames()).toContain("create_reusable_assembly");
    expect(toolNames()).toContain("place_rakuraku_window");
    expect(toolNames()).not.toContain("place_taj_dome_assembly");
  });

  it("adds a native stair from the planning route without replacing the model", () => {
    const plan = basePlan();
    const ground = plan.levels[0];
    const ctx: ArchitecturalToolContext = { sourceCount: 0, plan: { ...plan,
      levels: [ground, { ...ground, name: "Upper hall", voids: [[[3, 2], [6, 2], [6, 5], [3, 5]]] }] } };
    expect(executeArchitecturalTool("execute_construction_program", {}, ctx).ok).toBe(true);
    const model = ctx.model!;
    const slab = model.slabs!.find((item) => item.levelId === "level-2" && !item.role)!;
    ctx.stage = "planning";
    const operation = { kind: "add_stair", id: "new-stair", name: "Main stair", fromLevelId: "level-1", upperSlabId: slab.id,
      path: [[1, 3], [4, 3]], width: 1.2 };
    expect(executeArchitecturalTool("apply_architectural_operation", { operation: { ...operation, path: [[1, 3], [7, 3]] } }, ctx).ok).toBe(false);
    expect(ctx.model).toBe(model);
    expect(executeArchitecturalTool("apply_architectural_operation", { operation }, ctx)).toMatchObject({ ok: true });
    expect(ctx.model?.stairs).toContainEqual(expect.objectContaining({ id: "new-stair", fromLevelId: "level-1", toLevelId: "level-2" }));
    expect(ctx.model?.walls).toEqual(model.walls);
    expect(ctx.model?.slabs).toEqual(model.slabs);
  });

  it("executes the full multi-step tool loop: knowledge -> precedent -> assembly -> program -> compile -> inspect -> repair", async () => {
    const reference = SketchModel.parse(trace.model);
    const context: ArchitecturalToolContext = {
      sourceCount: 0,
      reference,
      aspect: trace.aspect,
      facts: [],
    };
    const plan = basePlan();

    const result = await runArchitecturalPipeline({
      prompt: "Build a modular canopy concourse and inspect it.",
      context,
      maxTurns: 5,
      runner: [
        { name: "inspect_reference", args: {} },
        { name: "retrieve_architectural_knowledge", args: { query: "truss canopy daylighting" } },
        { name: "retrieve_reference_intelligence", args: { query: "airport terminal concourse" } },
        { name: "retrieve_precedents", args: { query: "airport terminal", styles: ["contemporary"] } },
        {
          name: "create_spatial_program",
          args: {
            program: {
              typology: "transit pavilion",
              intent: "Modular concourse hall.",
              siteContext: "Open transit plaza.",
              spaces: [
                { id: "concourse", name: "Concourse", category: "arrival", zone: "public", level: 0, targetAreaM2: 90, daylight: "high", acoustics: "open", entry: true, provenance: "proposed" },
              ],
              circulation: { primarySpine: "Main hall", verticalCores: [], entrances: ["concourse"] },
              hierarchy: {
                level1Site: "Plaza", level2Massing: "Single hall", level3Structure: "Truss canopy",
                level4Envelope: "Glazed entry", level5Detailing: "Steel trusses",
              },
            },
          },
        },
        { name: "create_architectural_program", args: { plan } },
        {
          name: "create_reusable_assembly",
          args: {
            definition: {
              key: "trussbay",
              label: "Truss Bay",
              role: "roof-system",
              variables: [{ name: "span", initial: 12, min: 4, max: 30 }],
              forms: [{
                key: "beam",
                form: {
                  kind: "sweep",
                  role: "truss",
                  label: "Roof Truss",
                  curve: "polyline",
                  points: [[0, 0], [0, 8]],
                  width: 0.35,
                  height: 0.55,
                },
                bindings: [{ field: "width", expr: "span * 0.03" }],
              }],
            },
          },
        },
        { name: "execute_construction_program", args: {} },
        { name: "inspect_spatial_program", args: {} },
        { name: "inspect_geometry", args: {} },
        { name: "inspect_spatial_relationships", args: {} },
        { name: "inspect_model_dimensions", args: {} },
        { name: "inspect_component_relationships", args: {} },
        { name: "validate_geometry", args: {} },
        { name: "capture_model_viewpoints", args: {} },
        { name: "compare_model_against_reference", args: {} },
        {
          name: "apply_targeted_correction",
          args: { operations: [{ kind: "set_surface_material", surface: "roof", material: "copper" }] },
        },
      ],
    });

    expect(result.toolLog.every((entry) => entry.ok)).toBe(true);
    expect(result.geometry).not.toBeNull();
    expect(result.inspection?.ok).toBe(true);
    expect(result.geometry?.materials.roof).toBe(materialColour("copper"));
  });

  it("compileAndInspectConstruction validates and returns non-error inspection without mutating explicit facade choices", () => {
    const plan = basePlan();
    plan.design!.facade = { cornice: "band" };
    const out = compileAndInspectConstruction(plan, 0, []);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.inspection.ok).toBe(true);
    expect(out.geometry.facade?.cornice).toBe("band");
  });

  it("refuses unknown tools cleanly", () => {
    const res = executeArchitecturalTool("nonexistent_tool", {}, { sourceCount: 0 });
    expect(res.ok).toBe(false);
  });

  it("keeps the compiled plan and subsequent edits when another plan is staged", () => {
    const ctx: ArchitecturalToolContext = { sourceCount: 0 };
    const original = basePlan();
    expect(executeArchitecturalTool("execute_construction_program", { plan: original }, ctx).ok).toBe(true);
    expect(executeArchitecturalTool("apply_targeted_correction", {
      operations: [{ kind: "set_surface_material", surface: "roof", material: "copper" }],
    }, ctx).ok).toBe(true);
    expect(executeArchitecturalTool("create_architectural_program", { plan: { ...original, title: "Uncompiled alternative" } }, ctx).ok).toBe(true);
    expect(ctx.plan?.title).toBe("Uncompiled alternative");
    expect(ctx.compiledPlan?.title).toBe("Station Canopy Pavilion");
    expect(ctx.editsSinceCompilation).toMatchObject([{ kind: "set_surface_material", surface: "roof", material: "copper" }]);
  });

  it("does not publish a compiled model when inspection fails", () => {
    const ctx: ArchitecturalToolContext = { sourceCount: 0 };
    const failure = vi.spyOn(inspection, "inspectModel").mockImplementationOnce(() => { throw new Error("inspection failed"); });
    try {
      expect(() => executeArchitecturalTool("execute_construction_program", { plan: basePlan() }, ctx)).toThrow("inspection failed");
      expect(ctx.model).toBeUndefined();
      expect(ctx.compiledPlan).toBeUndefined();
    } finally { failure.mockRestore(); }
  });
});
