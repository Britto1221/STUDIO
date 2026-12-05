import { describe, expect, it } from "vitest";
import { applyEdit, commit, confirmedIds, createHistory, preserveConfirmed, redo, sameModel, undo } from "@/lib/model/canonical";
import { Geometry } from "@/lib/vision/schemas";

// A small fixture for the rules, not evidence about any building.
const wall = (id: string, a: [number, number], b: [number, number], provenance: "observed" | "confirmed" = "observed") =>
  ({ id, a, b, thickness: 0.2, height: 3, provenance });
function model(): Geometry {
  return Geometry.parse({
    units: "m", floor: [[0, 0], [6, 0], [6, 4], [0, 4]],
    walls: [wall("w1", [0, 0], [6, 0], "confirmed"), wall("w2", [6, 0], [6, 4]), wall("w3", [6, 4], [0, 4]), wall("w4", [0, 4], [0, 0])],
    openings: [], furniture: [], ceiling: false, roof: { kind: "none", pitchDeg: 0 },
    materials: { floor: "#c8b99a", walls: "#f4f1ea", ceiling: "#ffffff", roof: "#8a8a8a" }, revision: 0,
  });
}

describe("targeted edits", () => {
  it("changes only the named wall, keeps other ids, and advances the revision", () => {
    const before = model();
    const result = applyEdit(before, { kind: "move_wall_end", wallId: "w2", end: "b", to: [6, 4.5] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.model.walls.map((w) => w.id)).toEqual(["w1", "w2", "w3", "w4"]);
    expect(result.model.walls[1].b).toEqual([6, 4.5]);
    expect(result.model.walls[2]).toEqual(before.walls[2]);
    expect(result.model.revision).toBe(1);
    expect(before.walls[1].b).toEqual([6, 4]);
  });
  it("refuses to replace a confirmed wall without an acknowledgement", () => {
    const result = applyEdit(model(), { kind: "move_wall_end", wallId: "w1", end: "a", to: [0, 0.5] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toMatch(/confirmed/);
  });
  it("replaces a confirmed wall once the change is acknowledged", () => {
    const result = applyEdit(model(), { kind: "move_wall_end", wallId: "w1", end: "a", to: [0, 0.5], acknowledge: true });
    expect(result.ok).toBe(true);
  });
  it("refuses removal of confirmed architecture without an acknowledgement", () => {
    expect(applyEdit(model(), { kind: "remove_element", elementId: "w1" }).ok).toBe(false);
    expect(applyEdit(model(), { kind: "remove_element", elementId: "w1", acknowledge: true }).ok).toBe(true);
  });
  it("rejects an edit that would make the model invalid (zero-length wall)", () => {
    const result = applyEdit(model(), { kind: "move_wall_end", wallId: "w2", end: "b", to: [6, 0] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toMatch(/zero length/);
  });
  it("sets a material on one element without touching the geometry", () => {
    const before = model();
    const result = applyEdit(before, { kind: "set_material", elementId: "w2", material: "brick", color: "#b5654a" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.model.walls).toEqual(before.walls);
    expect(result.model.elementMaterials).toEqual([{ elementId: "w2", material: "brick", color: "#b5654a" }]);
  });
  it("reports an unknown element id", () => {
    expect(applyEdit(model(), { kind: "set_material", elementId: "nope", material: "x", color: "#000000" }).ok).toBe(false);
  });
});

describe("preserving confirmed architecture", () => {
  it("lists confirmed elements a save would remove", () => {
    const previous = model();
    const next = { ...previous, walls: previous.walls.filter((w) => w.id !== "w1") };
    expect(preserveConfirmed(previous, next)).toEqual({ ok: false, lost: ["w1"] });
  });
  it("accepts the removal when it is listed explicitly", () => {
    const previous = model();
    const next = { ...previous, walls: previous.walls.filter((w) => w.id !== "w1") };
    expect(preserveConfirmed(previous, next, ["w1"]).ok).toBe(true);
  });
  it("counts a downgrade of a confirmed element as a loss", () => {
    const previous = model();
    const next = { ...previous, walls: previous.walls.map((w) => (w.id === "w1" ? { ...w, provenance: "observed" as const } : w)) };
    expect(preserveConfirmed(previous, next).lost).toEqual(["w1"]);
  });
  it("lists the confirmed ids", () => {
    expect(confirmedIds(model())).toEqual(["w1"]);
  });
});

describe("undo and redo", () => {
  it("steps back and forward through committed revisions", () => {
    const m0 = model();
    const m1 = applyEdit(m0, { kind: "move_wall_end", wallId: "w2", end: "b", to: [6, 4.5] });
    const m2 = applyEdit(m0, { kind: "set_material", elementId: "w2", material: "brick", color: "#b5654a" });
    if (!m1.ok || !m2.ok) throw new Error("fixture edits must apply");
    let h = createHistory(m0);
    h = commit(h, m1.model);
    h = commit(h, m2.model);
    expect(h.present).toBe(m2.model);
    h = undo(h);
    expect(h.present).toBe(m1.model);
    h = undo(h);
    expect(h.present).toBe(m0);
    expect(undo(h).present).toBe(m0);
    h = redo(h);
    expect(h.present).toBe(m1.model);
  });
  it("discards the redo branch after a new change", () => {
    const m0 = model();
    const m1 = applyEdit(m0, { kind: "set_material", elementId: "w2", material: "brick", color: "#b5654a" });
    if (!m1.ok) throw new Error("fixture");
    let h = commit(createHistory(m0), m1.model);
    h = undo(h);
    h = commit(h, m0);
    expect(h.future).toEqual([]);
  });
});

describe("comparing a session model with the saved project model", () => {
  it("treats a copy read back with other key order and another revision as the same model", () => {
    const saved = model();
    const reordered = Object.fromEntries(Object.entries({ ...saved, revision: 4 }).reverse()) as Geometry;
    expect(sameModel(saved, reordered)).toBe(true);
  });

  it("sees a material change and a geometry change", () => {
    const saved = model();
    expect(sameModel(saved, { ...saved, materials: { ...saved.materials, walls: "#a0522d" } })).toBe(false);
    expect(sameModel(saved, { ...saved, walls: saved.walls.map((w, i) => (i === 1 ? { ...w, height: 3.3 } : w)) })).toBe(false);
  });
});
