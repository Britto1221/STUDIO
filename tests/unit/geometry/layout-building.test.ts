import { describe, expect, it } from "vitest";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { buildingFromSketch } from "@/lib/geometry/building";
import { convertGeometry } from "@/lib/geometry/units";
import { validateGeometry } from "@/lib/geometry/validate";
import { pascalSceneFromGeometry } from "@/lib/pascal/scene";
import { elementsFromLayout } from "@/lib/vision/layout-elements";
import { correctLayout, planLayout, type LayoutReading, type PlanLayout } from "@/lib/vision/layout";
import { Geometry, type SketchModel } from "@/lib/vision/schemas";
import { replaceSketchLayout } from "@/lib/vision/sketch-model";

type Point = [number, number];
const line = (a: Point, b: Point, outer = false) => ({ a, b, through: null, outer });
const box = (x0: number, y0: number, x1: number, y1: number) => [
  line([x0, y0], [x1, y0], true), line([x1, y0], [x1, y1], true),
  line([x1, y1], [x0, y1], true), line([x0, y1], [x0, y0], true),
];
const reading = (partial: Partial<LayoutReading> = {}): LayoutReading => ({
  walls: box(0.1, 0.1, 0.9, 0.9), ovals: [], labels: [], openings: [], stairs: [], ...partial,
});
const sketch = (...layouts: PlanLayout[]): SketchModel => ({
  layouts, reviewed: false, hasScale: false, levels: [], unresolved: [],
  sources: layouts.map((layout) => ({
    index: layout.imageIndex, view: "plan", level: layout.imageIndex ? "First floor" : "Ground floor", sameDrawingAs: null,
  })),
  spaces: layouts.flatMap((layout) => elementsFromLayout(layout).map((item) => ({
    id: item.id, label: item.label, type: item.type, source: layout.imageIndex, alsoIn: [],
    shape: item.shape!, level: "", provenance: "observed" as const, note: "",
  }))),
});

describe("from wall graph to one editable building", () => {
  it("shares the same partition across rooms and hosts actual openings", () => {
    const layout = planLayout(reading({
      walls: [...box(0.1, 0.1, 0.9, 0.9), line([0.5, 0.1], [0.5, 0.9])],
      openings: [
        { kind: "door", at: [0.5, 0.5], ends: [[0.5, 0.47], [0.5, 0.53]] },
        { kind: "window", at: [0.28, 0.1] },
      ],
    }), 0, 1);
    const result = buildingFromSketch(sketch(layout), [1]);
    const model = Geometry.parse(result.geometry);
    expect(validateGeometry(model)).toMatchObject({ ok: true, warnings: [] });
    expect(model.rooms).toHaveLength(2);
    const [first, second] = model.rooms!;
    const shared = first.wallIds.filter((id) => second.wallIds.includes(id));
    expect(shared).toHaveLength(1);
    expect(model.openings).toHaveLength(2);
    expect(model.openings[0]).toMatchObject({ kind: "door", wallId: shared[0] });
    expect(model.openings[0].width).toBeCloseTo(7 / 0.4 * 0.06);
    const pascal = Object.values(pascalSceneFromGeometry(model).nodes);
    expect(pascal.filter((node) => node.type === "door" || node.type === "window")).toHaveLength(2);
    const scene = buildReferenceScene(model, { textures: false });
    const doorWallPieces: string[] = [];
    scene.object.traverse((node) => {
      if (node.userData.id === shared[0]) doorWallPieces.push(node.userData.kind);
    });
    expect(doorWallPieces.filter((kind) => kind === "wall")).toHaveLength(3);
  });

  it("preserves a curved inner boundary, a floor void, and an open-ended masonry wall", () => {
    const layout = planLayout(reading({
      walls: [...box(0.1, 0.1, 0.9, 0.9), line([0.9, 0.7], [0.99, 0.7])],
      ovals: [{ center: [0.5, 0.5], rx: 0.15, ry: 0.15 }],
    }), 0, 1);
    const model = Geometry.parse(buildingFromSketch(sketch(layout), [1]).geometry);
    const slab = model.slabs!.find((item) => item.holes?.length)!;
    expect(slab.holes).toHaveLength(1);
    expect(validateGeometry(model).ok).toBe(true);
    expect(model.walls.some((wall) => wall.curveId)).toBe(true);
    const slabMaxX = Math.max(...model.slabs!.flatMap((item) => item.outline.map(([x]) => x)));
    expect(Math.max(...model.walls.flatMap((wall) => [wall.a[0], wall.b[0]]))).toBeGreaterThan(slabMaxX);
    const pascal = Object.values(pascalSceneFromGeometry(model).nodes);
    expect(pascal.find((node) => node.type === "slab" && node.holes.length)).toMatchObject({ holes: slab.holes });
    const millimetres = convertGeometry(model, "mm").slabs!.find((item) => item.id === slab.id)!;
    expect(millimetres.holes![0][0][0]).toBeCloseTo(slab.holes![0][0][0] * 1000);
  });

  it("aligns separate floors by landmarks and refuses a contradictory frame", () => {
    const ground = planLayout(reading({ walls: box(0.1, 0.1, 0.9, 0.9) }), 0, 1);
    const upper = planLayout(reading({ walls: box(0.2, 0.2, 0.6, 0.6) }), 1, 1);
    const model = sketch(ground, upper);
    const anchors = [
      { from: [0.2, 0.2], to: [0.1, 0.1] }, { from: [0.6, 0.2], to: [0.9, 0.1] },
      { from: [0.2, 0.6], to: [0.1, 0.9] },
    ] satisfies { from: Point; to: Point }[];
    model.planRegistrations = [{ from: 1, to: 0, anchors }];
    const good = buildingFromSketch(model, [1, 1]);
    expect(good.geometry?.levels?.map((level) => level.base)).toEqual([0, 3.3]);
    expect(good.geometry?.walls.filter((wall) => wall.levelId === "level-1")).toHaveLength(4);
    expect(good.report.placement.join(" ")).toMatch(/3 corresponding plan landmarks/);
    anchors[2].to = [0.8, 0.9];
    const bad = buildingFromSketch(model, [1, 1]);
    expect(bad.geometry?.levels).toHaveLength(1);
    expect(bad.report.placement.join(" ")).toMatch(/inconsistent plan landmarks/);
  });

  it("edits the layout before rebuilding and protects confirmed rooms", () => {
    const layout = planLayout(reading(), 0, 1);
    const model = sketch(layout);
    const corrected = correctLayout(layout, { op: "add_wall", a: [0.5, 0.1], b: [0.5, 0.9] });
    const revised = replaceSketchLayout(model, layout, corrected);
    expect(revised?.spaces).toHaveLength(2);
    expect(buildingFromSketch(revised!, [1]).geometry?.rooms).toHaveLength(2);
    model.spaces[0].provenance = "confirmed";
    expect(replaceSketchLayout(model, layout, corrected)).toBeNull();
  });
});
