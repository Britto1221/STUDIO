import { describe, expect, it, vi } from "vitest";
import * as inspection from "@/lib/architecture/inspect";
import { ArchitecturalToolContext, ARCHITECTURAL_TOOL_DECLARATIONS, chatToolDeclarations, executeArchitecturalTool } from "@/lib/vision/tools";
import { materialColour } from "@/lib/model/materials";
import { compileAndInspectConstruction, deriveKnowledgeContext, runArchitecturalPipeline } from "@/lib/vision/pipeline";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { compileConstruction } from "@/lib/vision/construction";
import { uniformStoreyHeightFact } from "@/lib/vision/answers";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { Box3, InstancedMesh } from "three";
import { inspectReferenceCoverage } from "@/lib/vision/reference-coverage";
import { SketchModel } from "@/lib/vision/schemas";
import { SpatialProgram } from "@/lib/vision/spatial-program";
import { modelSketchSvg } from "@/features/vision/sheets/vector-sketch";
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
  it("compiles an attached reference in one call without a spatial program", () => {
    const plan = basePlan();
    const ctx: ArchitecturalToolContext = {
      sourceCount: 1, referenceBuild: true, facts: [uniformStoreyHeightFact("Each floor is 10 feet high.")!],
    };
    expect(chatToolDeclarations(ctx, true).map(({ name }) => name)).toEqual(["build_reference_model"]);
    const ground = plan.levels[0];
    for (const edge of ground.perimeter) delete edge.openings;
    ground.perimeter[0].windowRun = { count: 3, offset: 1, spacing: 3, width: 1.6, height: 1.2, sill: 0.9,
      paneGrid: { columns: 3, rows: 1 }, visibleIn: [0] };
    ground.perimeter[2].openEdge = true;
    const upper = { ...structuredClone(ground), name: "Upper", visibleIn: [0] };
    const result = executeArchitecturalTool("build_reference_model", { plan: {
      ...plan, references: [{ source: 0, role: "geometry", side: null, note: "Elevated oblique view" }],
      levels: [ground, upper], stairs: [{ name: "Exterior stair", from: 0, width: 1.4, path: [[3, 14], [3, 8]], visibleIn: [0] }],
      roof: { kind: "flat", pitchDeg: 0, visibleIn: [0], voids: [[[4, 3], [8, 3], [8, 6], [4, 6]]] },
      referenceFeatures: [{ source: 0, label: "Upper divided windows", kind: "window", level: 1, minimum: 3 }],
    } }, ctx);
    expect(result.ok, result.ok ? undefined : result.error).toBe(true);
    expect(ctx.model?.levels?.map(({ height, base }) => [height, base])).toEqual([[3.048, 0], [3.048, 3.048]]);
    expect(ctx.model?.walls.map(({ id }) => id)).not.toContain("level-2-wall-3");
    expect(ctx.model?.openings).toHaveLength(6);
    expect(ctx.model?.openings[0]?.paneGrid).toEqual({ columns: 3, rows: 1 });
    expect(ctx.model?.stairs).toHaveLength(1);
    const coverage = inspectReferenceCoverage({ ...ctx.compiledPlan!, referenceFeatures: [
      { source: 0, label: "Front glazing", kind: "window", minimum: 3, level: 1, elevation: "front" },
      { source: 0, label: "Rear glazing", kind: "window", minimum: 3, level: 1, elevation: "rear" },
    ] }, ctx.model!);
    expect(coverage?.missing).toEqual([{ label: "Rear glazing", source: 0, required: 3, present: 0 }]);
    expect(ctx.model?.roof.holes).toHaveLength(1);
    expect(ctx.compiledPlan?.referenceIntent).toBe("reconstruction");
    expect(ctx.spatialProgram).toBeUndefined();
    expect(chatToolDeclarations(ctx, true).map(({ name }) => name)).not.toContain("build_reference_model");
  });

  it("recovers a rounded landing and opening in the first reference tool call", () => {
    const plan = basePlan();
    const lower = plan.levels[0];
    lower.perimeter[0].openings![0].offset = 9.605;
    lower.perimeter[0].openings![0].height = 2.2;
    delete lower.perimeter[1].openings;
    lower.perimeter[2].openEdge = true;
    plan.levels.push({ ...structuredClone(lower), name: "Upper" });
    plan.stairs = [{ name: "Entry", from: 0, width: 1.5, path: [[4, 15], [4, 8.07]] }];
    plan.references = [{ source: 0, role: "geometry", side: null, note: "Exterior" }];
    plan.referenceFeatures = [{ source: 0, label: "Entry", kind: "stair" }];
    const ctx: ArchitecturalToolContext = { sourceCount: 1, referenceBuild: true,
      facts: [uniformStoreyHeightFact("Each floor is 10 feet high.")!] };
    const response = executeArchitecturalTool("build_reference_model", { plan }, ctx);
    expect(response.ok, response.ok ? "" : response.error).toBe(true);
    expect(ctx.model?.stairs?.[0].path.at(-1)).toEqual([4,8]);
    expect(ctx.model?.openings[0].offset).toBeCloseTo(9.6);
    expect(ctx.model?.levels?.[1].base).toBe(3.048);
    expect(plan.stairs[0].path[1][1]).toBe(8.07);
  });

  it("retains a rejected proposal for a scoped flight repair and closes the tool after success", () => {
    const plan = basePlan();
    plan.levels[0].perimeter[2].openEdge = true;
    plan.levels.push({ ...structuredClone(plan.levels[0]), name: "Upper",
      voids: [[[3,9],[5,9],[5,12],[3,12]]] });
    plan.stairs = [{ name: "Entry", from: 0, width: 1.5, path: [[4, 16], [4, 11]] }];
    plan.references = [{ source: 0, role: "geometry", side: null, note: "Exterior" }];
    plan.referenceFeatures = [{ source: 0, label: "Entry", kind: "stair" }];
    const ctx: ArchitecturalToolContext = { sourceCount: 1, referenceBuild: true };
    const response = executeArchitecturalTool("build_reference_model", { plan }, ctx);
    expect(response.ok ? "" : response.error).toContain("level-2-slab");
    expect(ctx.model).toBeUndefined();
    expect(chatToolDeclarations(ctx, true).map(t => t.name)).toContain("repair_reference_flight");
    const patch = { stair: "stair-1", path: [[4, 16], [4, 8]], voidIndex: 0 };
    expect(executeArchitecturalTool("repair_reference_flight", patch, ctx).ok).toBe(true);
    expect(ctx.model?.stairs?.[0].top).toBe(4.5);
    expect(ctx.compiledPlan?.levels[0].perimeter).toEqual(plan.levels[0].perimeter);
    expect(executeArchitecturalTool("repair_reference_flight", patch, ctx).ok).toBe(false);
  });

  it("derives a clear internal flight cut only when the void inventory is omitted", () => {
    const plan = basePlan();
    plan.levels.push({ ...structuredClone(plan.levels[0]), name: "Upper" });
    plan.stairs = [{ name: "Internal", from: 0, path: [[1,4],[10,4]], width: 1.5 }];
    const compiled = compileConstruction(plan, 0);
    expect(compiled.geometry, compiled.issues.join()).toBeTruthy();
    const hole = compiled.geometry!.slabs![1].holes![0];
    expect(hole[0][1]).toBeCloseTo(3.2);
    expect(hole[2][1]).toBeCloseTo(4.8);
    expect(hole[0][0]).toBeLessThan(5.2);
    expect(plan.levels[1].voids).toBeUndefined();
    plan.levels[1].voids = [];
    expect(compileConstruction(plan, 0).geometry).toBeNull();
    delete plan.levels[1].voids;
    plan.levels[1].voids = [[[4,10],[7,10],[7,14],[4,14]]];
    plan.stairs[0].path = [[5, 18], [5, 11]];
    expect(compileConstruction(plan, 0).issues.join()).toContain("inside the upper slab");
    delete plan.levels[1].voids;
    plan.stairs[0].path = [[1,0.5],[10,0.5]];
    expect(compileConstruction(plan, 0).geometry).toBeNull();
  });

  it("builds a gallery and lands on its sole full-width edge, rejecting an ambiguous second deck", () => {
    const plan = basePlan();
    plan.levels.push({ ...structuredClone(plan.levels[0]), name: "Upper" });
    plan.galleries = [{ name: "Walk", center: [12, 0], radius: 5, width: 2, level: 1, thickness: 0.25,
      startDeg: 0, sweepDeg: 90, guard: "both", columnSpacing: 3, railFinish: { material: "metal" } }];
    plan.stairs = [{ name: "Entry", from: 0, path: [[17,-8],[17,0]], width: 1.5 }];
    const built = compileConstruction(ConstructionPlan.parse(plan), 0);
    expect(built.geometry, built.issues.join()).toBeTruthy();
    const model = built.geometry!;
    expect(model.forms?.[0]).toMatchObject({ base: 4.25, height: 0.25, assemblyId: "gallery-1" });
    expect(model.forms?.[1].instances?.length).toBeGreaterThan(40);
    const scene = buildReferenceScene(model, { textures: false, detail: 3 });
    const guards = scene.object.getObjectByProperty("isInstancedMesh", true);
    expect(guards).toBeInstanceOf(InstancedMesh);
    const bounds = new Box3().setFromObject(guards!);
    expect(bounds.min.y).toBeCloseTo(4.5);
    expect(bounds.max.y).toBeCloseTo(5.52);
    expect(model.columns).toHaveLength(4);
    expect(model.columns?.[0]).toMatchObject({ height: 4.25, at: [17,0] });
    expect(model.stairs?.[0].top).toBe(4.5);
    expect(model.slabs?.[1].holes).toBeUndefined();
    plan.galleries.push({ ...plan.galleries[0], name: "Other" });
    expect(compileConstruction(plan, 0).geometry).toBeNull();
    plan.galleries.pop();
    plan.stairs[0].width = 3;
    expect(compileConstruction(plan, 0).geometry).toBeNull();
    delete plan.stairs;
    plan.galleries[0].sweepDeg = 360;
    expect(compileConstruction(plan, 0).geometry?.forms?.[0]).toMatchObject({ holes: [expect.any(Array)] });
  });

  it("checks a stair landing against the named balcony edge and upper datum", () => {
    const plan = basePlan();
    plan.levels.push({ ...structuredClone(plan.levels[0]), name: "Upper" });
    plan.forms = [{ label: "Landing", kind: "extrude", role: "balcony", level: 1, offset: -0.2, height: 0.2,
      outline: [[12, 1], [15, 1], [15, 4], [12, 4]] }];
    plan.stairs = [{ name: "Exterior stair", from: 0, path: [[21, 2.5], [15, 2.5]], width: 1.5, landing: "Landing" }];
    expect(compileConstruction(plan, 0).geometry?.stairs?.[0]).toMatchObject({ top: 4.5, toLevelId: "level-2" });
    plan.forms[0].offset = 0.2;
    expect(compileConstruction(plan, 0).issues).toContain('Stair Exterior stair must meet the edge of the named balcony or bridge "Landing" at the upper floor datum.');
  });
  it("records omitted and unattributed visible details separately on a non-school reconstruction", () => {
    const plan = basePlan();
    plan.referenceIntent = "reconstruction";
    plan.references = [{ source: 0, side: null, role: "geometry", note: "Concourse view" }];
    const ctx: ArchitecturalToolContext = { sourceCount: 1 };
    expect(executeArchitecturalTool("create_architectural_program", { plan }, ctx)).toMatchObject({ ok: false, error: expect.stringContaining("referenceFeatures") });
    expect(ctx.plan).toBeUndefined();
    plan.levels[0].perimeter[0].openings![0].visibleIn = [0];
    plan.referenceFeatures = [
      { source: 0, label: "Glazed entrance", kind: "door", level: 0 },
      { source: 0, label: "Concourse window", kind: "window", level: 0 },
      { source: 0, label: "Canopy over approach", kind: "canopy", elementLabel: "Approach canopy" },
    ];
    const staged = executeArchitecturalTool("create_architectural_program", { plan }, ctx);
    expect(staged.ok, staged.ok ? undefined : staged.error).toBe(true);
    const first = compileConstruction(plan, 1);
    expect(first.geometry).toBeTruthy();
    expect(inspectReferenceCoverage(plan, first.geometry!)).toEqual({
      recorded: true, checked: 3,
      missing: [{ label: "Canopy over approach", source: 0, required: 1, present: 0 }],
      unlinked: [{ label: "Concourse window", source: 0 }],
    });
    plan.forms = [{ kind: "extrude", role: "canopy", label: "Approach canopy", level: 0,
      offset: 3.1, height: 0.2, outline: [[2, -2], [10, -2], [10, 0], [2, 0]], visibleIn: [0] }];
    plan.levels[0].perimeter[1].openings![0].visibleIn = [0];
    const detailed = compileConstruction(plan, 1);
    expect(detailed.geometry, detailed.issues.join(", ")).toBeTruthy();
    expect(inspectReferenceCoverage(plan, detailed.geometry!)).toEqual({ recorded: true, checked: 3, missing: [], unlinked: [] });
    expect(compileConstruction({ ...plan, referenceFeatures: [{ ...plan.referenceFeatures[0], source: 1 }] }, 1).geometry).toBeNull();
  });

  it("checks an explicit uniform height on the upper floor as well as the ground floor", () => {
    const height = uniformStoreyHeightFact("Make sure that each floor is 10 feet high.");
    expect(height).toMatchObject({ value: "3.048", unit: "m", provenance: "confirmed" });
    expect(uniformStoreyHeightFact("The entrance is 10 feet high.")).toBeUndefined();
    const plan = basePlan();
    plan.levels[0].height = 3.048;
    plan.levels[0].perimeter[1].openings![0].height = 1.8;
    plan.levels.push({ ...structuredClone(plan.levels[0]), name: "Upper", height: 3.2 });
    expect(compileConstruction(plan, 0, [height!]).issues).toContain("Every storey must use the confirmed 3.048 m floor-to-floor height.");
    plan.levels[1].height = 3.048;
    const complete = compileConstruction(plan, 0, [height!]);
    expect(complete.geometry?.levels?.map(({ height }) => height), complete.issues.join(", ")).toEqual([3.048, 3.048]);
  });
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
    expect(executeArchitecturalTool("execute_construction_program", {}, ctx)).toMatchObject({ ok: false, error: expect.stringContaining("Stage storeys 2") });
    expect(ctx.model).toBeUndefined();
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
      levels: [ground, { ...ground, name: "Upper hall", voids: [[[3, 2], [9, 2], [9, 5], [3, 5]]] }] } };
    expect(executeArchitecturalTool("execute_construction_program", {}, ctx).ok).toBe(true);
    const model = ctx.model!;
    const slab = model.slabs!.find((item) => item.levelId === "level-2" && !item.role)!;
    ctx.stage = "planning";
    const operation = { kind: "add_stair", id: "new-stair", name: "Main stair", fromLevelId: "level-1", upperSlabId: slab.id,
      path: [[11, 3], [3.5, 3]], width: 1.2 };
    expect(executeArchitecturalTool("apply_architectural_operation", { operation: { ...operation, path: [[1, 3], [7, 3]] } }, ctx).ok).toBe(false);
    expect(ctx.model).toBe(model);
    expect(executeArchitecturalTool("apply_architectural_operation", { operation }, ctx)).toMatchObject({ ok: true });
    expect(ctx.model?.stairs).toContainEqual(expect.objectContaining({ id: "new-stair", fromLevelId: "level-1", toLevelId: "level-2" }));
    expect(ctx.model?.walls).toEqual(model.walls);
    expect(ctx.model?.slabs).toEqual(model.slabs);
    const overlapping = { ...model, slabs: [...model.slabs!, { ...slab, id: "overlapping-solid", holes: [] }] };
    ctx.model = overlapping;
    expect(executeArchitecturalTool("apply_architectural_operation", { operation }, ctx)).toMatchObject({ ok: false, error: expect.stringContaining("overlapping-solid") });
    expect(ctx.model).toBe(overlapping);
  });

  it("builds a programmed room from intent and leaves existing wall and door hosts intact", () => {
    const ctx: ArchitecturalToolContext = { sourceCount: 0, plan: basePlan(), stage: "planning",
      spatialProgram: SpatialProgram.parse({ typology: "Learning centre", intent: "A usable public room", siteContext: "Infill",
        spaces: [{ id: "arrival", name: "Arrival", category: "arrival", zone: "public", level: 0, targetAreaM2: 20,
          daylight: "filtered", acoustics: "buffered" }], circulation: { primarySpine: "Entry", verticalCores: [], entrances: ["Front"] },
        hierarchy: { level1Site: "Entry", level2Massing: "Hall", level3Structure: "Frame", level4Envelope: "Wall", level5Detailing: "Finish" } }) };
    expect(executeArchitecturalTool("execute_construction_program", {}, ctx).ok).toBe(true);
    const model = ctx.model!;
    const openingId = model.openings.find(({ kind }) => kind === "door")!.id;
    const operation = { kind: "compose_room", levelId: "level-1", name: "Arrival", programSpaceId: "arrival",
      outline: [[0, 0], [8, 0], [8, 4], [0, 4]], access: { openingId } };
    expect(executeArchitecturalTool("apply_architectural_operation", { operation: { ...operation, access: { openingId: "missing" } } }, ctx).ok).toBe(false);
    expect(ctx.model).toBe(model);
    expect(executeArchitecturalTool("apply_architectural_operation", { operation }, ctx)).toMatchObject({ ok: true, data: { spatialOk: true } });
    expect(ctx.model?.walls).toHaveLength(model.walls.length + 2);
    expect(ctx.model?.openings).toEqual(model.openings);
    expect(ctx.model?.rooms?.[0]).toMatchObject({ programSpaceId: "arrival" });
  });

  it("fits a material-led screen assembly to existing windows and projects it to editable SVG", () => {
    const ctx: ArchitecturalToolContext = { sourceCount: 0, plan: basePlan(), stage: "exterior" };
    expect(executeArchitecturalTool("execute_construction_program", {}, ctx).ok).toBe(true);
    const model = ctx.model!;
    const wallId = model.openings.find(({ kind }) => kind === "window")!.wallId;
    expect(executeArchitecturalTool("apply_architectural_operation", { operation: { kind: "develop_facade_zone", wallIds: [wallId],
      treatment: { reveal: 0.23, fins: 0.45 }, material: "terracotta" } }, ctx).ok).toBe(true);
    const screened = executeArchitecturalTool("apply_architectural_operation", { operation: { kind: "add_screen_bays", id: "court-screen", wallId,
      pattern: "hex", standOff: 0.3, cellSize: 0.3, material: "terracotta" } }, ctx);
    expect(screened, JSON.stringify(screened)).toMatchObject({ ok: true });
    expect(ctx.model?.forms).toContainEqual(expect.objectContaining({ id: "court-screen-bay-1", assemblyId: "court-screen" }));
    expect(ctx.model?.openings).toEqual(model.openings);
    const before = modelSketchSvg(model, "Hall", "human-eye");
    const after = modelSketchSvg(ctx.model!, "Hall", "human-eye");
    expect(after).not.toBe(before);
    expect(after).toContain('<g id="silhouette-edges"');
    expect(after).not.toContain("<image");
  });

  it("places a row of separate trees within the proposed outdoor area and preserves it when a replacement conflicts", () => {
    const ctx: ArchitecturalToolContext = { sourceCount: 0, plan: basePlan(), stage: "landscape" };
    expect(executeArchitecturalTool("execute_construction_program", {}, ctx).ok).toBe(true);
    const site = executeArchitecturalTool("apply_architectural_operation", { operation: { kind: "add_site_area",
      name: "Garden", programSpaceId: "reading-garden", outline: [[0, 10], [12, 10], [12, 16], [0, 16]] } }, ctx);
    expect(site).toMatchObject({ ok: true });
    const siteAreaId = ctx.model!.slabs!.find(({ role }) => role === "site")!.id;
    const plant = { kind: "plant_site_area", id: "garden-row", siteAreaId, along: "x", count: 3, canopyDiameter: 2, height: 4 };
    const planted = executeArchitecturalTool("apply_architectural_operation", { operation: plant }, ctx);
    expect(planted, JSON.stringify(planted)).toMatchObject({ ok: true });
    const treeCenters = (ctx.model?.forms ?? []).flatMap((form) =>
      "center" in form && form.id.startsWith("garden-row-") ? [form.center] : []);
    expect(treeCenters).toEqual([[1, 13], [6, 13], [11, 13]]);
    const saved = ctx.model;
    expect(executeArchitecturalTool("apply_architectural_operation", { operation: { ...plant, id: "duplicate-row" } }, ctx).ok).toBe(false);
    expect(ctx.model).toBe(saved);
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

  it("compiles an appearance-only inspiration brief with its named finishes and initial presentation", () => {
    const plan = ConstructionPlan.parse({ ...basePlan(), referenceIntent: "inspiration",
      references: [{ source: 0, role: "appearance", side: null, note: "Material palette only" }],
      sceneSettings: { lightingPreset: "golden-hour", preferredView: "human-eye", cameraComposition: { eyeHeightMetres: 1.65 } },
      surfaceMaterials: { floor: "polished-concrete", walls: "frosted-glass", roof: "aluminium" },
      roof: { kind: "gable", pitchDeg: 24, finish: { material: "copper" } },
    });
    const ctx: ArchitecturalToolContext = { sourceCount: 1 };
    expect(executeArchitecturalTool("create_architectural_program", { plan }, ctx).ok).toBe(true);
    expect(executeArchitecturalTool("execute_construction_program", {}, ctx).ok).toBe(true);
    expect(ctx.model).toMatchObject({ sceneSettings: plan.sceneSettings, surfaceMaterials: { ...plan.surfaceMaterials, roof: "copper" }, sourceLinks: [] });
    expect(ctx.compiledPlan?.referenceIntent).toBe("inspiration");
    const reconstruction = compileAndInspectConstruction({ ...plan, referenceIntent: "reconstruction" }, 1);
    expect(reconstruction).toMatchObject({ ok: false, issues: [expect.stringContaining("supports the building geometry")] });
    expect(ConstructionPlan.safeParse({ ...plan, sceneSettings: { preferredView: "unknown-camera" } }).success).toBe(false);
  });

  it("leaves a wall flagged by sketch comparison available for user review", () => {
    const baseline = compileAndInspectConstruction(basePlan(), 0, [], { maxIterations: 0 });
    if (!baseline.ok) throw new Error(baseline.issues.join(" | "));
    const wallId = baseline.geometry.walls[0].id;
    const report = { ...baseline.inspection, findings: [{ category: "reference-deviation", severity: "issue",
      message: "This wall is not along any outline in the reference.", elementIds: [wallId], basis: "proposed",
      fix: [{ kind: "remove_wall", wallId }],
    }] } satisfies inspection.InspectionReport;
    const inspect = vi.spyOn(inspection, "inspectModel").mockReturnValue(report);
    try {
      const result = compileAndInspectConstruction(basePlan(), 0, []);
      expect(result).toMatchObject({ ok: true, appliedFixes: [], geometry: { walls: baseline.geometry.walls } });
    } finally {
      inspect.mockRestore();
    }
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
