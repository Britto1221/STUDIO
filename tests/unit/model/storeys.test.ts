import { describe, expect, it } from "vitest";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import pergolaTrace from "../../fixtures/sketches/school-pergola-plan.trace.json";
import { buildingFromSketch } from "@/lib/geometry/building";
import { validateGeometry } from "@/lib/geometry/validate";
import { applyOperations, changedTargets, normaliseOperation, selectionScope, type ModelOperation } from "@/lib/model/operations";
import { pascalSceneFromGeometry } from "@/lib/pascal/scene";
import { SketchModel, type Geometry } from "@/lib/vision/schemas";

// Operations on a real reconstructed building (the hand-traced school fixture), not a toy box. Every result must
// validate, change only what it says, and keep confirmed architecture unless the user agreed.

const school = (): Geometry => buildingFromSketch(SketchModel.parse(trace.model), [trace.aspect]).geometry!;
const run = (model: Geometry, ops: ModelOperation[], selection?: string[]) => applyOperations(model, ops, { selection });

function twoStoreys() {
  const before = school();
  const result = run(before, [{ kind: "add_level", name: "First floor", copyFromLevelId: before.levels![0].id }]);
  if (!result.ok) throw new Error(result.refusals[0].message);
  return result.model;
}

describe("storeys", () => {
  it("adds a storey above the top one, copying a storey's layout as assumed geometry", () => {
    const before = school();
    const ground = before.levels![0];
    const after = twoStoreys();
    const first = after.levels!.find((level) => level.name === "First floor")!;
    expect(first.base).toBeCloseTo(ground.base + ground.height);
    const upper = after.walls.filter((wall) => wall.levelId === first.id);
    expect(upper.length).toBe(before.walls.length);
    expect(upper.every((wall) => wall.provenance === "assumed" && wall.base === first.base)).toBe(true);
    expect(after.uncertainty!.filter((item) => item.reason.startsWith("Copied from")).length).toBeGreaterThan(upper.length - 1);
    // Ground floor untouched.
    expect(after.walls.filter((wall) => wall.levelId === ground.id)).toEqual(before.walls);
    expect(validateGeometry(after).ok).toBe(true);
  });

  it("connects stairs drawn on the old top storey to the new storey", () => {
    const after = twoStoreys();
    const first = after.levels!.find((level) => level.name === "First floor")!;
    const flights = after.stairs!.filter((stair) => stair.toLevelId === first.id);
    expect(flights.length).toBeGreaterThan(0);
    expect(flights.every((stair) => stair.top === first.base)).toBe(true);
  });

  it("changes one storey's height and moves everything above it, leaving plan positions alone", () => {
    const before = twoStoreys();
    const [ground, first] = [...before.levels!].sort((a, b) => a.base - b.base);
    const result = run(before, [{ kind: "set_level_height", levelId: ground.id, height: ground.height + 0.5 }]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = result.model;
    expect(after.levels!.find((level) => level.id === first.id)!.base).toBeCloseTo(first.base + 0.5);
    for (const wall of after.walls.filter((w) => w.levelId === first.id)) expect(wall.base).toBeCloseTo(first.base + 0.5);
    for (const wall of after.walls.filter((w) => w.levelId === ground.id)) expect(wall.height).toBeCloseTo(ground.height + 0.5);
    // Plan positions are unchanged everywhere.
    expect(after.walls.map((w) => [w.a, w.b])).toEqual(before.walls.map((w) => [w.a, w.b]));
    // Stairs still reach the storey above.
    for (const stair of after.stairs!.filter((s) => s.toLevelId === first.id)) expect(stair.top).toBeCloseTo(first.base + 0.5);
    expect(validateGeometry(after).ok).toBe(true);
  });

  it("needs confirmation to change the height of confirmed walls on that storey", () => {
    const before = school();
    before.walls[0] = { ...before.walls[0], provenance: "confirmed" };
    const op: ModelOperation = { kind: "set_level_height", levelId: before.levels![0].id, height: 4 };
    const refused = run(before, [op]);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.refusals[0].needsConfirmation).toBe(true);
    expect(run(before, [{ ...op, acknowledge: true }]).ok).toBe(true);
  });

  it("renames a storey and nothing else", () => {
    const before = school();
    const result = run(before, [{ kind: "rename_level", levelId: before.levels![0].id, name: "Plinth level" }]);
    expect(result.ok && changedTargets(before, result.model)).toEqual([before.levels![0].id]);
  });
});

