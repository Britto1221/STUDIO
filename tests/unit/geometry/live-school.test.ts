import { describe, expect, it } from "vitest";
import live from "../../fixtures/live/school-four-references.analysis.json";
import { buildingFromSketch } from "@/lib/geometry/building";
import { pointInPolygon } from "@/lib/geometry/validate";
import { buildSketchModel } from "@/lib/vision/sketch-model";
import { Analysis } from "@/lib/vision/schemas";

// Real model output (see the fixture's note), not a hand trace. These tests pin how the reconstruction treats it:
// which reference frames the plan, and that a second photograph of the same plan does not draw rooms twice.

const analysis = Analysis.parse(live.analysis);
const sketch = buildSketchModel(analysis)!;
const built = buildingFromSketch(sketch, live.aspects);

describe("live school analysis (four references)", () => {
  it("frames the plan on the main reference, not the second photograph of it", () => {
    expect(built.report.placement[0]).toBe("Plan drawn from reference 1.");
    expect(built.geometry).toBeTruthy();
  });

  it("draws the art room from the main reference's outline", () => {
    const art = sketch.spaces.find((space) => space.type === "art_room")!;
    expect(art.source).toBe(0);
    expect(built.geometry!.slabs!.some((slab) => slab.spaceId === art.id)).toBe(true);
  });

  it("does not draw two rooms of the same type over each other from the two photographs of one plan", () => {
    const slabs = built.geometry!.slabs!;
    const type = (id: string) => sketch.spaces.find((space) => space.id === id)?.type;
    const centre = (outline: [number, number][]): [number, number] =>
      [outline.reduce((s, p) => s + p[0], 0) / outline.length, outline.reduce((s, p) => s + p[1], 0) / outline.length];
    for (const a of slabs) for (const b of slabs) {
      if (a === b || type(a.spaceId) !== type(b.spaceId) || a.base !== b.base) continue;
      expect(pointInPolygon(centre(a.outline), b.outline) && pointInPolygon(centre(b.outline), a.outline)).toBe(false);
    }
    expect(built.report.unplaced.some((item) => /a photograph of the same drawing/.test(item.reason))).toBe(true);
  });
});
