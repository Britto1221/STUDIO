import { describe, expect, it, vi } from "vitest";
import { runChatOrchestrator } from "@/lib/chat/orchestrator";
import { AiError } from "@/lib/gemini/policy";
import { compileConstruction } from "@/lib/vision/construction";
import { executeArchitecturalTool, type ArchitecturalToolContext } from "@/lib/vision/tools";
import { convertGeometry } from "@/lib/geometry/units";
import { benchmarks } from "../../fixtures/architecture/benchmarks";

function fixtureModel() {
  const result = compileConstruction(benchmarks[0].plan, benchmarks[0].sources);
  if (!result.geometry) throw new Error(result.issues.join("; "));
  return result.geometry;
}

describe("Chat Orchestrator & Tool Dispatch", () => {
  it("exports a vector perspective of the model without a provider call", async () => {
    const provider = vi.fn();
    const result = await runChatOrchestrator({ message: "Export the vector perspective", activeGeometry: fixtureModel(), geminiSynthesis: provider });
    expect(provider).not.toHaveBeenCalled();
    expect(result.blocks).toContainEqual(expect.objectContaining({ sketchUrl: expect.stringMatching(/^data:image\/svg\+xml;base64,/) }));
  });

  it("captures the saved exterior from three viewpoints without a provider call", async () => {
    const provider = vi.fn();
    const result = await runChatOrchestrator({ message: "Capture exterior views", activeGeometry: fixtureModel(), geminiSynthesis: provider });
    expect(provider).not.toHaveBeenCalled();
    expect(result.blocks).toHaveLength(3);
    expect(result.blocks).toContainEqual(expect.objectContaining({ thumbnailUrl: expect.stringMatching(/^data:image\/png;base64,/) }));
  });

  it("renders an exact saved-model viewpoint without inference or a new revision", async () => {
    const provider = vi.fn();
    const model = fixtureModel();
    const result = await runChatOrchestrator({ message: "Render the front elevation", activeGeometry: model, geminiSynthesis: provider });
    expect(provider).not.toHaveBeenCalled();
    expect(result.createdGeometry).toBeUndefined();
    expect(result.blocks).toEqual([expect.objectContaining({ title: "Front elevation (front)", geometry: model, previewOnly: true })]);
  });

  it("captures four unique elevations from one unchanged revision locally", async () => {
    const model = fixtureModel(), before = structuredClone(model), provider = vi.fn();
    const result = await runChatOrchestrator({ message: "Show all four sides", activeGeometry: model, geminiSynthesis: provider });
    expect(provider).not.toHaveBeenCalled();
    expect(result.blocks).toHaveLength(4);
    for (const [i, view] of ["front","rear","left","right"].entries()) {
      expect(result.blocks[i]).toMatchObject({ title: expect.stringContaining("(" + view + ")"), geometry: before, previewOnly: true });
    }
    expect(model).toEqual(before);
  });

  it("does not interpret descriptive mentions as offline edit commands", async () => {
    const result = await runChatOrchestrator({ message: "Should this roof be gable or flat?", activeGeometry: fixtureModel() });
    expect(result.createdGeometry).toBeUndefined();
  });

  it("routes a façade-only material request without recolouring all walls", async () => {
    const provider = vi.fn().mockResolvedValue({ replyText: "Which façade?", usedTools: [] });
    const result = await runChatOrchestrator({ message: "Change the façade to sandstone", activeGeometry: fixtureModel(), geminiSynthesis: provider });
    expect(provider).toHaveBeenCalledOnce();
    expect(result.createdGeometry).toBeUndefined();
  });
  it("selects the pinned Red Fort builder without invoking the provider", async () => {
    const provider = vi.fn();
    const result = await runChatOrchestrator({ message: "Build me the Red Fort", geminiSynthesis: provider });
    expect(provider).not.toHaveBeenCalled();
    expect(result.createdMonument?.id).toBe("red-fort");
    expect(result.blocks[0]).toMatchObject({ type: "artifact_monument", monumentId: "red-fort" });
  });
  it("respects direct text-only instructions without emitting GenUI blocks", async () => {
    const res = await runChatOrchestrator({
      message: "Calculate staircase with floor height 3200 mm. Give me the text alone.",
    });
    expect(res.blocks).toEqual([]);
    expect(res.toolCalls.some((t) => t.name === "calc.staircase" && t.status === "ok")).toBe(true);
    expect(res.replyText).toContain("risers");
  });

  it("emits an interactive calculator GenUI block for valid architectural measurements", async () => {
    const res = await runChatOrchestrator({
      message: "Calculate staircase for floor height 3200 mm and tread 280 mm",
    });
    const calc = res.blocks.find((b) => b.type === "calculator");
    expect(calc).toBeDefined();
    expect(calc?.type === "calculator" && calc.slug).toBe("staircase");
    expect(calc?.type === "calculator" && calc.outcome.ok).toBe(true);
    if (calc?.type === "calculator" && calc.outcome.ok) {
      expect(calc.outcome.diagram).toContain("<svg");
    }
  });

  it("emits structured error_recovery blocks instead of throwing on invalid inputs", async () => {
    const res = await runChatOrchestrator({
      message: "Calculate staircase with rise -500 mm",
    });
    expect(res.errorCode).toBe("invalid_calculator_input");
    const recovery = res.blocks.find((b) => b.type === "error_recovery");
    expect(recovery).toBeDefined();
    if (recovery?.type === "error_recovery") {
      expect(recovery.suggestions.length).toBeGreaterThan(0);
    }
  });

  it("asks for essential inputs instead of calculating with a sample project", async () => {
    const res = await runChatOrchestrator({ message: "Calculate my staircase" });
    expect(res.errorCode).toBe("missing_calculator_input");
    expect(res.replyText).toContain("rise");
    expect(res.toolCalls).toEqual([]);
  });

  it("does not claim to analyse an attachment that chat cannot read", async () => {
    const res = await runChatOrchestrator({
      message: "Analyse this drawing", attachments: [{ id: "img", name: "plan.png", mime: "image/png", kind: "image" }],
    });
    expect(res.errorCode).toBe("attachments_unavailable");
  });

  it("passes image requests to synthesis instead of treating image labels as calculator inputs", async () => {
    const geminiSynthesis = vi.fn().mockResolvedValue({ replyText: "Image reviewed.", usedTools: [] });
    const res = await runChatOrchestrator({
      message: "Calculate the stair shown", attachments: [{ id: "img", name: "plan.png", mime: "image/png", kind: "image" }], geminiSynthesis,
    });
    expect(geminiSynthesis).toHaveBeenCalledOnce();
    expect(res.replyText).toBe("Image reviewed.");
    expect(geminiSynthesis.mock.calls[0][0].toolContext.sourceCount).toBe(1);
  });

  it("converts an explicitly measured length to millimetres before scaling", async () => {
    const res = await runChatOrchestrator({ message: "18.35 m at 1:150 scale?" });
    const calc = res.blocks.find((block) => block.type === "calculator");
    expect(calc?.type === "calculator" && calc.inputs.length).toBe(18350);
    expect(calc?.type === "calculator" && calc.outcome.ok && calc.outcome.summary).toContain("122.33 mm");
  });

  it("synthesizes a 3D architectural model with a real static axonometric SVG thumbnail and edits it conversationally", async () => {
    const created = await runChatOrchestrator({
      message: "Design a single-storey courtyard gallery pavilion with perimeter colonnade",
      geminiSynthesis: async ({ toolContext }) => {
        toolContext.model = fixtureModel();
        return { replyText: "Model compiled.", usedTools: [{ name: "compile_and_inspect", status: "ok", summary: "compiled fixture" }] };
      },
    });
    expect(created.createdGeometry).toBeDefined();
    expect(created.thumbnailUrl).toMatch(/^data:image\/svg\+xml/);
    const card = created.blocks.find((b) => b.type === "artifact_3d");
    expect(card).toBeDefined();
    if (card?.type === "artifact_3d") {
      expect(card.stats.walls).toBeGreaterThanOrEqual(4);
      expect(card.thumbnailUrl).toMatch(/^data:image\/svg\+xml/);
    }

    const edited = await runChatOrchestrator({
      message: "Change the wall material to sandstone",
      activeGeometry: created.createdGeometry,
      activeArtifactTitle: created.createdTitle,
    });
    expect(edited.createdGeometry).toBeDefined();
    expect(edited.createdGeometry?.materials?.walls).not.toBe(created.createdGeometry?.materials?.walls);
    const floorEdit = await runChatOrchestrator({
      message: "Change the floor finish to polished concrete",
      activeGeometry: edited.createdGeometry,
    });
    expect(floorEdit.createdOperations).toEqual([{ kind: "set_surface_material", surface: "floor", material: "polished-concrete" }]);
    expect(floorEdit.createdGeometry?.surfaceMaterials).toMatchObject({ floor: "polished-concrete", walls: "sandstone" });
    expect(floorEdit.createdGeometry?.walls).toEqual(edited.createdGeometry?.walls);
  });

  it("routes a school brief that mentions circulation and stairs to architectural synthesis", async () => {
    const geminiSynthesis = vi.fn().mockResolvedValue({ replyText: "A courtyard separates the teaching wings.", usedTools: [] });
    const response = await runChatOrchestrator({
      message: "Design a primary school with two stairs, ramp access and a shaded courtyard.",
      geminiSynthesis,
    });
    expect(geminiSynthesis).toHaveBeenCalledOnce();
    expect(response.replyText).toContain("teaching wings");
  });

  it("retains the program actually used to produce the model and its reference context", async () => {
    const created = await runChatOrchestrator({
      message: "Design a station building",
      geminiSynthesis: async ({ toolContext }) => {
        const ctx = { ...toolContext, sourceCount: 1 };
        expect(executeArchitecturalTool("execute_construction_program", { plan: benchmarks[0].plan }, ctx).ok).toBe(true);
        Object.assign(toolContext, ctx);
        return { replyText: "Model compiled.", usedTools: [] };
      },
    });
    expect(created.createdSource?.constructionPlan.title).toBe(benchmarks[0].plan.title);
    expect(created.createdSource?.subsequentOperations).toEqual([]);
    expect(created.createdSource?.inspection).toBeDefined();
    expect(created.replyText).toContain("not a structural or building-code certification");
  });

  it("makes the saved spatial program available to the active-model inspection tools", async () => {
    const program = {
      typology: "library", intent: "Reading room", siteContext: "Urban site",
      spaces: [{ id: "reading", name: "Reading room", category: "program" as const, zone: "public" as const,
        level: 0, targetAreaM2: 30, daylight: "filtered" as const, acoustics: "buffered" as const, provenance: "confirmed" as const }],
      circulation: { primarySpine: "Entry", verticalCores: [], entrances: ["Entry"] },
      hierarchy: { level1Site: "Site", level2Massing: "Mass", level3Structure: "Frame", level4Envelope: "Walls", level5Detailing: "Furniture" },
    };
    await runChatOrchestrator({ message: "Review the spatial program", activeGeometry: fixtureModel(), activeSpatialProgram: program,
      geminiSynthesis: async ({ toolContext }) => {
        expect(toolContext.spatialProgram).toEqual(program);
        expect(toolContext.spatialProgram).not.toBe(program);
        expect(executeArchitecturalTool("inspect_spatial_program", {}, toolContext).ok).toBe(true);
        return { replyText: "Reviewed.", usedTools: [] };
      } });
  });

  it("makes a saved construction program available for read-only assembly inspection", async () => {
    const plan = structuredClone(benchmarks[0].plan);
    plan.programs = { definitions: [{ key: "custom", label: "Custom frame", forms: [] }], instances: [] };
    await runChatOrchestrator({ message: "Inspect the custom assembly", activeGeometry: fixtureModel(), activeConstructionPlan: plan,
      geminiSynthesis: async ({ toolContext }) => {
        expect(toolContext.savedPlan).toEqual(plan);
        expect(toolContext.savedPlan).not.toBe(plan);
        expect(executeArchitecturalTool("inspect_reusable_assemblies", { key: "custom" }, toolContext)).toMatchObject({ ok: true, data: { definition: { key: "custom" } } });
        return { replyText: "Reviewed.", usedTools: [] };
      } });
  });

  it("reports model floor area in square metres without roofs or courtyard voids", async () => {
    const fixture = fixtureModel();
    const slab = fixture.slabs![0];
    const model = { ...fixture, slabs: [
      { ...slab, outline: [[0, 0], [10, 0], [10, 10], [0, 10]] as [number, number][], holes: [[[1, 1], [9, 1], [9, 9], [1, 9]] as [number, number][]] },
      { ...slab, id: "roof-test", role: "roof" as const },
    ] };
    const response = await runChatOrchestrator({ message: "Create a building", geminiSynthesis: async ({ toolContext }) => {
      toolContext.model = convertGeometry(model, "mm");
      return { replyText: "Created", usedTools: [] };
    } });
    const card = response.blocks.find((block) => block.type === "artifact_3d");
    expect(card?.type === "artifact_3d" && card.stats.floorAreaSqm).toBe(36);
  });

  it("inspects locked geometry vs draft elements cleanly", async () => {
    const model = fixtureModel();
    const withConfirmed = {
      ...model,
      walls: model.walls.map((w, idx) => (idx === 0 ? { ...w, provenance: "confirmed" as const } : w)),
    };
    const res = await runChatOrchestrator({
      message: "Check protected geometry and locked elements",
      activeGeometry: withConfirmed,
    });
    const protection = res.blocks.find((b) => b.type === "geometry_protection");
    expect(protection).toBeDefined();
    if (protection?.type === "geometry_protection") {
      expect(protection.preservedCount).toBeGreaterThanOrEqual(1);
    }
  });

  it("keeps validated geometry from an interrupted turn and reports it as a draft", async () => {
    const model = fixtureModel();
    const result = await runChatOrchestrator({ message: "Develop an editable community hall", geminiSynthesis: async ({ toolContext }) => {
      toolContext.model = model;
      return { replyText: "The hall is finished.", usedTools: [{ name: "execute_construction_program", status: "ok", summary: "Compiled" }],
        interruption: new AiError("timeout", "The generation deadline elapsed.") };
    } });
    expect(result).toMatchObject({ createdGeometry: model, architecturalStatus: "incomplete_draft", errorCode: "timeout" });
    expect(result.replyText).toContain("Saved an incomplete architectural draft");
    expect(result.replyText).not.toContain("The hall is finished.");
    expect(result.toolCalls).toContainEqual({ name: "execute_construction_program", status: "ok", summary: "Compiled" });
  });

  it("does not invent a model or unrelated comparison when generation is unavailable", async () => {
    const model = await runChatOrchestrator({ message: "Design a football stadium" });
    expect(model.createdGeometry).toBeUndefined();
    expect(model.errorCode).toBe("model_generation_unavailable");
    const comparison = await runChatOrchestrator({ message: "Compare two museums" });
    expect(comparison.blocks).toEqual([]);
    expect(comparison.errorCode).toBe("capability_unavailable");
  });

  it("retrieves architectural reference intelligence and BIM hierarchy guidance", async () => {
    const res = await runChatOrchestrator({
      message: "Show IFC spatial hierarchy and precedent references for a civic museum",
    });
    const doc = res.blocks.find((b) => b.type === "document");
    expect(doc).toBeDefined();
    expect(res.toolCalls.some((t) => t.name === "retrieve_reference_intelligence" && t.status === "ok")).toBe(true);
  });

  it("routes open-ended school design briefs and complex active-model edits to Gemini synthesis", async () => {
    const openBrief = vi.fn().mockResolvedValue({ replyText: "Let's develop two courtyard school concepts.", usedTools: [] });
    const res1 = await runChatOrchestrator({
      message: "I need to design a school and have no ideas. Help me develop one.",
      geminiSynthesis: openBrief,
    });
    expect(openBrief).toHaveBeenCalledOnce();
    expect(res1.replyText).toContain("courtyard school");

    const model = fixtureModel();
    const editSynthesis = vi.fn().mockImplementation(async ({ toolContext }) => {
      const outcome = executeArchitecturalTool("apply_targeted_correction", {
        operations: [{ kind: "set_surface_material", surface: "roof", material: "copper" }],
      }, toolContext);
      expect(outcome.ok).toBe(true);
      return { replyText: "Updated roof finish to copper.", usedTools: [{ name: "apply_targeted_correction", status: "ok", summary: "roof updated" }] };
    });
    const res2 = await runChatOrchestrator({
      message: "Make the walls sandstone and add a shaded courtyard pergola with seating",
      activeGeometry: model,
      geminiSynthesis: editSynthesis,
    });
    expect(editSynthesis).toHaveBeenCalledOnce();
    expect(res2.createdOperations).toEqual([{ kind: "set_surface_material", surface: "roof", material: "copper" }]);
    expect(res2.createdInspection).toBeDefined();
  });

  it("discovers available components and preserves source assembly material/assembly lineage", () => {
    const ctx: ArchitecturalToolContext = { sourceCount: 0 };
    const catalog = executeArchitecturalTool("list_available_components", { category: "all" }, ctx);
    expect(catalog.ok).toBe(true);
    if (catalog.ok) {
      expect((catalog.data.components as { type: string }[]).some((c) => c.type === "seating")).toBe(true);
      expect((catalog.data.sourceBuilders as { id: string }[]).some((b) => b.id === "rakuraku-handrail")).toBe(true);
    }

    ctx.model = fixtureModel();
    ctx.compiledPlan = structuredClone(benchmarks[0].plan);
    const placed = executeArchitecturalTool("place_rakuraku_handrail", {
      id: "guard-1", center: [0, 0], base: 0, rotation: 0, length: 3, railHeight: 1.05, railDiameter: 0.04, postPitch: 1, midRails: 1, toeboard: false,
    }, ctx);
    expect(placed.ok).toBe(true);
    expect(ctx.editsSinceCompilation?.some((op) => op.kind === "add_assembly")).toBe(true);
    expect(ctx.editsSinceCompilation?.some((op) => op.kind === "set_element_material")).toBe(true);
  });

  it("discovers and stages reusable custom assemblies saved in prior models across sessions", async () => {
    const savedDef = {
      key: "shadefin",
      label: "Shading Fin",
      role: "envelope" as const,
      variables: [{ name: "depth", initial: 0.8, min: 0.2, max: 3 }],
      forms: [{
        key: "blade",
        form: { kind: "extrude" as const, role: "screen", label: "Fin Blade", outline: [[-0.1, 0], [0.1, 0], [0.1, 0.8], [-0.1, 0.8]] as [number, number][], height: 3 },
      }],
    };
    await runChatOrchestrator({
      message: "Design a new library reusing my shading fin assembly",
      savedDefinitions: [savedDef],
      geminiSynthesis: async ({ toolContext }) => {
        const listed = executeArchitecturalTool("inspect_reusable_assemblies", {}, toolContext);
        expect(listed).toMatchObject({ ok: true, data: { definitions: [{ key: "shadefin" }] } });
        const staged = executeArchitecturalTool("inspect_reusable_assemblies", { key: "shadefin", stage: true }, toolContext);
        expect(staged).toMatchObject({ ok: true, data: { staged: true, definition: { key: "shadefin" } } });
        expect(toolContext.pendingDefinitions).toHaveLength(1);
        return { replyText: "Reused shading fin.", usedTools: [] };
      },
    });
  });

  it("preserves AiError codes and emits an error_recovery block when provider calls hit limits", async () => {
    const res = await runChatOrchestrator({
      message: "Design a contemporary school campus",
      geminiSynthesis: async () => {
        throw new AiError("rate_limited", "The provider asked Studio to retry later.", 30);
      },
    });
    expect(res.errorCode).toBe("rate_limited");
    expect(res.createdGeometry).toBeUndefined();
    expect(res.blocks[0]).toMatchObject({ type: "error_recovery", code: "rate_limited", title: "AI request paused" });
  });
});
