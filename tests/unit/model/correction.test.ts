import { describe, expect, it } from "vitest";
import { applyCorrection } from "@/lib/model/correction";
import { Geometry } from "@/lib/vision/schemas";

// A correction changes the element it names and nothing else. The rectangle is a rules fixture, not a building.
const wall = (id: string, a: [number, number], b: [number, number], provenance: "observed" | "confirmed" = "observed") =>
  ({ id, a, b, thickness: 0.2, height: 3, provenance });
const rectangle = () => Geometry.parse({
  units: "m", floor: [[0, 0], [6, 0], [6, 4], [0, 4]],
  walls: [wall("w1", [0, 0], [6, 0], "confirmed"), wall("w2", [6, 0], [6, 4]), wall("w3", [6, 4], [0, 4]), wall("w4", [0, 4], [0, 0])],
  openings: [], furniture: [], ceiling: false, roof: { kind: "none", pitchDeg: 0 },
  materials: { floor: "#c8b99a", walls: "#f4f1ea", ceiling: "#ffffff", roof: "#8a8a8a" }, revision: 0,
});

function expectOnlyChanged(before: Geometry, after: Geometry, changedId: string) {
  for (const original of before.walls) {
    if (original.id === changedId) continue;
    expect(after.walls.find((w) => w.id === original.id), original.id).toEqual(original);
  }
}

describe("targeted corrections", () => {
  it("raises one wall by the stated amount and leaves the others as they were", () => {
    const before = rectangle();
    const result = applyCorrection(before, "make wall 2 0.5 m higher");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.model.walls.find((w) => w.id === "w2")?.height).toBeCloseTo(3.5, 6);
    expectOnlyChanged(before, result.model, "w2");
    expect(result.model.revision).toBe(1);
    expect(result.summary).toMatch(/wall w2/);
  });

  it("sets an absolute height when the sentence names the height", () => {
    const result = applyCorrection(rectangle(), "set the height of wall 3 to 2.7 m");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.model.walls.find((w) => w.id === "w3")?.height).toBeCloseTo(2.7, 6);
  });

  it("gives a wall a named material in its own colour, without changing its geometry", () => {
    const before = rectangle();
    const result = applyCorrection(before, "make wall 3 brick");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.model.elementMaterials).toEqual([{ elementId: "w3", material: "brick", color: "#b5654a" }]);
    expect(result.model.walls).toEqual(before.walls);
  });

  it("moves one end of a wall to the stated point", () => {
    const before = rectangle();
    const result = applyCorrection(before, "move the end of wall 2 to 6.5, 4");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.model.walls.find((w) => w.id === "w2")?.b).toEqual([6.5, 4]);
    expectOnlyChanged(before, result.model, "w2");
  });

  it.each(["frosted glass", "frosted-glass"])("recognises %s as a single finish", (finish) => {
    const result = applyCorrection(rectangle(), `finish wall 3 in ${finish}`);
    expect(result).toMatchObject({ ok: true, model: { elementMaterials: [{ elementId: "w3", material: "frosted-glass" }] } });
  });

  it("removes the named wall and nothing else", () => {
    const before = rectangle();
    const result = applyCorrection(before, "remove wall 4");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.model.walls.map((w) => w.id)).toEqual(["w1", "w2", "w3"]);
  });
});

describe("refusals change nothing", () => {
  it("requires acknowledgement to replace an assigned finish on a confirmed wall", () => {
    const model = { ...rectangle(), elementMaterials: [{ elementId: "w1", material: "brick", color: "#b5654a" }] };
    expect(applyCorrection(model, "make wall 1 frosted glass")).toMatchObject({ ok: false, needsConfirmation: true });
    expect(applyCorrection(model, "make wall 1 frosted glass anyway")).toMatchObject({
      ok: true, model: { elementMaterials: [{ elementId: "w1", material: "frosted-glass" }] },
    });
  });

  it("asks for the word anyway before changing a confirmed wall", () => {
    const before = rectangle();
    const refused = applyCorrection(before, "make wall 1 0.5 m higher");
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.needsConfirmation).toBe(true);
    const accepted = applyCorrection(before, "make wall 1 0.5 m higher anyway");
    expect(accepted.ok).toBe(true);
  });

  it("refuses a sentence it cannot turn into a change", () => {
    const result = applyCorrection(rectangle(), "make it nicer");
    expect(result.ok).toBe(false);
  });

  it("refuses a wall that does not exist", () => {
    const result = applyCorrection(rectangle(), "make wall 9 brick");
    expect(result.ok).toBe(false);
  });

  it("refuses a height that is not above zero", () => {
    const result = applyCorrection(rectangle(), "set the height of wall 2 to 0 m");
    expect(result.ok).toBe(false);
  });

  it("refuses an empty instruction", () => {
    expect(applyCorrection(rectangle(), "   ").ok).toBe(false);
  });
});
