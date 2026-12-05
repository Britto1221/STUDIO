import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { validateGeometry } from "@/lib/geometry/validate";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { compileConstruction } from "@/lib/vision/construction";
import { Geometry } from "@/lib/vision/schemas";
import { applyEdit, carryConfirmed, preserveConfirmed } from "@/lib/model/canonical";
import { adaptiveStages, benchmarks } from "../../fixtures/architecture/benchmarks";

// The deterministic construction system must build every benchmark typology from a valid plan before any live
// model is asked to write such plans. Truth ranges are the benchmark author's intended overall dimensions.
describe.each(benchmarks)("benchmark $id: $name", ({ plan, sources, truth }) => {
  it("parses, compiles without issues, validates, and builds a complete scene", () => {
    const parsed = ConstructionPlan.safeParse(plan);
    expect(parsed.error?.issues ?? []).toEqual([]);
    const result = compileConstruction(parsed.data!, sources);
    expect(result.issues.filter((issue) => !/^(Wall|Opening)/.test(issue))).toEqual([]);
    const model = result.geometry!;
    expect(Geometry.safeParse(JSON.parse(JSON.stringify(model))).success).toBe(true);
    expect(validateGeometry(model).ok).toBe(true);
    expect(model.forms?.length ?? 0).toBeGreaterThanOrEqual(truth.forms);
    const { object } = buildReferenceScene(model, { textures: false });
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    expect(box.max.y).toBeGreaterThanOrEqual(truth.height[0]);
    expect(box.max.y).toBeLessThanOrEqual(truth.height[1]);
    expect(size.x).toBeGreaterThanOrEqual(truth.width[0]);
    expect(size.x).toBeLessThanOrEqual(truth.width[1]);
    let triangles = 0;
    object.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const position = node.geometry.getAttribute("position");
      triangles += (node.geometry.index?.count ?? position.count) / 3;
      for (let i = 0; i < position.array.length; i += 97) expect(Number.isFinite(position.array[i])).toBe(true);
    });
    expect(triangles).toBeGreaterThan(200);
  });
});

describe("benchmark H: adaptive refinement", () => {
  const compile = (plan: unknown, sources: number) => compileConstruction(ConstructionPlan.parse(plan), sources).geometry!;

  it("roofs the part of a storey that the storey above leaves exposed", () => {
    const model = compile(adaptiveStages.second, 2);
    const [ground, studio] = model.slabs!;
    expect(studio.outline).toEqual(ground.outline);
    expect(model.roof?.outline).toEqual([[8, 2], [16, 2], [16, 10], [8, 10]]);
  });

  it("keeps confirmed elements when a second reference refines the model", () => {
    let first = compile(adaptiveStages.first, 1);
    for (const elementId of ["level-1-wall-1", "level-1-wall-1-opening-2", "component-1"]) {
      const edit = applyEdit(first, { kind: "confirm_element", elementId });
      expect(edit.ok).toBe(true);
      if (edit.ok) first = edit.model;
    }
    first = { ...first, elementMaterials: [...(first.elementMaterials ?? []), { elementId: "level-1-wall-1", material: "brick", color: "#a0522d" }] };
    const second = compile(adaptiveStages.second, 2);
    const refined = carryConfirmed(first, second);
    expect(refined.ok).toBe(true);
    if (!refined.ok) return;
    expect(refined.lost).toEqual([]);
    expect(refined.kept.sort()).toEqual(["component-1", "level-1-wall-1", "level-1-wall-1-opening-2"]);
    expect(preserveConfirmed(first, refined.model).ok).toBe(true);
    expect(refined.model.levels).toHaveLength(2);
    expect(refined.model.elementMaterials?.find((item) => item.elementId === "level-1-wall-1")?.material).toBe("brick");
    // Without the merge the plain rebuild would downgrade them.
    expect(preserveConfirmed(first, second).ok).toBe(false);
  });

  it("reports confirmed elements the refinement no longer contains instead of dropping them", () => {
    let first = compile(adaptiveStages.first, 1);
    const edit = applyEdit(first, { kind: "confirm_element", elementId: "level-1-wall-1" });
    if (edit.ok) first = edit.model;
    const second = compile(adaptiveStages.second, 2);
    second.walls = second.walls.filter((wall) => wall.id !== "level-1-wall-1");
    second.openings = second.openings.filter((opening) => opening.wallId !== "level-1-wall-1");
    const refined = carryConfirmed(first, second);
    expect(refined.ok && refined.lost).toEqual(["level-1-wall-1"]);
  });
});
