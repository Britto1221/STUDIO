import { describe, expect, it } from "vitest";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { applyOperations } from "@/lib/model/operations";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { compileConstruction } from "@/lib/vision/construction";
import { executeArchitecturalTool, type ArchitecturalToolContext } from "@/lib/vision/tools";

const assembly = (): ConstructionPlan => ConstructionPlan.parse({
  title: "Forked rain canopy and a lantern", references: [], assumptions: [],
  levels: [{ name: "Ground", height: 4, slabThickness: 0.25,
    perimeter: [[-20, -12], [20, -12], [20, 12], [-20, 12]].map((at) => ({ at, thickness: 0.25 })) }],
  materials: { floor: "#bbbbbb", walls: "#eeeeee", ceiling: "#ffffff", roof: "#888888" },
  roof: { kind: "none", pitchDeg: 0 },
  programs: {
    definitions: [
      { key: "branch", label: "Forked canopy branch", variables: [{ name: "reach", min: 0.2, max: 5, initial: 1 }],
        forms: [
          { key: "beam", form: { label: "Bent tapered timber", kind: "sweep", role: "canopy", curve: "bezier",
            points: [[0, 0], [1, 0], [2, 1], [3, 2]], height: 0.3, endWidth: 0.4, finish: { material: "timber" } },
          bindings: [{ field: "width", variable: "reach", factor: 2, add: 0.2 }] },
          { key: "cup", form: { label: "Tall light scoop", kind: "loft", role: "screen", on: "beam", smooth: true,
            profiles: [
              { elevation: 0, outline: [[2, 1], [3, 1], [3, 2], [2, 2]] },
              { elevation: 1, outline: [[2, 1.1], [3, 1], [3, 2], [2, 2]] },
              { elevation: 1.8, outline: [[1.6, 1.3], [3.3, 1.2], [3.3, 2.4], [1.6, 2]] },
            ], finish: { material: "glass" } } },
        ] },
      { key: "cluster", label: "Mirrored pair", variables: [{ name: "length", min: 0.5, max: 4, initial: 1 }],
        instances: [
          { key: "wing", definition: "branch", at: [4, 0], rotation: 90, mirror: true,
            arguments: [{ name: "reach", variable: "length" }] },
        ] },
    ],
    instances: [
      { key: "left", definition: "cluster", at: [0, 0], level: 0, offset: 3,
        arguments: [{ name: "length", value: 2 }], linear: { count: 2, step: [6, 0] } },
      { key: "right", definition: "branch", at: [0, 3], level: 0, offset: 3, scale: 0.5 },
    ],
  },
});

