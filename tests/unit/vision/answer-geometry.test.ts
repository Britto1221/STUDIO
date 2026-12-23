import { describe, expect, it } from "vitest";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { externalWallThicknessFact, sketchWithAnswers, uniformStoreyHeightFact } from "@/lib/vision/answers";
import { buildingFromSketch } from "@/lib/geometry/building";
import { SketchModel, type SpecFact } from "@/lib/vision/schemas";

// The storey height a user confirms must shape the reconstruction, not be silently assumed.
// The school fixture is a real sketch model traced from the school's plan, used here only as the geometry input.

const height = (value: string, unit: string | null, key = "floor_floor_to_ceiling_height"): SpecFact => ({
  key, label: "Floor-to-floor height", category: "clarification", value, unit, provenance: "confirmed", source: "Clarification answer",
});
const storeyAssumed = (report: { assumptions: string[] }) => report.assumptions.some((line) => /Storey height/.test(line));

describe("confirmed storey height reaches the reconstruction", () => {
  const model = SketchModel.parse(trace.model);
  const aspects = [trace.aspect];

  it("is assumed when nothing was confirmed", () => {
    expect(storeyAssumed(buildingFromSketch(model, aspects).report)).toBe(true);
  });

  it("replaces the assumption with the confirmed value", () => {
    const result = buildingFromSketch(sketchWithAnswers(model, [height("3.4", "m")]), aspects);
    expect(storeyAssumed(result.report)).toBe(false);
    expect(result.geometry?.walls.length).toBeGreaterThan(0);
    for (const wall of result.geometry?.walls ?? []) expect(wall.height).toBeCloseTo(3.4, 2);
  });

  it("converts units to metres", () => {
    expect(sketchWithAnswers(model, [height("11.15", "ft")]).storeyHeight).toBeCloseTo(3.4, 1);
    expect(sketchWithAnswers(model, [height("340", "cm")]).storeyHeight).toBe(3.4);
  });

  it("uses a project's own key for the same fact", () => {
    expect(sketchWithAnswers(model, [height("3.2", "m", "floor.floor_to_ceiling_height")]).storeyHeight).toBe(3.2);
  });

  it("ignores a value that is not a plausible storey", () => {
    expect(sketchWithAnswers(model, [height("0.4", "m")]).storeyHeight).toBeUndefined();
    expect(sketchWithAnswers(model, [height("40", "m")]).storeyHeight).toBeUndefined();
    expect(sketchWithAnswers(model, [height("abc", "m")]).storeyHeight).toBeUndefined();
  });

  it("ignores an unconfirmed fact", () => {
    const unconfirmed: SpecFact = { ...height("3.4", "m"), provenance: "unknown" };
    expect(sketchWithAnswers(model, [unconfirmed]).storeyHeight).toBeUndefined();
  });

  it("preserves the exact uniform height stated in the brief", () => {
    const fact = uniformStoreyHeightFact("Each floor is 3.048 m high.");
    expect(fact).toBeDefined();
    expect(sketchWithAnswers(model, [fact!]).storeyHeight).toBeCloseTo(3.048, 5);
  });

  it("applies a confirmed external thickness without changing internal partitions", () => {
    const fact = externalWallThicknessFact("External wall thickness: 300 mm.");
    expect(fact?.value).toBe("0.3");
    const result = buildingFromSketch(sketchWithAnswers(model, [fact!]), aspects);
    expect(result.geometry?.walls.some((wall) => wall.thickness === 0.3)).toBe(true);
    expect(result.geometry?.walls.some((wall) => wall.thickness === 0.23)).toBe(true);
    expect(sketchWithAnswers(model, [{ ...fact!, provenance: "unknown" }]).externalWallThickness).toBeUndefined();
    expect(externalWallThicknessFact("Interior wall thickness: 300 mm.")).toBeUndefined();
  });
});
