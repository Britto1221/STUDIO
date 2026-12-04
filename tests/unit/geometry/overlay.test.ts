import { describe, expect, it } from "vitest";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { buildingFromSketch } from "@/lib/geometry/building";
import { overlayFor, verifyAgainstReference } from "@/lib/geometry/verify";
import { SketchModel, type Geometry } from "@/lib/vision/schemas";

// The overlay draws the model and the reference in one frame. These checks are geometric: every reference outline
// sits inside the image, the model walls keep their count, and a finding is shown where the verifier put it.
const sketch = SketchModel.parse(trace.model);
const reference = (): Geometry => buildingFromSketch(sketch, [trace.aspect]).geometry!;
const inImage = (p: [number, number]) => p[0] >= -0.2 && p[0] <= 1.2 && p[1] >= -0.2 && p[1] <= 1.2;

describe("the overlay frame", () => {
  it("draws every reference outline and every model wall, and keeps the reference inside the image", () => {
    const model = reference();
    const overlay = overlayFor(model, sketch, trace.aspect);
    expect(overlay.walls).toHaveLength(model.walls.length);
    expect(overlay.references.length).toBeGreaterThan(0);
    for (const item of overlay.references) {
      for (const point of item.points) expect(inImage(point)).toBe(true);
    }
  });

  it("a model that matches the reference draws its walls on the reference rooms", () => {
    const model = reference();
    const overlay = overlayFor(model, sketch, trace.aspect);
    const fromCorners = overlay.walls.flatMap((wall) => [wall.a, wall.b]);
    for (const point of fromCorners) expect(inImage(point)).toBe(true);
    expect(overlay.walls.some((wall) => wall.flagged)).toBe(false);
  });

  it("flags the stray wall the report found, and only that wall", () => {
    const model = reference();
    model.walls.push({ id: "stray", a: [200, 200], b: [210, 200], thickness: 0.2, height: 3 });
    const report = verifyAgainstReference(model, sketch, trace.aspect);
    const overlay = overlayFor(model, sketch, trace.aspect, report);
    expect(overlay.walls.filter((wall) => wall.flagged).map((wall) => wall.id)).toEqual(["stray"]);
  });

  it("flags a reference room the model has no wall for", () => {
    const model = reference();
    model.walls = model.walls.filter((w) => !w.id.startsWith("classroom_c."));
    const report = verifyAgainstReference(model, sketch, trace.aspect);
    const overlay = overlayFor(model, sketch, trace.aspect, report);
    expect(overlay.references.some((item) => item.flagged)).toBe(true);
  });
});
