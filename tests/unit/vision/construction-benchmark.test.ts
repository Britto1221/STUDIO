import { describe, expect, it } from "vitest";
import { Box3, Mesh, Vector3 } from "three";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { compileConstruction } from "@/lib/vision/construction";
import { architecturalFixtures } from "../../fixtures/architecture/scenes";

describe("whole-building construction ground truth", () => {
  for (const fixture of architecturalFixtures) it(`compiles the ${fixture.id} envelope and source evidence`, () => {
    const result = compileConstruction(fixture.plan, fixture.inputs.length);
    expect(result.issues).toEqual([]);
    if (!result.geometry) throw new Error("The reference fixture did not compile.");
    const model = result.geometry;
    const size = (axis: 0 | 1) => {
      const values = model.walls.flatMap(({ a, b }) => [a[axis], b[axis]]);
      return Math.max(...values) - Math.min(...values);
    };
    expect([size(0), size(1)]).toEqual(fixture.truth.dimensions);
    expect(model.walls).toHaveLength(fixture.truth.walls);
    expect(model.openings).toHaveLength(fixture.truth.openings);
    expect(model.forms?.map(({ label }) => label)).toEqual(fixture.truth.forms);
    expect(new Set(model.sourceLinks?.map(({ source }) => source)).size).toBe(fixture.inputs.length);
    const scene = buildReferenceScene(model, { textures: false });
    for (const name of fixture.truth.forms) expect(scene.object.getObjectByName(name)).toBeTruthy();
    const bounds = new Box3().setFromObject(scene.object);
    expect(bounds.max.y).toBeGreaterThanOrEqual(model.levels![0].height - 1e-6);
  });

  it("closes both visible gable ends and keeps the ridge along the specified direction", () => {
    const fixture = architecturalFixtures[0];
    const model = compileConstruction(fixture.plan, 1).geometry;
    if (!model) throw new Error("Expected the cottage model.");
    const scene = buildReferenceScene(model, { textures: false });
    const closure = scene.roof.children.find((part) => part.userData.kind === "roof-infill");
    expect(closure).toBeInstanceOf(Mesh);
    if (!(closure instanceof Mesh)) throw new Error("Expected wall infill below the roof.");
    const points = closure.geometry.getAttribute("position");
    const ridgeHeight = model.levels![0].height + (fixture.truth.dimensions[0] / 2) * Math.tan(28 * Math.PI / 180);
    const peaks = Array.from({ length: points.count }, (_, index) => new Vector3().fromBufferAttribute(points, index))
      .filter((point) => Math.abs(point.y - ridgeHeight) < 1e-5);
    expect(peaks.length).toBeGreaterThan(1);
    expect(new Set(peaks.map(({ z }) => z + 0))).toEqual(new Set([0, -6]));
    expect(peaks.every(({ x }) => x === 4)).toBe(true);
  });

  it("connects two occupied levels and keeps circulation, wing roofs, and balcony details in one model", () => {
    const fixture = architecturalFixtures.find(({ id }) => id === "multistorey")!;
    const model = compileConstruction(fixture.plan, 2).geometry;
    if (!model) throw new Error("Expected the civic centre.");
    expect(model.levels?.map(({ base }) => base)).toEqual([0, 3.8]);
    expect(model.stairs?.[0]).toMatchObject({ fromLevelId: "level-1", toLevelId: "level-2", base: 0, top: 3.8 });
    const [approach, threshold] = model.stairs![1].path;
    expect(model.stairs?.[1]).toMatchObject({ base: -0.3, top: 0, toLevelId: "level-1" });
    expect(approach[0]).toBeCloseTo(2.6);
    expect(approach[1]).toBeLessThan(threshold[1]);
    expect(threshold[1]).toBeCloseTo(-0.1);
    expect(model.slabs?.[1].holes).toHaveLength(1);
    expect(model.columns).toHaveLength(2);
    expect(model.pergolas?.[0].label).toBe("Courtyard shade");
    expect(model.elementMaterials).toEqual(expect.arrayContaining([expect.objectContaining({ material: "stone" })]));
    const scene = buildReferenceScene(model, { textures: false });
    const counts = { door: 0, glass: 0 };
    scene.object.traverse((node) => {
      if (node.userData.kind === "door-leaf") counts.door++;
      if (node.userData.kind === "glass") counts.glass++;
    });
    expect(counts.door).toBe(1);
    expect(counts.glass).toBeGreaterThan(3);
  });
});
