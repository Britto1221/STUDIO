import { describe, expect, it } from "vitest";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import pergolaTrace from "../../fixtures/sketches/school-pergola-plan.trace.json";
import { SketchModel } from "@/lib/vision/schemas";
import { buildingFromSketch, centreLine, levelRank, shapePoints, similarity } from "@/lib/geometry/building";
import { validateGeometry } from "@/lib/geometry/validate";

// The school plan, hand-traced from the real notebook photo (see the fixture's comment). It tests the
// deterministic drawing → geometry path; it says nothing about how well a model extracts outlines.
const model = SketchModel.parse(trace.model);

describe("building from a sketch model", () => {
  const result = buildingFromSketch(model, [trace.aspect]);
  const g = result.geometry!;

  it("builds walls for every room and keeps curved rooms curved", () => {
    expect(g).not.toBeNull();
    const wallsOf = (id: string) => g.walls.filter((w) => w.spaceId === id);
    expect(wallsOf("art_room").length).toBeGreaterThanOrEqual(24);
    expect(wallsOf("circulation_ring").length).toBeGreaterThanOrEqual(24);
    // L-shaped toilet blocks keep all six corners: not squared into a box.
    expect(g.slabs!.find((s) => s.spaceId === "toilet_north")!.outline).toHaveLength(6);
    expect(g.slabs!.find((s) => s.spaceId === "toilet_south")!.outline).toHaveLength(6);
    expect(validateGeometry(g).ok).toBe(true);
  });

  it("follows the drawn arc for the curved stair and places doors on walls", () => {
    expect(g.stairs!.find((s) => s.id === "stair_curved")!.path).toHaveLength(5);
    expect(g.stairs).toHaveLength(5);
    expect(g.openings.filter((o) => o.kind === "door").length).toBeGreaterThanOrEqual(3);
  });

  it("merges walls shared by neighbouring classrooms", () => {
    const shared = g.walls.filter((w) => w.spaceId === "classroom_s2" || w.spaceId === "classroom_s1");
    expect(shared.length).toBeLessThan(8);
  });

  it("keeps the drawing's proportions and says the model is not to scale", () => {
    expect(g.basis!.kind).toBe("proportional");
    expect(result.report.assumptions.join(" ")).toMatch(/not measurements/);
    const art = shapePoints(model.spaces.find((s) => s.id === "art_room")!.shape, trace.aspect).points;
    const xs = art.map((p) => p[0]), ys = art.map((p) => p[1]);
    // A circle stays a circle in plan once the photo's aspect ratio is accounted for.
    expect((Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys))).toBeCloseTo(1, 5);
  });

  it("scales the whole plan from one known length", () => {
    const calibrated = buildingFromSketch({ ...model, calibration: { spaceId: "classroom_s2", axis: "long", metres: 9 } }, [trace.aspect]).geometry!;
    expect(calibrated.basis!.kind).toBe("calibrated");
    const slab = calibrated.slabs!.find((s) => s.spaceId === "classroom_s2")!.outline;
    const xs = slab.map((p) => p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(9, 3);
  });
});

describe("several references of one building", () => {
  it("places a second photo through elements both show, and reports what it cannot place", () => {
    const shifted = { kind: "polygon" as const, points: [[0.3, 0.3], [0.5, 0.3], [0.5, 0.5], [0.3, 0.5]] as [number, number][], center: null, radiusX: null, radiusY: null };
    const twoViews = SketchModel.parse({
      ...trace.model,
      sources: [...trace.model.sources, { index: 1, view: "plan", level: "ground floor", sameDrawingAs: 0 }, { index: 2, view: "elevation", level: "", sameDrawingAs: null }],
      spaces: [
        ...trace.model.spaces.map((s) => s.id === "art_room" || s.id === "classroom_s2"
          ? { ...s, alsoIn: [1], views: [{ source: 1, shape: s.shape.kind === "circle" ? { ...s.shape, center: [0.4, 0.45] } : shifted }] } : s),
        { id: "pergola", label: "Pergola", type: "pergola", level: "", source: 1, alsoIn: [], provenance: "observed", note: "",
          shape: { kind: "arc", points: [[0.55, 0.3], [0.6, 0.35], [0.62, 0.42]], center: null, radiusX: null, radiusY: null } },
        { id: "glazing", label: "Curved glazing", type: "glazing", level: "first floor", source: 2, alsoIn: [], provenance: "observed", note: "",
          shape: { kind: "arc", points: [[0.3, 0.2], [0.5, 0.15], [0.7, 0.2]], center: null, radiusX: null, radiusY: null } },
      ],
    });
    const { geometry, report } = buildingFromSketch(twoViews, [trace.aspect, trace.aspect, 1.3]);
    expect(report.placement.join(" ")).toMatch(/Reference 2 aligned to the plan through 2 shared elements/);
    expect(geometry!.pergolas).toHaveLength(1);
    expect(report.unplaced).toContainEqual(expect.objectContaining({ id: "glazing", reason: expect.stringMatching(/elevation/) }));
  });

  it("orders storeys and fits a similarity exactly", () => {
    expect(["first floor", "", "Second floor", "basement"].sort((a, b) => levelRank(a) - levelRank(b))).toEqual(["basement", "", "first floor", "Second floor"]);
    const t = similarity([[0, 0], [1, 0], [0, 1]], [[2, 2], [2, 4], [0, 2]]);
    expect(t([1, 1]).map((v) => Math.round(v * 1e6) / 1e6 + 0)).toEqual([0, 4]);
  });
});

// A second, different drawing from the same notebook: one irregular block with a curved edge.
describe("building from the pergola plan", () => {
  const { geometry: g, report } = buildingFromSketch(SketchModel.parse(pergolaTrace.model), [pergolaTrace.aspect]);

  it("keeps the block's notch and curved edge instead of boxing it", () => {
    expect(g!.slabs!.find((s) => s.spaceId === "primary_block")!.outline).toHaveLength(13);
    expect(g!.walls.filter((w) => w.spaceId === "primary_block").length).toBe(13);
    expect(report.unplaced).toEqual([]);
  });

  it("runs the pergola along its drawn rails, not along the page axes", () => {
    const [[ax, ay], [bx, by]] = g!.pergolas![0].path;
    const angle = Math.abs(Math.atan2(by - ay, bx - ax) * 180 / Math.PI) % 180;
    expect(angle).toBeGreaterThan(15);
    expect(angle).toBeLessThan(75);
    expect(g!.stairs![0].path).toHaveLength(5);
  });
});

it("finds the centre line of a turned rectangle", () => {
  const { path, width } = centreLine([[0, 0], [4, 4], [3, 5], [-1, 1]]);
  expect(width).toBeCloseTo(Math.SQRT2, 6);
  expect(Math.hypot(path[1][0] - path[0][0], path[1][1] - path[0][1])).toBeCloseTo(4 * Math.SQRT2, 6);
});