describe("composable architectural programs", () => {
  it("stages an unfamiliar DSL assembly before a building plan and compiles it without losing the source definition", () => {
    const plan = assembly();
    const definition = plan.programs!.definitions[0];
    const context: ArchitecturalToolContext = { sourceCount: 0 };
    expect(executeArchitecturalTool("create_reusable_assembly", { definition }, context)).toMatchObject({ ok: true, data: { staged: true } });
    const bare = { ...plan, programs: { definitions: [], instances: [{ key: "bay", definition: "branch", at: [2, 3], level: 0 }] } };
    expect(executeArchitecturalTool("create_architectural_program", { plan: bare }, context)).toMatchObject({ ok: true, data: { programDefinitions: 1 } });
    expect(context.plan?.programs?.definitions[0]).toEqual(definition);
    expect(context.pendingDefinitions).toEqual([]);
    const result = executeArchitecturalTool("execute_construction_program", {}, context);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.counts).toBeDefined();
    const direct: ArchitecturalToolContext = { sourceCount: 0 };
    expect(executeArchitecturalTool("create_reusable_assembly", { definition }, direct).ok).toBe(true);
    expect(executeArchitecturalTool("execute_construction_program", { plan: bare }, direct).ok).toBe(true);
    expect(direct.compiledPlan?.programs?.definitions[0]).toEqual(definition);
  });
  it("retrieves a saved custom assembly without exposing a mutable source or changing the model", () => {
    const plan = assembly();
    const context = { sourceCount: 0, savedPlan: plan };
    const list = executeArchitecturalTool("inspect_reusable_assemblies", {}, context);
    expect(list).toMatchObject({ ok: true, data: { definitions: [{ key: "branch" }, { key: "cluster" }] } });
    const result = executeArchitecturalTool("inspect_reusable_assemblies", { key: "branch" }, context);
    if (!result.ok) throw new Error(result.error);
    const definition = result.data.definition as NonNullable<ConstructionPlan["programs"]>["definitions"][number];
    const reused = assembly();
    reused.programs = { definitions: [structuredClone(definition)], instances: [
      { key: "newbay", definition: "branch", at: [8, 2], scale: 0.5, arguments: [{ name: "reach", value: 2 }] },
    ] };
    const compiled = compileConstruction(reused, 0);
    expect(compiled.geometry?.forms?.find(({ id }) => id === "prog.newbay.beam")).toMatchObject({ width: 2.1, assemblyId: "prog.newbay" });
    definition.label = "Changed copy";
    expect(plan.programs!.definitions[0].label).toBe("Forked canopy branch");
    expect(executeArchitecturalTool("inspect_reusable_assemblies", { key: "missing" }, context).ok).toBe(false);
    expect(executeArchitecturalTool("inspect_reusable_assemblies", {}, { sourceCount: 0 }).ok).toBe(false);
  });
  it("compiles user-defined geometry through nested transforms, dimensions and supports with stable IDs", () => {
    const plan = assembly();
    const result = compileConstruction(plan, 0);
    if (!result.geometry) throw new Error(result.issues.join("\n"));
    const model = result.geometry;
    const first = model.forms!.find(({ id }) => id === "prog.left.wing.beam");
    const child = model.forms!.find(({ id }) => id === "prog.left.wing.cup");
    expect(first).toMatchObject({ width: 4.2, base: 3, assemblyId: "prog.left.wing" });
    expect(child).toMatchObject({ base: 3.3, restsOn: first?.id });
    if (first?.kind !== "sweep") throw new Error("Expected sweep.");
    expect(first.spine.points[0]).toEqual([4, 0]);
    if (first.spine.curve !== "bezier") throw new Error("Expected a Bézier spine.");
    expect(first.spine.points[3][0]).toBeCloseTo(2);
    expect(first.spine.points[3][1]).toBeCloseTo(-3);
    expect(model.forms!.find(({ id }) => id === "prog.left-2.wing.beam")).toMatchObject({ spine: { points: [[10, 0], [10, -1], [9, -2], [8, -3]] } });
    expect(model.forms!.find(({ id }) => id === "prog.right.beam")).toMatchObject({ width: 1.1, height: 0.15 });
    expect(model.assemblies!.find(({ id }) => id === "prog.left.wing")).toMatchObject({ parentId: "prog.left" });
    const scene = buildReferenceScene(model, { textures: false });
    expect(scene.object.getObjectByProperty("name", first.label)?.children.length).toBeGreaterThan(0);
    expect(compileConstruction(ConstructionPlan.parse(JSON.parse(JSON.stringify(plan))), 0).geometry).toEqual(model);
    const operation = { kind: "set_form_parameter", formId: first.id, parameter: "width", value: 4.6 } as const;
    const edited = applyOperations(model, [operation], { selection: ["prog.left"] });
    if (!edited.ok) throw new Error(JSON.stringify(edited.refusals));
    expect(edited.model.forms!.find(({ id }) => id === "prog.left-2.wing.beam")).toEqual(model.forms!.find(({ id }) => id === "prog.left-2.wing.beam"));
    expect(edited.model.forms!.find(({ id }) => id === first.id)).toMatchObject({ id: first.id, width: 4.6 });
    expect(applyOperations(model, [operation], { selection: ["prog.right"] }).ok).toBe(false);
    const confirmed = { ...model, forms: model.forms!.map((form) => form.id === first.id
      ? { ...form, provenance: "confirmed" as const } : form) };
    expect(applyOperations(confirmed, [operation], { selection: ["prog.left"] }).ok).toBe(false);
  });

  it("fails atomically on recursion, missing bounds and excessive expansion", () => {
    const cyclic = assembly();
    cyclic.programs!.definitions[0].instances = [{ key: "back", definition: "cluster", at: [0, 0] }];
    expect(compileConstruction(cyclic, 0)).toMatchObject({ geometry: null, issues: expect.arrayContaining([expect.stringMatching(/cycle/)]) });
    const invalid = assembly();
    invalid.programs!.instances[0].arguments![0].value = 8;
    expect(compileConstruction(invalid, 0)).toMatchObject({ geometry: null, issues: expect.arrayContaining([expect.stringMatching(/invalid value/)]) });
    const excessive = assembly();
    excessive.programs!.instances[0].linear!.count = 16;
    excessive.programs!.definitions[1].instances![0].linear = { count: 4, step: [0, 6] };
    expect(compileConstruction(excessive, 0)).toMatchObject({ geometry: null, issues: expect.arrayContaining([expect.stringMatching(/40-assembly/)]) });
    expect(ConstructionPlan.safeParse({ ...assembly(), programs: { ...assembly().programs, script: "run arbitrary code" } }).success).toBe(false);
  });
});
