import { describe, expect, it } from "vitest";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { buildingFromSketch } from "@/lib/geometry/building";
import { SketchModel, type Geometry } from "@/lib/vision/schemas";
import { applyOperations, changedTargets, describeModel, interpretRequest, sanitisePlan, type OperationPlan, type WireOperation } from "@/lib/model/operations";

// Conversational edits: a plan from the model is validated, previewed and applied as one change. The language model
// is replaced by a fixed plan here, so these tests cover everything after the model call, which is what the user sees.
const base = (): Geometry => buildingFromSketch(SketchModel.parse(trace.model), [trace.aspect]).geometry!;
const plan = (operations: WireOperation[], unsupported: string[] = []): OperationPlan => ({ operations, summary: "Proposed change", unsupported });
const wire = (fields: Partial<WireOperation> & { kind: WireOperation["kind"] }): WireOperation => fields as WireOperation;

describe("the model description the interpreter reads", () => {
  it("names rooms by label and id, and walls by their space, so a request can refer to them", () => {
    const text = describeModel(base());
    const slab = base().slabs![0]!;
    expect(text).toContain(`room slab ${slab.id}: "${slab.label}" (space ${slab.spaceId})`);
    expect(text).toMatch(/wall \S+ \(space \S+\)/);
    expect(text).toContain("set_surface_material");
  });
});

describe("sanitising a model's plan before it is shown", () => {
  it("drops an operation that does not validate, names it, and keeps the rest", () => {
    const clean = sanitisePlan(plan([
      wire({ kind: "set_roof", roofKind: "gable", pitchDeg: 30 }),
      wire({ kind: "set_wall_height", wallId: "wall-1" }),
    ]));
    expect(clean.operations).toHaveLength(1);
    expect(clean.unsupported.some((line) => line.includes("Operation 2 was left out"))).toBe(true);
  });

  it("removes any acknowledgement the model wrote, because only the user can agree to a protected change", () => {
    const clean = sanitisePlan(plan([wire({ kind: "remove_wall", wallId: "x", acknowledge: true })]));
    expect(clean.operations[0]?.acknowledge).toBeUndefined();
  });

  it("keeps the unsupported list within its limit", () => {
    const many = Array.from({ length: 9 }, (_, i) => `request ${i}`);
    expect(sanitisePlan(plan([], many)).unsupported).toHaveLength(5);
  });
});

describe("a described change, from request to applied model", () => {
  it("a request the model cannot express is reported and changes nothing", async () => {
    const before = base();
    const interpreted = await interpretRequest(before, "Add another floor", async () => plan([], ["Adding a floor needs a level, which the model does not support yet."]));
    expect(interpreted.ok).toBe(true);
    if (!interpreted.ok) return;
    expect(interpreted.operations).toEqual([]);
    expect(interpreted.unsupported).toHaveLength(1);
  });

  it("changing only the roof leaves every wall, opening and room as it was", async () => {
    const before = base();
    const interpreted = await interpretRequest(before, "Preserve everything except the roof: make it a gable", async () =>
      plan([wire({ kind: "set_roof", roofKind: "gable", pitchDeg: 30 })]));
    expect(interpreted.ok).toBe(true);
    if (!interpreted.ok) return;
    const result = applyOperations(before, interpreted.operations);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(changedTargets(before, result.model)).toEqual(["roof"]);
    expect(result.model.walls).toEqual(before.walls);
    expect(result.model.openings).toEqual(before.openings);
  });

  it("a change to a confirmed wall is refused until the user acknowledges it, and then applies alone", async () => {
    const before = base();
    const wall = before.walls[0]!;
    before.walls[0] = { ...wall, provenance: "confirmed" };
    const interpreted = await interpretRequest(before, "Make the first wall 0.4 m taller", async () =>
      plan([wire({ kind: "set_wall_height", wallId: wall.id, height: wall.height + 0.4 })]));
    expect(interpreted.ok).toBe(true);
    if (!interpreted.ok) return;

    const refused = applyOperations(before, interpreted.operations);
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.refusals[0]).toMatchObject({ needsConfirmation: true, elementIds: [wall.id] });

    // The studio sets the acknowledgement only after the user ticks the confirmation.
    const acknowledged = interpreted.operations.map((op) => ({ ...op, acknowledge: true }) as typeof op);
    const applied = applyOperations(before, acknowledged);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(changedTargets(before, applied.model)).toEqual([wall.id]);
  });

  it("a plan with one refused operation changes nothing at all", async () => {
    const before = base();
    const interpreted = await interpretRequest(before, "Two changes, one of them impossible", async () => plan([
      wire({ kind: "set_roof", roofKind: "flat", pitchDeg: 0 }),
      wire({ kind: "remove_opening", openingId: "does-not-exist" }),
    ]));
    expect(interpreted.ok).toBe(true);
    if (!interpreted.ok) return;
    const result = applyOperations(before, interpreted.operations);
    expect(result.ok).toBe(false);
  });
});
