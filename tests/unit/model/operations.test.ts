import { describe, expect, it } from "vitest";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { buildingFromSketch } from "@/lib/geometry/building";
import { SketchModel, type Geometry } from "@/lib/vision/schemas";
import { applyOperations, changedTargets, interpretRequest, normaliseOperation, WireOperation, type ModelOperation } from "@/lib/model/operations";
import { materialColour } from "@/lib/model/materials";
import { exteriorSide } from "@/lib/geometry/exterior-side";

// The operation layer is tested on a real building from the school fixture, not on a toy rectangle.
const base = (): Geometry => buildingFromSketch(SketchModel.parse(trace.model), [trace.aspect]).geometry!;

describe("a plan changes only its own targets", () => {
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
});
