import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { polygonArea, pointInPolygon } from "@/lib/geometry/validate";
import polygon from "polygon-clipping";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { compileConstruction } from "@/lib/vision/construction";
import { offsetPolygon } from "@/lib/vision/massing";
import { assessDesign } from "@/lib/architecture/assess";
import { Geometry } from "@/lib/vision/schemas";
import { chatToolDeclarations, executeArchitecturalTool, type ArchitecturalToolContext } from "@/lib/vision/tools";
import { compositionBenchmarks } from "../../fixtures/architecture/composition";

const rect = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const storey = (name: string, ring: [number, number][]) => ({
  name, height: 4, slabThickness: 0.3, perimeter: ring.map((at, i) => ({ at, thickness: 0.4, ...(i === 0 ? { visibleIn: [0] } : {}) })),
});

// A drawn three-storey front block, composed with a rear wing around a courtyard void, an interlocking stair
// tower, a stepped terrace, a cantilevered upper volume and a barrel-roofed hall.
const plan = ConstructionPlan.parse({
  title: "Composed institute",
  references: [{ source: 0, role: "geometry", side: "front", note: "Front elevation." }],
  levels: [storey("Ground", rect(0, 0, 30, 12)), storey("First", rect(0, 0, 30, 12)), storey("Second", rect(0, 0, 30, 12))],
  roof: { kind: "flat", pitchDeg: 0 },
  materials: { floor: "#d2cac2", walls: "#e8e2d8", ceiling: "#dedbd8", roof: "#6d6a66" },
  design: { intent: "A front block with a courtyard behind.", confirmed: ["Front"], missing: ["Rear"], styles: [], principles: [],
    roofStrategy: "Flat roofs with a barrel hall.", materialStrategy: "Render." },
  masses: [
    { label: "Rear wing", outline: rect(0, 10, 30, 32), from: 0, to: 1, rationale: "Encloses the court." },
    { label: "Courtyard", outline: rect(8, 16, 22, 26), from: 0, to: 1, subtract: true },
    { label: "Terraced block", outline: rect(30, 0, 42, 12), from: 0, to: 2, setback: 2 },
    { label: "Cantilever", outline: rect(-6, 2, 4, 10), from: 2, to: 2, glazed: true },
    { label: "Hall", outline: rect(30, 12, 42, 30), from: 0, to: 0, roof: "barrel", bay: 4 },
  ],
  assumptions: ["Rear composed."],
});

