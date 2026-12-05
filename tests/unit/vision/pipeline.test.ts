import { describe, expect, it, vi } from "vitest";
import * as inspection from "@/lib/architecture/inspect";
import { ArchitecturalToolContext, ARCHITECTURAL_TOOL_DECLARATIONS, executeArchitecturalTool } from "@/lib/vision/tools";
import { materialColour } from "@/lib/model/materials";
import { compileAndInspectConstruction, deriveKnowledgeContext, runArchitecturalPipeline } from "@/lib/vision/pipeline";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { SketchModel } from "@/lib/vision/schemas";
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
