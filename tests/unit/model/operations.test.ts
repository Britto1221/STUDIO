import { describe, expect, it } from "vitest";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { buildingFromSketch } from "@/lib/geometry/building";
import { SketchModel, type Geometry } from "@/lib/vision/schemas";
import { applyOperations, changedTargets, interpretRequest, normaliseOperation, normaliseWireInput, WireOperation, type ModelOperation } from "@/lib/model/operations";
import { materialColour } from "@/lib/model/materials";
import { exteriorSide } from "@/lib/geometry/exterior-side";

// The operation layer is tested on a real building from the school fixture, not on a toy rectangle.
const base = (): Geometry => buildingFromSketch(SketchModel.parse(trace.model), [trace.aspect]).geometry!;

describe("a plan changes only its own targets", () => {
  it("expands loft stages and stores custom face triples as editable indexed geometry", () => {
    const before = base();
    const args = [
      { kind: "add_form", id: "blade-loft", name: "Offset tapered loft", role: "shell", formKind: "loft", base: 1,
        outline: [[0, 0], [4, 0], [4, 2], [0, 2]], profilePivot: [0, 0],
        profileStages: [{ elevation: 0 }, { elevation: 3, offset: [2, 1], scaleX: 0.5, rotationDeg: 90 }] },
      { kind: "add_form", id: "mesh-fin", name: "Triangular fin", role: "custom", formKind: "mesh", base: 2,
        vertices: [[0, 0, 0], [1, 0, 0], [0, 0, 1]], faces: [[0, 1, 2]] },
    ];
    const operations = args.map((input) => {
      const result = normaliseOperation(WireOperation.parse(input));
      if (!result.ok) throw new Error(result.message);
      return result.operation;
    });
    const output = applyOperations(before, operations, { provenance: "proposed" });
    if (!output.ok) throw new Error(JSON.stringify(output.refusals));
    const loft = output.model.forms?.find(({ id }) => id === "blade-loft");
    expect(loft?.kind === "loft" && loft.profiles[1]).toMatchObject({
      elevation: 3, outline: [[2, 1], [expect.closeTo(2), 3], [expect.closeTo(0), 3], [0, expect.closeTo(1)]],
    });
    expect(output.model.forms?.find(({ id }) => id === "mesh-fin")).toMatchObject({ indices: [0, 1, 2] });
    expect(changedTargets(before, output.model)).toEqual(["blade-loft", "mesh-fin"]);
    expect(normaliseOperation(WireOperation.parse({ ...args[1], faces: [[0, 1, 3]] }))).toMatchObject({ ok: false });
  });

  it("refuses disconnected planar results and mismatched solid extents without discarding geometry", () => {
    const before = base();
    before.forms = [
      { id: "solid", label: "Solid", kind: "extrude", role: "custom", base: 0, height: 6, provenance: "proposed",
        outline: [[0, 0], [8, 0], [8, 5], [0, 5]] },
      { id: "cutter", label: "Partial-height cutter", kind: "extrude", role: "custom", base: 1, height: 2, provenance: "proposed",
        outline: [[3, -1], [4, -1], [4, 6], [3, 6]] },
    ];
    const original = structuredClone(before);
    expect(applyOperations(before, [{ kind: "boolean_form", formId: "solid", operation: "difference", toolFormId: "cutter" }]))
      .toMatchObject({ ok: false, refusals: [{ message: expect.stringContaining("full subject height") }] });
    expect(applyOperations(before, [{ kind: "boolean_form", formId: "solid", operation: "difference", cutterOutline: [[3, -1], [4, -1], [4, 6], [3, 6]] }]))
      .toMatchObject({ ok: false, refusals: [{ message: expect.stringContaining("separate islands") }] });
    expect(before).toEqual(original);
  });
  it("intersects straight solids in height and joins matching stacked prisms", () => {
    const model = base();
    const prism = (id: string, base: number, x: number): NonNullable<Geometry["forms"]>[number] => ({
      id, label: id, kind: "extrude", role: "custom", base, height: 3, provenance: "proposed",
      outline: [[x,0],[x+4,0],[x+4,2],[x,2]],
    });
    model.forms = [prism("block",0,0), prism("tool",2,1)];
    const op = { kind: "boolean_form", formId: "block", toolFormId: "tool", removeToolForm: true } as const;
    const result = applyOperations(model, [{ ...op, operation: "intersection" }]);
    expect(result.ok && result.model.forms).toMatchObject([{ id: "block", base: 2, height: 1, outline: [[1,0],[4,0],[4,2],[1,2]] }]);
    model.forms[1] = prism("tool",3,0);
    const joined = applyOperations(model, [{ ...op, operation: "union" }]);
    expect(joined.ok && joined.model.forms).toMatchObject([{ id: "block", base: 0, height: 6 }]);
    model.forms[1] = prism("tool",4,0);
    expect(applyOperations(model, [{ ...op, operation: "union" }]).ok).toBe(false);
  });

  it("closes a stepped cover without changing its hosts and rejects a non-overlapping cover", () => {
    const before = base();
    const cover = (id: string, x: number, base: number): NonNullable<Geometry["forms"]>[number] => ({
      id, label: id, kind: "extrude", role: "canopy", provenance: "proposed", base, height: 0.2,
      outline: [[x, -2], [x + 2, -2], [x + 2, 0], [x, 0]],
    });
    before.forms = [cover("lower", 0, 3), cover("upper", 1, 3.35), cover("remote", 4, 3.35)];
    const join = { kind: "add_roof_junction", id: "flashing", roofId: "lower", adjoiningId: "upper" } as const;
    const result = applyOperations(before, [join]);
    expect(result).toMatchObject({ ok: true });
    if (result.ok) {
      expect(changedTargets(before, result.model)).toEqual(["flashing"]);
      expect(result.model.forms?.at(-1)).toMatchObject({ base: expect.closeTo(3.19), roofJunction: { roofId: "lower", adjoiningId: "upper" } });
      expect(result.model.forms?.slice(0, -1)).toEqual(before.forms);
    }
    expect(applyOperations(before, [{ ...join, adjoiningId: "remote" }])).toMatchObject({ ok: false });
    expect(applyOperations(before, [join], { selection: ["remote"] })).toMatchObject({ ok: false });
  });

  it("rejects a drainage segment crossing a courtyard notch and accepts a route around it", () => {
    const before = base();
    before.roof = { kind: "flat", pitchDeg: 0, outline: [[0, 0], [10, 0], [10, 8], [8, 8], [8, 3], [6, 3], [6, 8], [0, 8]],
      holes: [[[2, 0.7], [3.5, 0.7], [3.5, 1.8], [2, 1.8]]] };
    const apply = (path: Geometry["floor"]) => applyOperations(before, [{ kind: "set_roof_drainage", routes: [{ label: "Drain", path }] }]);
    expect(apply([[1, 5], [10, 5]])).toMatchObject({ ok: false, refusals: [{ message: expect.stringContaining("continuous path") }] });
    expect(apply([[1, 1.2], [10, 1.2]])).toMatchObject({ ok: false, refusals: [{ message: expect.stringContaining("continuous path") }] });
    const path: Geometry["floor"] = [[1, 5], [5.8, 2.5], [8.2, 2.5], [10, 5]];
    const result = apply(path);
    expect(result).toMatchObject({ ok: true, model: { roof: { drainage: [{ label: "Drain", path }] } } });
    if (result.ok) expect(changedTargets(before, result.model)).toEqual(["roof"]);
  });

  it("allows a selected façade wall to override the building's glazing without changing other walls", () => {
    const before = base();
    const wall = before.walls.find((item) => !item.curveOffset && exteriorSide(item, before))!;
    const wire = WireOperation.parse({ kind: "set_facade", wallId: wall.id, facadeField: "glazing", option: "lattice" });
    const edit = normaliseOperation(wire);
    expect(edit.ok).toBe(true);
    if (!edit.ok) return;
    const result = applyOperations(before, [edit.operation], { selection: [wall.id] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(changedTargets(before, result.model)).toEqual([wall.id]);
    expect(result.model.walls.find(({ id }) => id === wall.id)?.facade).toEqual({ glazing: "lattice", provenance: "confirmed" });
    expect(applyOperations(result.model, [edit.operation], { selection: [wall.id] })).toMatchObject({
      ok: false, refusals: [{ needsConfirmation: true, elementIds: [wall.id] }],
    });
    expect(applyOperations(before, [{ kind: "set_facade", facadeField: "glazing", option: "lattice" }], { selection: [wall.id] })).toMatchObject({
      ok: false, refusals: [{ elementIds: ["facade"] }],
    });
  });

  it("changing one wall's height touches that wall and nothing else", () => {
    const before = base();
    const target = before.walls[0]!.id;
    const result = applyOperations(before, [{ kind: "set_wall_height", wallId: target, height: 4.2 }]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(changedTargets(before, result.model)).toEqual([target]);
    expect(result.model.walls.find((w) => w.id === target)?.height).toBe(4.2);
    expect(result.model.revision).toBe((before.revision ?? 0) + 1);
  });

  it("a surface material changes only that surface, and its colour comes from the material table", () => {
    const before = base();
    const result = applyOperations(before, [{ kind: "set_surface_material", surface: "floor", material: "stone" }]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(changedTargets(before, result.model)).toEqual(["surface:floor"]);
    expect(result.model.materials.floor).toBe(materialColour("stone"));
    expect(result.model.walls).toEqual(before.walls);
  });

  it("removing a wall also removes its openings, and reports them as targets", () => {
    const before = base();
    const opening = before.openings[0];
    if (!opening) return;
    const result = applyOperations(before, [{ kind: "remove_wall", wallId: opening.wallId, acknowledge: true }]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const changed = changedTargets(before, result.model);
    expect(changed).toContain(opening.wallId);
    expect(changed).toContain(opening.id);
    // The room that listed the wall stops listing it; nothing else changes.
    expect(changed.every((id) => id === opening.wallId || before.openings.some((o) => o.id === id && o.wallId === opening.wallId) || before.walls.some((w) => w.id === id)
      || (before.rooms ?? []).some((room) => room.id === id && room.wallIds.includes(opening.wallId)))).toBe(true);
  });
});

describe("confirmed architecture", () => {
  const confirmedModel = () => {
    const model = base();
    model.walls[0]!.provenance = "confirmed";
    return model;
  };

  it("refuses a change to a confirmed wall without acknowledgement, and asks for confirmation", () => {
    const model = confirmedModel();
    const id = model.walls[0]!.id;
    const result = applyOperations(model, [{ kind: "set_wall_height", wallId: id, height: 4 }]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.refusals[0]).toMatchObject({ index: 0, needsConfirmation: true, elementIds: [id] });
  });

  it("applies the same change once the user has acknowledged it", () => {
    const model = confirmedModel();
    const id = model.walls[0]!.id;
    const result = applyOperations(model, [{ kind: "set_wall_height", wallId: id, height: 4, acknowledge: true }]);
    expect(result.ok).toBe(true);
  });

  it("refuses a removal of a confirmed wall without acknowledgement", () => {
    const model = confirmedModel();
    const result = applyOperations(model, [{ kind: "remove_wall", wallId: model.walls[0]!.id }]);
    expect(result.ok).toBe(false);
  });
});

describe("plans are atomic", () => {
  it("when one operation is refused, nothing is applied and the input is not mutated", () => {
    const model = base();
    const snapshot = structuredClone(model);
    const id = model.walls[1]!.id;
    const result = applyOperations(model, [
      { kind: "set_wall_height", wallId: id, height: 3.6 },
      { kind: "move_wall_end", wallId: "no-such-wall", end: "b", to: [1, 1] },
    ]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.refusals.map((r) => r.index)).toEqual([1]);
    expect(model).toEqual(snapshot);
  });
});

describe("openings and new walls are checked against the wall", () => {
  it("refuses an opening wider than its wall", () => {
    const model = base();
    const wall = model.walls[0]!;
    const length = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
    const result = applyOperations(model, [{ kind: "add_opening", wallId: wall.id, openingKind: "window", offset: 0, width: length + 1, height: 1, sill: 0.9 }]);
    expect(result.ok).toBe(false);
  });

  it("refuses an opening that overlaps an existing one on the same wall", () => {
    const model = base();
    const opening = model.openings[0];
    if (!opening) return;
    const result = applyOperations(model, [{ kind: "add_opening", wallId: opening.wallId, openingKind: "window", offset: opening.offset, width: 0.5, height: 1, sill: 0.9 }]);
    expect(result.ok).toBe(false);
  });

  it("adds a wall with a fresh id, then an opening on it", () => {
    const model = base();
    const ops: ModelOperation[] = [
      { kind: "add_wall", id: "wall-new", a: [0, -5], b: [4, -5], thickness: 0.2, height: 3 },
      { kind: "add_opening", id: "door-new", wallId: "wall-new", openingKind: "door", offset: 1, width: 0.9, height: 2.1, sill: 0 },
    ];
    const result = applyOperations(model, ops);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.applied.map((a) => a.kind)).toEqual(["add_wall", "add_opening"]);
    expect(result.model.walls.some((w) => w.id === "wall-new")).toBe(true);
    expect(result.model.openings.some((o) => o.id === "door-new" && o.wallId === "wall-new")).toBe(true);
  });

  it("refuses a new wall whose id is already used", () => {
    const model = base();
    const taken = model.walls[0]!.id;
    const result = applyOperations(model, [{ kind: "add_wall", id: taken, a: [0, -5], b: [4, -5], thickness: 0.2, height: 3 }]);
    expect(result.ok).toBe(false);
  });

  it("adds a curved glazed wall and hosts an opening past the chord distance", () => {
    const result = applyOperations(base(), [
      { kind: "add_wall", id: "curved", a: [0, -5], b: [4, -5], thickness: 0.2, height: 3, curveOffset: 2, glazed: true },
      { kind: "add_opening", wallId: "curved", openingKind: "window", offset: 4.3, width: 0.8, height: 1, sill: 1 },
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.model.walls.at(-1)).toMatchObject({ id: "curved", glazed: true, curveOffset: 2 });
  });

  it("refuses a new wall shorter than 5 cm", () => {
    const result = applyOperations(base(), [{ kind: "add_wall", a: [0, 0], b: [0.01, 0], thickness: 0.2, height: 3 }]);
    expect(result.ok).toBe(false);
  });
});

describe("the interpreter's output is validated before anything can apply", () => {
  it("drops null fields and rejects an unknown kind", () => {
    const good = normaliseOperation({ kind: "set_roof", roofKind: "gable", pitchDeg: 30, a: null, wallId: null } as WireOperation);
    expect(good.ok).toBe(true);
    expect(WireOperation.safeParse({ kind: "run_code" }).success).toBe(false);
    const bad = normaliseOperation({ kind: "run_code" } as unknown as WireOperation);
    expect(bad.ok).toBe(false);
  });

  it("rejects a material outside the table", () => {
    const result = normaliseOperation({ kind: "set_surface_material", surface: "walls", material: "gold" } as unknown as WireOperation);
    expect(result.ok).toBe(false);
  });

  it("interprets a request into a validated plan, and puts the model's ids in the prompt", async () => {
    const model = base();
    const seen: string[] = [];
    const result = await interpretRequest(model, "raise the first wall to 3.9 m", async ({ user }) => {
      seen.push(user);
      return { operations: [{ kind: "set_wall_height", wallId: model.walls[0]!.id, height: 3.9 }], summary: "Raises one wall.", unsupported: ["add a room called study"] };
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(seen[0]).toContain(model.walls[0]!.id);
    expect(result.unsupported).toEqual(["add a room called study"]);
    expect(applyOperations(model, result.operations).ok).toBe(true);
  });

  it("returns a refusal with no operations when the output is malformed, without calling anything", async () => {
    const result = await interpretRequest(base(), "anything", async () => ({ operations: "not a list" }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toMatch(/Nothing was changed/);
  });

  it("refuses the whole plan when one operation is unknown", async () => {
    const result = await interpretRequest(base(), "anything", async () => ({
      operations: [{ kind: "set_roof", roofKind: "flat", pitchDeg: 0 }, { kind: "delete_everything" }],
      summary: "", unsupported: [],
    }));
    expect(result.ok).toBe(false);
  });
});

describe("named architectural elements", () => {
  it("add_concept expands a chhatri into a base, columns and a dome, each seated on the last", () => {
    const before = base();
    const roof = before.levels!.at(-1)!;
    const result = applyOperations(before, [{ kind: "add_concept", id: "chhatri-ne", concept: "chhatri", center: [2, 2], size: 3, levelId: roof.id, base: roof.height }]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const parts = result.model.forms!.filter(({ id }) => id.startsWith("chhatri-ne"));
    expect(parts.map(({ label }) => label)).toEqual(["Chhatri base", "Chhatri columns", "Chhatri dome"]);
    expect(parts[1].restsOn).toBe(parts[0].id);
    expect(parts[2].restsOn).toBe(parts[1].id);
    expect(parts[0].base).toBeCloseTo(roof.base + roof.height);
    expect(parts[1].base).toBeGreaterThan(parts[0].base);
    expect(result.model.assemblies).toContainEqual({ id: "chhatri-ne", label: "Chhatri", role: "secondary-mass" });
    expect(changedTargets(before, result.model).sort()).toEqual([...parts.map(({ id }) => id), "chhatri-ne"].sort());
    expect(result.applied[0].summary).toBe("Added Chhatri: base, columns, dome.");
  });

  it("add_concept takes an arch override, refuses unknown concepts, ids in use and missing supports", () => {
    const before = base();
    const arcade = applyOperations(before, [{ kind: "add_concept", concept: "arcade", center: [0, 0], length: 14, option: "ogee" }]);
    expect(arcade.ok && arcade.model.forms!.at(-1)!.kind === "component" && (arcade.model.forms!.at(-1) as { component: { arch: string } }).component.arch).toBe("ogee");
    expect(applyOperations(before, [{ kind: "add_concept", concept: "rhythm", center: [0, 0] }]).ok).toBe(false);
    expect(applyOperations(before, [{ kind: "add_concept", concept: "chhatri", center: [0, 0], restsOn: "nope" }]).ok).toBe(false);
    expect(applyOperations(before, [{ kind: "add_concept", id: before.walls[0].id, concept: "minaret", center: [0, 0] }]).ok).toBe(false);
  });

  it("the flat wire form of add_concept normalises", () => {
    const wire = WireOperation.parse({ kind: "add_concept", concept: "minaret", center: [3, 4], size: 5, rotation: null, restsOn: null });
    const checked = normaliseOperation(wire);
    expect(checked.ok && checked.operation).toEqual({ kind: "add_concept", concept: "minaret", center: [3, 4], size: 5 });
  });
});

it("add_concept names a missing extent instead of guessing it", () => {
  const result = applyOperations(base(), [{ kind: "add_concept", concept: "arcade", center: [0, 0] }]);
  expect(!result.ok && result.refusals[0].message).toMatch(/length is needed/);
});

describe("massing additions, parametric programs, and custom forms", () => {
  it("add_mass adds an attached wing without mutating existing walls or slabs", () => {
    const before = base();
    const xs = before.floor.map(([x]) => x), ys = before.floor.map(([, y]) => y);
    const maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const result = applyOperations(before, [{
      kind: "add_mass",
      id: "north-wing",
      label: "North wing",
      outline: [[maxX, minY], [maxX + 6, minY], [maxX + 6, maxY], [maxX, maxY]],
      roof: "barrel",
      rise: 2,
      bay: 3,
      material: "stone",
    }]);
    expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
    if (!result.ok) return;
    const changed = changedTargets(before, result.model);
    expect(changed.every((id) => id.startsWith("north-wing"))).toBe(true);
    expect(result.model.walls.length).toBeGreaterThan(before.walls.length);
    expect(result.model.forms?.some((f) => f.id.startsWith("north-wing") && f.kind === "loft")).toBe(true);
  });

  it("add_program and set_program_variable update modular assemblies selectively and respect confirmed locks", () => {
    const before = base();
    const added = applyOperations(before, [{
      kind: "add_program",
      key: "canopy",
      at: [2, -3],
      offset: 3,
      linear: { step: [4, 0], count: 3 },
      arguments: [{ name: "span", value: 4 }],
      definition: {
        key: "baytruss",
        label: "Canopy Bay",
        role: "roof-system",
        variables: [{ name: "span", initial: 4, min: 2, max: 12 }],
        forms: [{
          key: "rib",
          form: {
            kind: "sweep",
            role: "truss",
            label: "Truss Rib",
            curve: "polyline",
            points: [[0, 0], [0, 4]],
            width: 0.3,
            height: 0.45,
          },
          bindings: [{ field: "width", expr: "span * 0.08" }],
        }],
      },
    }]);
    expect(added, JSON.stringify(added)).toMatchObject({ ok: true });
    if (!added.ok) return;
    const formBefore = added.model.forms?.find((f) => f.id.startsWith("prog.canopy."));
    expect(formBefore).toBeDefined();
    if (!formBefore) return;
    expect(formBefore.kind).toBe("sweep");
    if (formBefore.kind === "sweep") expect(formBefore.width).toBeCloseTo(0.32, 3);

    // Changing a variable on a confirmed program requires acknowledgement.
    const refused = applyOperations(added.model, [{
      kind: "set_program_variable",
      instanceKey: "canopy",
      variable: "span",
      value: 8,
    }]);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.refusals[0].needsConfirmation).toBe(true);

    const updated = applyOperations(added.model, [{
      kind: "set_program_variable",
      instanceKey: "canopy",
      variable: "span",
      value: 8,
      acknowledge: true,
    }]);
    expect(updated, JSON.stringify(updated)).toMatchObject({ ok: true });
    if (!updated.ok) return;
    const changed = changedTargets(added.model, updated.model);
    expect(changed.every((id) => id === "programs" || id.startsWith("prog.canopy"))).toBe(true);
    const formAfter = updated.model.forms?.find((f) => f.id.startsWith("prog.canopy."));
    if (formAfter?.kind === "sweep") expect(formAfter.width).toBeCloseTo(0.64, 3);
  });

  it("edits extrude parameters while honestly describing custom-mesh edit limits", () => {
    const withForms = applyOperations(base(), [
      {
        kind: "add_form",
        form: {
          id: "core-shaft", label: "Core", role: "core", kind: "extrude", base: 0,
          outline: [[0, 0], [3, 0], [3, 3], [0, 3]], height: 6, taper: 1, twist: 0, provenance: "proposed",
        },
      },
      {
        kind: "add_form",
        form: {
          id: "sculpt-mesh", label: "Sculpt", role: "custom", kind: "mesh", base: 0, sourceProgram: "test-prog",
          vertices: [[0, 0, 0], [2, 0, 0], [1, 1, 2]], indices: [0, 1, 2], provenance: "proposed",
        },
      },
    ]);
    expect(withForms, JSON.stringify(withForms)).toMatchObject({ ok: true });
    if (!withForms.ok) return;
    const twisted = applyOperations(withForms.model, [{ kind: "set_form_parameter", formId: "core-shaft", parameter: "twist", value: 30, acknowledge: true }]);
    expect(twisted, JSON.stringify(twisted)).toMatchObject({ ok: true });
    if (twisted.ok) {
      const f = twisted.model.forms?.find((item) => item.id === "core-shaft");
      expect(f?.kind === "extrude" && f.twist).toBe(30);
    }
    const meshMove = applyOperations(withForms.model, [{ kind: "move_form_point", formId: "sculpt-mesh", pointIndex: 0, to: [1, 1], acknowledge: true }]);
    expect(meshMove.ok).toBe(false);
    if (!meshMove.ok) expect(meshMove.refusals[0].message).toMatch(/custom indexed mesh geometry/i);
  });

  it("composes high-level architectural systems, entrances, double-height voids, bridges, and side facade zones", () => {
    const start = base();
    const firstLevel = start.levels![0].id;
    const withUpper = applyOperations(start, [
      {
        kind: "add_level",
        name: "Upper",
        height: 3.4,
        copyFromLevelId: firstLevel,
      },
    ], { provenance: "proposed" });
    expect(withUpper.ok, JSON.stringify(withUpper)).toBe(true);
    if (!withUpper.ok) return;
    const upperLevel = withUpper.model.levels!.find((l) => l.name === "Upper")!.id;
    const ground = applyOperations(withUpper.model, [
      {
        kind: "add_mass",
        id: "atelier-wing",
        bounds: { x: 24, y: 0, width: 12, depth: 10 },
        courtyardInset: 2.5,
        detached: true,
        fromLevelId: firstLevel,
        toLevelId: upperLevel,
        material: "sandstone",
      },
    ], { provenance: "proposed" });
    expect(ground.ok, JSON.stringify(ground)).toBe(true);
    if (!ground.ok) return;

    const multi = applyOperations(ground.model, [
      {
        kind: "develop_facade_zone",
        side: "front",
        levelId: firstLevel,
        treatment: { reveal: 0.25, fins: 0.35, cornice: "band" },
        material: "terracotta",
      },
      {
        kind: "develop_entrance",
        id: "civic-entry",
        side: "front",
        canopyDepth: 2.5,
        ramp: true,
        material: "timber",
      },
      {
        kind: "compose_architectural_assembly",
        id: "front-jaali",
        system: "continuous-jaali",
        side: "front",
        levelId: upperLevel,
        pattern: "star-cross",
        material: "terracotta",
        saveRecipe: true,
      },
      {
        kind: "compose_architectural_assembly",
        id: "forecourt",
        system: "civic-forecourt",
        outline: [[-6, -16], [6, -16], [6, -10], [-6, -10]],
      },
      {
        kind: "add_connecting_bridge",
        id: "studio-skybridge",
        from: [12, 0],
        to: [18, 0],
        levelId: upperLevel,
        width: 2.4,
        glazed: true,
      },
    ], { provenance: "proposed" });
    expect(multi.ok, JSON.stringify(multi)).toBe(true);
    if (!multi.ok) return;
    expect(multi.model.assemblies?.map((a) => a.id)).toEqual(
      expect.arrayContaining(["civic-entry", "front-jaali", "forecourt", "studio-skybridge"]),
    );
    expect(multi.model.programs?.definitions.some((d) => d.key === "frontjaal")).toBe(true);
    expect(multi.model.forms?.some((f) => f.kind === "component" && f.component.type === "ramp")).toBe(true);

    // compose_double_height_space carves upper slabs and adds balustrade + skylight.
    const atrium = applyOperations(multi.model, [
      {
        kind: "compose_double_height_space",
        id: "wing-atrium",
        fromLevelId: firstLevel,
        toLevelId: upperLevel,
        outline: [[18.3, -3.5], [20.2, -3.5], [20.2, 3.5], [18.3, 3.5]],
        skylight: true,
      },
    ], { provenance: "proposed" });
    expect(atrium.ok, JSON.stringify(atrium)).toBe(true);
    if (!atrium.ok) return;
    expect(atrium.model.forms?.some((f) => f.id === "wing-atrium-rail-2")).toBe(true);
  });

  it("cuts multi-slab stair voids transactionally across overlapping upper floor plates", () => {
    const rect = [[0, 0], [16, 0], [16, 12], [0, 12]] as [number, number][];
    const start: Geometry = {
      ...base(),
      floor: rect,
      walls: [
        { id: "w1", a: [0, 0], b: [16, 0], height: 3.4, thickness: 0.3, levelId: "level-1", provenance: "proposed" },
        { id: "w2", a: [16, 0], b: [16, 12], height: 3.4, thickness: 0.3, levelId: "level-1", provenance: "proposed" },
        { id: "w3", a: [16, 12], b: [0, 12], height: 3.4, thickness: 0.3, levelId: "level-1", provenance: "proposed" },
        { id: "w4", a: [0, 12], b: [0, 0], height: 3.4, thickness: 0.3, levelId: "level-1", provenance: "proposed" },
        { id: "w5", a: [0, 0], b: [16, 0], base: 3.4, height: 3.2, thickness: 0.3, levelId: "level-2", provenance: "proposed" },
        { id: "w6", a: [16, 0], b: [16, 12], base: 3.4, height: 3.2, thickness: 0.3, levelId: "level-2", provenance: "proposed" },
        { id: "w7", a: [16, 12], b: [0, 12], base: 3.4, height: 3.2, thickness: 0.3, levelId: "level-2", provenance: "proposed" },
        { id: "w8", a: [0, 12], b: [0, 0], base: 3.4, height: 3.2, thickness: 0.3, levelId: "level-2", provenance: "proposed" },
      ],
      openings: [],
      rooms: [],
      stairs: [],
      levels: [
        { id: "level-1", name: "Ground", base: 0, height: 3.4 },
        { id: "level-2", name: "Upper", base: 3.4, height: 3.2 },
      ],
      slabs: [
        { id: "level-1-slab", label: "Ground slab", spaceId: "ground", levelId: "level-1", base: 0, thickness: 0.25, outline: rect, provenance: "proposed" },
        { id: "level-2-slab", label: "Upper primary", spaceId: "upper", levelId: "level-2", base: 3.4, thickness: 0.25, outline: rect, provenance: "proposed" },
        { id: "mass-1-overlap-slab", label: "Upper overlap", spaceId: "mass-1-overlap", levelId: "level-2", base: 3.4, thickness: 0.25, outline: [[4, 2], [14, 2], [14, 10], [4, 10]], provenance: "proposed" },
      ],
    };

    const stairRes = applyOperations(start, [
      {
        kind: "add_stair",
        id: "atrium-stair",
        name: "Atrium stair",
        fromLevelId: "level-1",
        upperSlabId: "level-2-slab",
        path: [[2.5, 6], [8.5, 6]],
        width: 1.2,
        opening: [[4.1, 5.2], [8.8, 5.2], [8.8, 6.8], [4.1, 6.8]],
      },
    ]);
    expect(stairRes.ok, JSON.stringify(stairRes)).toBe(true);
    if (!stairRes.ok) return;
    const updatedPrimary = stairRes.model.slabs!.find((s) => s.id === "level-2-slab")!;
    const updatedOverlap = stairRes.model.slabs!.find((s) => s.id === "mass-1-overlap-slab")!;
    expect(updatedPrimary.holes?.length).toBe(1);
    expect(updatedOverlap.holes?.length).toBe(1);
    expect(stairRes.applied[0].summary).toMatch(/risers @.*tread.*min headroom/i);
  });

  it("supports general-purpose transform_form, array_form, boolean_form, and full WireOperation parity", () => {
    const start = base();
    // Create extrude base + dependent cap + cutter + array rib through WireOperation normalisation.
    const wired = [
      {
        kind: "add_form",
        id: "pavilion-core",
        name: "Sculptural Core",
        formKind: "extrude",
        role: "shell",
        base: 0,
        outline: [[-4, -4], [4, -4], [4, 4], [-4, 4]],
        height: 4,
        taper: 0.85,
        twist: 15,
      },
      {
        kind: "add_form",
        id: "core-lantern",
        name: "Core Lantern",
        formKind: "extrude",
        role: "roof",
        restsOn: "pavilion-core",
        outline: [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]],
        height: 1.2,
      },
      {
        kind: "add_form",
        id: "fin-rib",
        name: "Vertical Fin",
        formKind: "extrude",
        role: "screen",
        base: 0,
        outline: [[-6, -0.15], [-5.6, -0.15], [-5.6, 0.15], [-6, 0.15]],
        height: 3.2,
      },
    ].map((w) => {
      const parsed = normaliseOperation(WireOperation.parse(w));
      expect(parsed.ok, JSON.stringify(parsed)).toBe(true);
      if (!parsed.ok) throw new Error(parsed.message);
      return parsed.operation;
    });

    const created = applyOperations(start, wired, { provenance: "proposed" });
    expect(created.ok, JSON.stringify(created)).toBe(true);
    if (!created.ok) return;

    // 1. Boolean difference cuts an atrium notch inside pavilion-core.
    const carved = applyOperations(created.model, [
      {
        kind: "boolean_form",
        formId: "pavilion-core",
        operation: "difference",
        cutterOutline: [[-1, -1], [1, -1], [1, 1], [-1, 1]],
      },
    ], { provenance: "proposed" });
    expect(carved.ok, JSON.stringify(carved)).toBe(true);
    if (!carved.ok) return;
    const coreAfterCut = carved.model.forms!.find((f) => f.id === "pavilion-core")!;
    expect(coreAfterCut.kind === "extrude" && (coreAfterCut.holes?.length ?? 0) === 1).toBe(true);

    // 2. Transform rotates + lifts pavilion-core and keeps core-lantern seated on top.
    const moved = applyOperations(carved.model, [
      {
        kind: "transform_form",
        formId: "pavilion-core",
        translate: [1.5, 0, 0.5],
        rotationDeg: 25,
        scale: 1.2,
      },
    ], { provenance: "proposed" });
    expect(moved.ok, JSON.stringify(moved)).toBe(true);
    if (!moved.ok) return;
    const coreMoved = moved.model.forms!.find((f) => f.id === "pavilion-core")!;
    const lanternMoved = moved.model.forms!.find((f) => f.id === "core-lantern")!;
    expect(coreMoved.base).toBeCloseTo(0.5);
    expect(coreMoved.kind === "extrude" && coreMoved.height).toBeCloseTo(4.8);
    expect(lanternMoved.base).toBeCloseTo(5.3);

    // 3. Linear instanced array + radial standalone copies via WireOperation.
    const arrayedOps = [
      {
        kind: "array_form",
        formId: "fin-rib",
        mode: "linear",
        count: 5,
        step: [0, 1.5, 0],
        asInstances: true,
      },
    ].map((w) => {
      const parsed = normaliseOperation(WireOperation.parse(w));
      expect(parsed.ok, JSON.stringify(parsed)).toBe(true);
      if (!parsed.ok) throw new Error(parsed.message);
      return parsed.operation;
    });
    const arrayed = applyOperations(moved.model, arrayedOps, { provenance: "proposed" });
    expect(arrayed.ok, JSON.stringify(arrayed)).toBe(true);
    if (!arrayed.ok) return;
    const fin = arrayed.model.forms!.find((f) => f.id === "fin-rib")!;
    expect(fin.instances).toHaveLength(4);
  });

  it("preserves numeric-string identifiers and syncs add_stair / add_program / set_roof WireOperation fields", () => {
    const normalised = normaliseWireInput({
      kind: "add_stair",
      id: "101",
      name: "202",
      fromLevelId: "1",
      upperSlabId: "2",
      assemblyId: "3",
      width: "1.4",
    });
    expect(normalised.id).toBe("101");
    expect(normalised.name).toBe("202");
    expect(normalised.fromLevelId).toBe("1");
    expect(normalised.upperSlabId).toBe("2");
    expect(normalised.assemblyId).toBe("3");
    expect(normalised.width).toBe(1.4);

    const stairWire = WireOperation.parse({
      kind: "add_stair",
      id: "wire-stair",
      name: "Wire stair",
      fromLevelId: "level-1",
      upperSlabId: "level-2-slab",
      path: [[1, 1], [6, 1]],
      width: 1.2,
      opening: [[2, 0.3], [6.5, 0.3], [6.5, 1.7], [2, 1.7]],
    });
    const stairOp = normaliseOperation(stairWire);
    expect(stairOp.ok, JSON.stringify(stairOp)).toBe(true);

    const roofWire = WireOperation.parse({ kind: "set_roof", roofKind: "gable", pitchDeg: 18, slopeAxis: "y" });
    const roofOp = normaliseOperation(roofWire);
    expect(roofOp.ok, JSON.stringify(roofOp)).toBe(true);
    if (roofOp.ok && roofOp.operation.kind === "set_roof") {
      expect(roofOp.operation.slopeAxis).toBe("y");
    }
  });
});
