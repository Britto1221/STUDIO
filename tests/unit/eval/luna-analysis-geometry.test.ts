import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Analysis } from "@/lib/vision/schemas";
import { buildSketchModel } from "@/lib/vision/sketch-model";
import { buildingFromSketch } from "@/lib/geometry/building";
import { validateGeometry } from "@/lib/geometry/validate";
import { renderModelViews } from "@/lib/geometry/software-render";
import { floorPlanCases, tracedAnalysis } from "../../fixtures/real-floor-plans/traces";

const LIVE_RESULT_PATH = "test-results/luna-single-request-live-2/execution-result.json";

describe("Luna Analysis-to-Geometry deterministic boundary (no live API calls)", () => {
  it("parses the preserved live Luna response and preserves geometry refusal when shape outlines are absent", () => {
    const raw = JSON.parse(readFileSync(LIVE_RESULT_PATH, "utf8")) as { ok: boolean; text: string };
    expect(raw.ok).toBe(true);

    const analysis = Analysis.parse(JSON.parse(raw.text));
    expect(analysis.imageKind).toBe("floor_plan");
    expect(analysis.scale.present).toBe(false);
    expect(analysis.elements).toHaveLength(12);
    expect(analysis.elements.every((el) => el.shape === undefined)).toBe(true);

    // 8 elements carry normalized bounding regions; 4 wall/opening summaries carry region: null.
    const withRegion = analysis.elements.filter((el) => el.region !== null);
    const withoutRegion = analysis.elements.filter((el) => el.region === null);
    expect(withRegion).toHaveLength(8);
    expect(withoutRegion.map((e) => e.id)).toEqual([
      "exterior_walls",
      "interior_partitions",
      "perimeter_windows",
      "door_openings",
    ]);

    // Existing buildSketchModel intentionally refuses to synthesize walls/slabs from region bboxes alone.
    expect(buildSketchModel(analysis)).toBeNull();
  });

  it("proves region bounding boxes overlap (entrance swallows half_bath and stair) so naive bbox->slab would corrupt geometry", () => {
    const raw = JSON.parse(readFileSync(LIVE_RESULT_PATH, "utf8")) as { text: string };
    const analysis = Analysis.parse(JSON.parse(raw.text));

    const entrance = analysis.elements.find((e) => e.id === "entrance")!.region!;
    const halfBath = analysis.elements.find((e) => e.id === "half_bath")!.region!;
    const stair = analysis.elements.find((e) => e.id === "stair")!.region!;

    const overlapArea = (a: typeof entrance, b: typeof entrance) => {
      const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
      const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
      return ix * iy;
    };

    // 100% of half_bath and 100% of stair sit inside entrance's rectangular bbox.
    expect(overlapArea(entrance, halfBath)).toBeCloseTo(halfBath.w * halfBath.h, 6);
    expect(overlapArea(entrance, stair)).toBeCloseTo(stair.w * stair.h, 6);
  });

  it("constructs validated canonical geometry & non-blank PNGs only when polygon/polyline shapes are provided (complex-house traced baseline)", () => {
    const complexCase = floorPlanCases.find((c) => c.file === "complex-house.jpg")!;
    const analysis = Analysis.parse(tracedAnalysis(complexCase));
    const sketch = buildSketchModel(analysis);
    expect(sketch).not.toBeNull();

    const built = buildingFromSketch(sketch!, [complexCase.width / complexCase.height]);
    expect(built.geometry).not.toBeNull();

    const validation = validateGeometry(built.geometry!);
    expect(validation.errors).toEqual([]);
    expect(built.geometry!.walls.length).toBeGreaterThan(0);
    expect(built.geometry!.openings.length).toBe(7);
    expect(built.geometry!.stairs?.length).toBe(1);

    const renders = renderModelViews(built.geometry!, ["top", "axonometric"], { width: 480, height: 320 });
    expect(renders).toHaveLength(2);
    expect(renders.every((v) => Buffer.from(v.pngBase64, "base64").subarray(0, 8).toString("hex") === "89504e470d0a1a0a")).toBe(true);
  });
});
