import { describe, expect, it } from "vitest";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { buildingFromSketch } from "@/lib/geometry/building";
import { pascalSceneFromGeometry } from "@/lib/pascal/scene";
import { applyOperations } from "@/lib/model/operations";
import { SketchModel, type Geometry } from "@/lib/vision/schemas";

// Both viewers read the same canonical model. The Pascal side is checked here against the canonical walls, before
// and after a change made through the operation layer. The 3D studio receives the same geometry object as a prop
// (see src/features/vision/studio.tsx), so an edit that reaches Pascal also reaches the 3D studio. Rendering itself
// is not checked here: that needs a browser, which is not available to these tests.
const base = (): Geometry => buildingFromSketch(SketchModel.parse(trace.model), [trace.aspect]).geometry!;
const safe = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 60) || "x";

describe("Pascal reads the canonical model", () => {
  it("every canonical wall is a Pascal wall with the same ends and height", () => {
    const model = base();
    const scene = pascalSceneFromGeometry(model);
    for (const wall of model.walls) {
      const node = scene.nodes[`wall_${safe(wall.id)}`] as unknown as { start: [number, number]; end: [number, number]; height: number };
      expect(node, wall.id).toBeDefined();
      expect(node.start[0]).toBeCloseTo(wall.a[0], 6);
      expect(node.start[1]).toBeCloseTo(wall.a[1], 6);
      expect(node.end[0]).toBeCloseTo(wall.b[0], 6);
      expect(node.end[1]).toBeCloseTo(wall.b[1], 6);
      expect(node.height).toBeCloseTo(wall.height, 6);
    }
  });

  it("after a change through the operation layer, only the changed wall differs in Pascal", () => {
    const before = base();
    const target = before.walls[0]!;
    const result = applyOperations(before, [{ kind: "set_wall_height", wallId: target.id, height: target.height + 0.5 }]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const a = pascalSceneFromGeometry(before).nodes;
    const b = pascalSceneFromGeometry(result.model).nodes;
    const changed = Object.keys(b).filter((id) => JSON.stringify(a[id]) !== JSON.stringify(b[id]));
    expect(changed).toEqual([`wall_${safe(target.id)}`]);
  });
});