describe("rooms, curves and openings", () => {
  it("moves a room corner with the walls and neighbouring rooms that share it", () => {
    const before = school();
    const room = before.rooms!.find((item) => item.id === "classroom_s1")!;
    const slab = before.slabs!.find((item) => item.id === room.slabId)!;
    const [x, y] = slab.outline[0];
    // Outward from the room centre, so the walls at this corner grow and their openings still fit.
    const cx = slab.outline.reduce((s, p) => s + p[0], 0) / slab.outline.length, cy = slab.outline.reduce((s, p) => s + p[1], 0) / slab.outline.length;
    const d = Math.hypot(x - cx, y - cy);
    const to: [number, number] = [x + ((x - cx) / d) * 0.4, y + ((y - cy) / d) * 0.4];
    const result = run(before, [{ kind: "move_room_vertex", roomId: room.id, index: 0, to }]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = result.model;
    expect(after.slabs!.find((item) => item.id === slab.id)!.outline[0]).toEqual(to);
    const changed = changedTargets(before, after);
    // Only walls and slabs that had that corner changed.
    for (const id of changed) {
      const wall = before.walls.find((w) => w.id === id);
      const other = before.slabs!.find((s) => s.id === id);
      expect(Boolean(wall && [wall.a, wall.b].some((p) => p[0] === x && p[1] === y)) || Boolean(other && other.outline.some((p) => p[0] === x && p[1] === y))).toBe(true);
    }
    expect(validateGeometry(after).ok).toBe(true);
    // Moving the corner inward shortens a wall below its door: refused, model unchanged.
    const inward = run(before, [{ kind: "move_room_vertex", roomId: room.id, index: 0, to: [x + 0.4, y] }]);
    expect(inward.ok).toBe(false);
  });

  it("glazes a whole curve, and only that curve", () => {
    const before = school();
    const result = run(before, [{ kind: "set_glazing", curveId: "art_room.curve", glazed: true }]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const curve = before.walls.filter((wall) => wall.curveId === "art_room.curve").map((wall) => wall.id);
    expect(changedTargets(before, result.model).sort()).toEqual([...curve].sort());
    expect(result.model.walls.filter((wall) => wall.curveId === "art_room.curve").every((wall) => wall.glazed)).toBe(true);
  });

  it("changes an opening, and refuses one that would overlap its neighbour or outgrow its wall", () => {
    const before = school();
    const opening = before.openings[0];
    const ok = run(before, [{ kind: "set_opening", openingId: opening.id, width: opening.width * 0.8 }]);
    expect(ok.ok && changedTargets(before, ok.model)).toEqual([opening.id]);
    expect(run(before, [{ kind: "set_opening", openingId: opening.id, width: 150 }]).ok).toBe(false);
  });

  it("a door has no sill, even when the plan gives one", () => {
    const before = school();
    const window = before.openings.find((item) => item.kind === "window") ?? before.openings[0];
    const result = run(before, [{ kind: "set_opening", openingId: window.id, openingKind: "door", sill: 0.9 }]);
    if (result.ok) expect(result.model.openings.find((item) => item.id === window.id)!.sill).toBe(0);
  });
});

describe("pergolas and stairs", () => {
  const pergolaSchool = () => buildingFromSketch(SketchModel.parse(pergolaTrace.model), [pergolaTrace.aspect]).geometry!;

  it("extends a pergola along its own direction at the chosen end", () => {
    const before = pergolaSchool();
    const pergola = before.pergolas![0];
    const result = run(before, [{ kind: "extend_pergola", pergolaId: pergola.id, end: "b", by: 2 }]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const path = result.model.pergolas![0].path;
    const [p, q] = [pergola.path[pergola.path.length - 2], pergola.path[pergola.path.length - 1]];
    const [r] = [path[path.length - 1]];
    expect(Math.hypot(r[0] - q[0], r[1] - q[1])).toBeCloseTo(2);
    // Same direction as the end section.
    const cross = (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
    expect(Math.abs(cross)).toBeLessThan(1e-6);
    expect(path[0]).toEqual(pergola.path[0]);
    expect(changedTargets(before, result.model)).toEqual([pergola.id]);
  });

  it("connects a stair between two storeys and refuses a stair that would go down", () => {
    const before = twoStoreys();
    const [ground, first] = [...before.levels!].sort((a, b) => a.base - b.base);
    const stair = before.stairs![0];
    const up = run(before, [{ kind: "connect_stair", stairId: stair.id, fromLevelId: ground.id, toLevelId: first.id }]);
    expect(up.ok).toBe(true);
    const down = run(before, [{ kind: "connect_stair", stairId: stair.id, fromLevelId: first.id, toLevelId: ground.id }]);
    expect(down.ok).toBe(false);
  });
});

describe("selected-element editing", () => {
  it("a room selection covers its slab, walls and their openings", () => {
    const before = school();
    const room = before.rooms!.find((item) => item.id === "art_room")!;
    const scope = selectionScope(before, [room.id]);
    expect(scope.has(room.slabId!)).toBe(true);
    for (const id of room.wallIds) expect(scope.has(id)).toBe(true);
  });

  it("refuses a change outside the selection, and allows it inside", () => {
    const before = school();
    const inside = before.rooms!.find((item) => item.id === "art_room")!.wallIds[0];
    const outside = before.walls.find((wall) => wall.spaceId !== "art_room")!.id;
    expect(run(before, [{ kind: "set_wall_height", wallId: inside, height: 5 }], ["art_room"]).ok).toBe(true);
    const refused = run(before, [{ kind: "set_wall_height", wallId: outside, height: 5 }], ["art_room"]);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.refusals[0].message).toMatch(/Outside the selection/);
  });
});

describe("the wire format and both viewers", () => {
  it("normalises the new operations from the flat model output", () => {
    const parsed = normaliseOperation({ kind: "extend_pergola", pergolaId: "p", end: "a", by: 1.5, wallId: null, height: null });
    expect(parsed.ok).toBe(true);
    expect(normaliseOperation({ kind: "add_level", name: null }).ok).toBe(false);
  });

  it("Pascal reads the changed multistorey model: one Pascal level per storey, walls on their storey", () => {
    const after = twoStoreys();
    const scene = pascalSceneFromGeometry(after);
    const levels = Object.values(scene.nodes).filter((node) => node.type === "level");
    expect(levels.length).toBe(after.levels!.length);
    const walls = Object.values(scene.nodes).filter((node) => node.type === "wall");
    expect(walls.length).toBe(after.walls.length);
  });
});