describe("massing composition", () => {
  it("derives competing massing options from the same observed frontage and refuses an observed wall move", () => {
    const source = ConstructionPlan.parse({ ...plan, masses: undefined });
    const optionA = { name: "Retained frontage", rationale: "Use the source frontage as the baseline.", changes: {} };
    const optionB = { name: "Detached side pavilion", rationale: "Add a facility away from the observed façade.", changes: { masses: [
      { label: "Side pavilion", outline: rect(36, 1, 44, 9), from: 0, to: 0, detached: true },
    ] } };
    const ctx: ArchitecturalToolContext = { sourceCount: 1, plan: source, requestedCapability: "concepts" };
    expect(chatToolDeclarations(ctx, true).some(({ name }) => name === "explore_architectural_concepts")).toBe(true);
    const bad = structuredClone(source.levels);
    bad[0].perimeter[0].at[0] += 1;
    const invalid = executeArchitecturalTool("explore_architectural_concepts", { options: [optionA, {
      name: "Altered frontage", rationale: "Moves a source-backed corner.", changes: { levels: bad },
    }] }, ctx);
    expect(invalid).toMatchObject({ ok: false, error: expect.stringContaining("observed geometry") });
    const valid = executeArchitecturalTool("explore_architectural_concepts", { options: [optionA, optionB] }, ctx);
    expect(valid.ok, JSON.stringify(valid)).toBe(true);
    ctx.requestedConceptIndex = 1;
    expect(executeArchitecturalTool("execute_construction_program", {}, ctx).ok).toBe(true);
    expect(ctx.model?.walls[0]).toMatchObject({ a: [0, 0], b: [30, 0], provenance: "observed" });
    expect(ctx.model?.footprints?.some(({ id }) => id.startsWith("mass-1-side-pavilion"))).toBe(true);
  });
  it("edits a source-backed attached wing through Chat and preserves unrelated edited geometry", () => {
    const source = ConstructionPlan.parse({ ...plan, references: [], levels: [{ ...storey("Ground", rect(0, 0, 30, 12)),
      perimeter: rect(0, 0, 30, 12).map((at) => ({ at, thickness: 0.3 })) }],
      masses: [{ label: "Attached wing", outline: rect(27, 2, 38, 10), from: 0, to: 0, finish: { material: "brick" } }] });
    const current = Geometry.parse(JSON.parse(JSON.stringify(compileConstruction(source, 0).geometry)));
    current.walls[0].height = 3.75;
    const ctx: ArchitecturalToolContext = { sourceCount: 0, model: current, savedPlan: source, requestedEditKind: "edit_mass" };
    const edit = (operation: object) => executeArchitecturalTool("apply_architectural_operation", { operation: {
      kind: "edit_mass", massId: "mass-1-attached-wing", ...operation } }, ctx);
    const result = edit({ changes: { material: "timber" }, transform: { translate: [0, 1] } });
    expect(result.ok, JSON.stringify(result)).toBe(true);
    expect(ctx.model?.walls[0]).toEqual(current.walls[0]);
    expect(ctx.model?.footprints?.find(({ id }) => id === "mass-1-attached-wing-1")?.outline[0]).toEqual([27, 3]);
    expect(ctx.revisedSavedPlan?.masses?.[0].finish).toMatchObject({ material: "timber" });
    const member = ctx.model!.walls.find(({ id }) => id.startsWith("mass-1-attached-wing-"))!;
    member.thickness += 0.1;
    const resultWithConflict = edit({ transform: { translate: [0, -1] } });
    expect(resultWithConflict).toMatchObject({ ok: false, error: expect.stringContaining(member.id) });
    expect(ctx.model?.walls.find(({ id }) => id === member.id)).toEqual(member);
  });
  it("sets the eaves of an attached wing independently of the principal wall and roof datums", () => {
    const source = ConstructionPlan.parse({ ...plan, references: [], levels: [{ ...storey("Ground", rect(0, 0, 30, 12)),
      height: 7, perimeter: rect(0, 0, 30, 12).map((at) => ({ at, thickness: 0.3 })) }],
      masses: [{ label: "Attached wing", outline: rect(30, 2, 38, 10), from: 0, to: 0, topWallHeight: 4.2 }] });
    const result = compileConstruction(source, 0);
    const model = result.geometry;
    expect(model, result.issues.join(" | ")).toBeDefined();
    expect(model?.slabs?.find(({ id }) => id === "mass-1-attached-wing-roof")?.base).toBe(4.2);
    expect(model?.walls.find(({ id }) => id === "mass-1-attached-wing-1-1")?.height).toBe(4.2);
    expect(model?.walls[0].height).toBe(7);
    expect(model?.walls.find(({ id }) => id === "level-1-wall-2")).toMatchObject({ height: 7, a: [30, 0], b: [30, 12] });
  });
  it("recovers a source-backed isolated legacy recipe and refuses a geometry mismatch", () => {
    const source = ConstructionPlan.parse({ ...plan, masses: [
      { label: "Isolated studio", outline: rect(42, 1, 53, 9), from: 0, to: 1, detached: true },
      { label: "Attached room", outline: rect(24, 2, 35, 10), from: 0, to: 0 },
    ] });
    const baseline = compileConstruction(source, 1).geometry!;
    expect(baseline.editableMasses?.map(({ id }) => id)).toEqual(["mass-1-isolated-studio"]);
    const legacy = { ...baseline, editableMasses: undefined };
    const operation = { operation: { kind: "edit_mass", massId: "mass-1-isolated-studio", transform: { translate: [0, 2] } } };
    const changed = { ...legacy, walls: legacy.walls.map((wall) => wall.id === "mass-1-isolated-studio-1-1" ? { ...wall, thickness: 0.55 } : wall) };
    const unsafe: ArchitecturalToolContext = { sourceCount: 0, model: changed, savedPlan: source, requestedEditKind: "edit_mass" };
    expect(executeArchitecturalTool("apply_architectural_operation", operation, unsafe).ok).toBe(false);
    const safe: ArchitecturalToolContext = { sourceCount: 0, model: legacy, savedPlan: source, requestedEditKind: "edit_mass" };
    const result = executeArchitecturalTool("apply_architectural_operation", operation, safe);
    expect(result.ok, JSON.stringify(result)).toBe(true);
    expect(safe.model?.footprints?.find(({ id }) => id === "mass-1-isolated-studio-1")?.outline[0]).toEqual([42, 3]);
    expect(safe.model!.walls.filter(({ id }) => !id.startsWith("mass-1-"))).toEqual(legacy.walls.filter(({ id }) => !id.startsWith("mass-1-")));
  });
  it("adds transformed plates to the active model through a discovered canonical edit", () => {
    const existing = compileConstruction({ ...plan, masses: undefined }, 1).geometry!;
    const context: ArchitecturalToolContext = { model: existing, sourceCount: 0 };
    expect(executeArchitecturalTool("discover_architectural_capabilities", { editKind: "add_mass" }, context).ok).toBe(true);
    const declaration = chatToolDeclarations(context, true).find(({ name }) => name === "apply_architectural_operation");
    expect(declaration?.parametersJsonSchema).toHaveProperty("properties.operation.properties.plateStep");
    const edit = executeArchitecturalTool("apply_architectural_operation", { operation: {
      kind: "add_mass", id: "east-studios", outline: rect(30, 1, 40, 9), fromLevelId: "level-1", toLevelId: "level-3",
      plateStep: { pivot: [35, 5], shift: [0.5, 0] }, facadeEdges: [{ edge: 0, pattern: "paired" }, { edge: 1, pattern: "blank" }],
    } }, context);
    expect(edit.ok, JSON.stringify(edit)).toBe(true);
    expect(context.model?.walls.slice(0, existing.walls.length)).toEqual(existing.walls);
    expect(context.model?.footprints?.find(({ id }) => id === "east-studios-3")?.outline[0]).toEqual([31, 1]);
    expect(context.model?.openings.filter(({ wallId }) => wallId === "east-studios-3-1")).toHaveLength(4);
  });

  it("reopens a stored mass and edits its transform, courtyard, terrace and façade without replacing unrelated geometry", () => {
    const existing = compileConstruction({ ...plan, masses: undefined }, 1).geometry!;
    const context: ArchitecturalToolContext = { model: existing, sourceCount: 0 };
    executeArchitecturalTool("discover_architectural_capabilities", { editKind: "add_mass" }, context);
    const added = executeArchitecturalTool("apply_architectural_operation", { operation: { kind: "add_mass", id: "court-wing",
      outline: rect(44, 0, 56, 12), detached: true, fromLevelId: "level-1", toLevelId: "level-2",
      courtyard: { outline: rect(47, 3, 53, 9), glazed: true }, material: "brick" } }, context);
    expect(added.ok, JSON.stringify(added)).toBe(true);
    context.model = Geometry.parse(JSON.parse(JSON.stringify(context.model)));
    const before = context.model;
    executeArchitecturalTool("discover_architectural_capabilities", { editKind: "edit_mass" }, context);
    const edited = executeArchitecturalTool("apply_architectural_operation", { selection: ["court-wing"], operation: { kind: "edit_mass", massId: "court-wing",
      changes: { setback: 0.5, courtyard: { outline: rect(48, 4, 52, 8) }, facadeEdges: [{ edge: 0, pattern: "blank" }] },
      transform: { translate: [2, 1], pivot: [50, 6], rotationDeg: 90, planScale: 1.25 } } }, context);
    expect(edited.ok, JSON.stringify(edited)).toBe(true);
    expect(context.model!.walls.slice(0, existing.walls.length)).toEqual(existing.walls);
    expect(context.model!.walls.find(({ id }) => id === "court-wing-1-1")?.a).not.toEqual(before.walls.find(({ id }) => id === "court-wing-1-1")?.a);
    expect(context.model!.slabs?.find(({ id }) => id === "court-wing-1-slab")?.holes).toHaveLength(1);
    expect(context.model!.slabs?.some(({ id, label }) => id.startsWith("court-wing-") && label.includes("terrace"))).toBe(true);
    expect(context.model!.openings.some(({ wallId }) => wallId === "court-wing-1-1")).toBe(false);
    const retained = context.model;
    const refused = executeArchitecturalTool("apply_architectural_operation", { operation: { kind: "edit_mass", massId: "court-wing",
      transform: { translate: [-42, 0] } } }, context);
    expect(refused.ok).toBe(false);
    expect(context.model).toBe(retained);
  });

  it("rotates and shifts successive occupied plates while keeping hosted walls and exposed terraces", () => {
    const tower = { label: "Rotating studios", outline: rect(30, 1, 40, 9), from: 0, to: 2,
      plateStep: { pivot: [35, 5], shift: [1, 0], rotationDeg: 15 } };
    const result = compileConstruction(ConstructionPlan.parse({ ...plan, masses: [tower] }), 1);
    expect(result.geometry, result.issues.join("\n")).not.toBeNull();
    const model = result.geometry!;
    const plates = model.footprints!.filter(({ id }) => id.startsWith("mass-1-"));
    expect(plates.map(({ base }) => base)).toEqual([0, 4, 8]);
    const [x, y] = plates[2].outline[0];
    expect(x).toBeCloseTo(37 - 5 * Math.sqrt(3) / 2 + 2);
    expect(y).toBeCloseTo(5 - 2.5 - 2 * Math.sqrt(3));
    expect(model.slabs!.some(({ role, base, label }) => role === "roof" && base === 4 && label.includes("terrace"))).toBe(true);
    const upperWalls = model.walls.filter(({ id, base }) => id.startsWith("mass-1-") && base === 8);
    expect(upperWalls).toHaveLength(4);
    expect(model.openings.some(({ wallId }) => upperWalls.some(({ id }) => id === wallId))).toBe(true);
    expect(assessDesign(model).findings).toContainEqual(expect.objectContaining({ kind: "composition",
      level: "note", message: expect.stringMatching(/rotating studios cantilevers/) }));

    const unsupported = compileConstruction(ConstructionPlan.parse({ ...plan, masses: [{ ...tower,
      plateStep: { pivot: [35, 5], shift: [10, 10] } }] }), 1);
    expect(unsupported.issues.join(" ")).toMatch(/does not touch the building or a supported mass/);
  });

  it("exposes and executes composition through the text-only Chat declarations", () => {
    const { design, ...base } = plan;
    const candidate = ConstructionPlan.parse({ ...base, design: { ...design, styles: ["brutalism"] }, references: [],
      levels: base.levels.map((level) => ({ ...level, perimeter: level.perimeter.map((edge) => ({ ...edge, visibleIn: undefined })) })),
      masses: [{ label: "Offset fabrication bays", outline: rect(30, 1, 40, 9), from: 0, to: 2, plateStep: { pivot: [35, 5], shift: [0.5, 0] },
        facadeEdges: [{ edge: 0, pattern: "paired" }, { edge: 1, pattern: "blank", finish: { material: "concrete" } }] }],
    });
    const context: ArchitecturalToolContext = { sourceCount: 0, plan: candidate };
    const declaration = chatToolDeclarations(context, true).find(({ name }) => name === "create_architectural_program");
    expect(declaration?.parametersJsonSchema).toHaveProperty("properties.plan.properties.masses.items.properties.plateStep");
    expect(executeArchitecturalTool("create_architectural_program", { plan: candidate }, context).ok).toBe(true);
    const relabelled = executeArchitecturalTool("explore_architectural_concepts", { options: [
      { name: "Original", rationale: "Original occupied floor plates.", changes: {} },
      { name: "Different name", rationale: "Same massing with a different list order.", changes: {
        levels: candidate.levels.map(({ perimeter, ...level }) => ({ ...level, perimeter: [...perimeter.slice(1), perimeter[0]] })),
      } },
    ] }, context);
    expect(relabelled).toMatchObject({ ok: false, error: expect.stringContaining("repeats another option") });
    const compiled = executeArchitecturalTool("execute_construction_program", {}, context);
    expect(compiled.ok, JSON.stringify(compiled)).toBe(true);
    expect(context.compiledPlan?.masses).toEqual(candidate.masses);
    expect(context.model?.footprints?.find(({ id }) => id === "mass-1-offset-fabrication-bay-3")?.outline[0]).toEqual([31, 1]);
    expect(context.model?.openings.filter(({ wallId }) => wallId === "mass-1-offset-fabrication-bay-3-1")).toHaveLength(4);
    expect(context.model?.openings.some(({ wallId }) => wallId === "mass-1-offset-fabrication-bay-3-2")).toBe(false);
    expect(context.model?.elementMaterials).toContainEqual(expect.objectContaining({ elementId: "mass-1-offset-fabrication-bay-3-2", material: "concrete" }));
  });

  it("offsets polygons inwards", () => {
    expect(offsetPolygon(rect(0, 0, 10, 10), -1)).toEqual([[1, 1], [9, 1], [9, 9], [1, 9]]);
  });

  it("compiles masses into clipped walls, plates, voids and roofs without touching the drawn storeys", () => {
    const result = compileConstruction(plan, 1);
    expect(result.issues).toEqual([]);
    const model = Geometry.parse(JSON.parse(JSON.stringify(result.geometry)));
    const drawn = model.walls.filter((wall) => wall.provenance === "observed");
    expect(drawn.map(({ a, b }) => [a, b])).toEqual(Array.from({ length: 3 }, () => [[0, 0], [30, 0]]));
    const wing = model.walls.filter((wall) => wall.id.startsWith("mass-1-"));
    // The wing's front edge runs inside the drawn block, so only its part beyond y = 12 is built.
    expect(wing.every((wall) => Math.min(wall.a[1], wall.b[1]) >= 12 - 1e-6)).toBe(true);
    // Its walls stop at the courtyard; the court is lined with its own walls on both wing storeys.
    const court = model.walls.filter((wall) => wall.id.startsWith("mass-2-"));
    expect(court).toHaveLength(8);
    expect(model.slabs?.find((slab) => slab.id === "mass-1-rear-wing-1-slab")?.holes).toHaveLength(1);
    // The terrace steps back 2 m a storey; the cantilever's plate is its soffit over open ground.
    const terrace = model.slabs!.filter((slab) => slab.id.startsWith("mass-3-") && slab.role !== "roof");
    expect(terrace.map((slab) => Math.max(...slab.outline.map(([x]) => x)) - Math.min(...slab.outline.map(([x]) => x)))).toEqual([12, 8, 4]);
    expect(model.slabs?.find((slab) => slab.id === "mass-4-cantilever-3-slab")).toMatchObject({ base: 8 });
    expect(model.walls.filter((wall) => wall.id.startsWith("mass-4-")).every((wall) => wall.glazed)).toBe(true);
    expect(model.forms?.find((form) => form.id === "mass-5-hall-roof-form")).toMatchObject({ role: "vault", base: 4 });
    // Every composed window sits on a composed wall, inside its length.
    for (const opening of model.openings.filter((item) => item.wallId.startsWith("mass-"))) {
      const wall = model.walls.find((item) => item.id === opening.wallId)!;
      expect(opening.offset + opening.width).toBeLessThanOrEqual(Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]) + 1e-6);
    }
    expect(model.footprints?.filter((item) => item.void)).toHaveLength(2);
  });

  it("refuses a mass that floats free of the building and reads the composition", () => {
    const floating = ConstructionPlan.parse({ ...plan, masses: [{ label: "Pavilion", outline: rect(60, 60, 70, 70), from: 0, to: 0 }] });
    expect(compileConstruction(floating, 1).issues.join(" ")).toMatch(/Pavilion does not touch/);
    floating.masses![0].detached = true;
    expect(compileConstruction(floating, 1).issues).toEqual([]);
    const axial = ConstructionPlan.parse({ ...plan, strategy: { typology: "Institute", composition: "axial-symmetric", primary: "Front block",
      assemblies: [{ name: "Front block", role: "primary-mass", method: "perimeter-walls" }] } });
    const findings = assessDesign(compileConstruction(axial, 1).geometry!).findings.filter((item) => item.kind === "composition");
    const text = findings.map((item) => item.message).join(" ");
    expect(text).toMatch(/terraced block sits off the composition's axis/);
    expect(text).toMatch(/cantilever cantilevers 6\.0 m/);
    expect(text).not.toMatch(/courtyard is/);
  });

  it("gives interlocking walls a single exterior side and builds the whole composition", () => {
    const result = compileConstruction(plan, 1);
    const { object } = buildReferenceScene(result.geometry!, { detail: 2, textures: false });
    const bounds = new THREE.Box3().setFromObject(object);
    expect(bounds.max.y).toBeGreaterThan(12);
    expect(bounds.min.x).toBeLessThan(-5);
  });

  it("rejects a void that splits the primary envelope or cuts a referenced slab", () => {
    const split = ConstructionPlan.parse({ ...plan, masses: [{ label: "Trench", outline: rect(12, -1, 18, 13), from: 0, to: 0, subtract: true }] });
    expect(compileConstruction(split, 1).issues.join(" ")).toMatch(/Voids separate/);
    const hole = ConstructionPlan.parse({ ...plan, levels: plan.levels.map((level) => ({ ...level, visibleIn: [0] })),
      masses: [{ label: "Light well", outline: rect(12, 2, 18, 10), from: 0, to: 0, subtract: true }] });
    expect(compileConstruction(hole, 1).issues.join(" ")).toMatch(/cuts the referenced plate Ground/);
  });

  it("does not count the footprint of a cut-out court as support for an upper mass", () => {
    const unsupported = ConstructionPlan.parse({ ...plan,
      levels: [storey("Ground", rect(0, 0, 30, 30)), ...plan.levels.slice(1)],
      masses: [
        { label: "Open court", outline: rect(8, 17, 20, 27), from: 0, to: 0, subtract: true },
        { label: "Floating studio", outline: rect(10, 19, 18, 25), from: 1, to: 1 },
      ],
    });
    expect(compileConstruction(unsupported, 1).issues.join(" ")).toMatch(/Floating studio does not touch/);
  });

  it("keeps the institute courtyard open and gives each plate and shared wall one owner", () => {
    const [fixture] = compositionBenchmarks;
    const result = compileConstruction(ConstructionPlan.parse(fixture.plan), fixture.sources);
    expect(result.issues).toEqual([]);
    const model = result.geometry!;
    const slabs = model.slabs!;
    const court: [number, number] = [18, 23];
    for (const [index, slab] of slabs.entries()) {
      expect(pointInPolygon(court, slab.outline) && !slab.holes?.some((hole) => pointInPolygon(court, hole))).toBe(false);
      for (const other of slabs.slice(index + 1).filter((item) => item.base === slab.base)) {
        const shared = polygon.intersection([slab.outline, ...(slab.holes ?? [])], [other.outline, ...(other.holes ?? [])]);
        expect(shared.reduce((sum, rings) => sum + rings.reduce((area, ring) => area + polygonArea(ring), 0), 0)).toBeCloseTo(0, 7);
      }
    }
    expect(model.walls.some(({ a, b, base }) => base === 0 && a[1] === 42 && b[1] === 42
      && Math.min(a[0], b[0]) < 28 && Math.max(a[0], b[0]) > 8)).toBe(false);
    const doors = model.openings.filter(({ kind }) => kind === "door").map(({ wallId }) => wallId);
    expect(doors).toContain("level-1-wall-3");
    expect(doors.some((id) => id.startsWith("mass-3-rear-range"))).toBe(true);
    expect(model.stairs?.map(({ fromLevelId, toLevelId }) => [fromLevelId, toLevelId]))
      .toEqual([["level-1", "level-2"], ["level-2", "level-3"]]);
    for (const stair of model.stairs ?? []) {
      expect(slabs.some(({ levelId, holes }) => levelId === stair.toLevelId
        && holes?.some((hole) => pointInPolygon(stair.path.at(-1)!, hole)))).toBe(true);
    }
  });
});
