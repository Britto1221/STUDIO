import { describe, expect, it } from "vitest";
import { AnyNode } from "@pascal-app/core";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { SketchModel } from "@/lib/vision/schemas";
import { buildingFromSketch } from "@/lib/geometry/building";
import { pascalSceneFromGeometry } from "@/lib/pascal/scene";

describe("Pascal scene from Studio geometry", () => {
  const model = SketchModel.parse(trace.model);
  const { geometry } = buildingFromSketch(model, [trace.aspect]);
  const scene = pascalSceneFromGeometry(geometry!);

  it("produces nodes that Pascal's own schema accepts", () => {
    for (const node of Object.values(scene.nodes)) expect(() => AnyNode.parse(node)).not.toThrow();
  });

  it("keeps every wall, slab and level under a site and building", () => {
    const walls = Object.values(scene.nodes).filter((n) => n.type === "wall");
    const slabs = Object.values(scene.nodes).filter((n) => n.type === "slab");
    expect(walls.length).toBe(geometry!.walls.length);
    expect(slabs.length).toBe(geometry!.slabs!.length);
    expect(scene.rootNodeIds).toEqual(["site_main"]);
    const level = Object.values(scene.nodes).find((n) => n.type === "level")!;
    expect(level.parentId).toBe("building_main");
  });

  it("reports what Pascal does not model instead of dropping it", () => {
    const kinds = new Set(scene.unsupported.map((u) => u.kind));
    expect(kinds.has("stair")).toBe(true);
    expect(kinds.has("column")).toBe(false);
    expect(scene.unsupported.length).toBeGreaterThan(0);
  });

  it("reports canonical fields the preview does not draw instead of dropping them", () => {
    const [w0, w1] = geometry!.walls;
    const extended = pascalSceneFromGeometry({
      ...geometry!,
      facades: [{ side: "front", description: "Brick front", source: 0, provenance: "confirmed" }],
      elementMaterials: [{ elementId: w0.id, material: "brick", color: "#b5654a" }],
      uncertainty: [
        { elementId: w0.id, level: "high", reason: "Inferred from a faint line" },
        { elementId: w1.id, level: "low", reason: "Measured on the drawing" },
      ],
    });
    const kinds = extended.unsupported.map((u) => u.kind);
    expect(kinds).toContain("facade");
    expect(kinds).toContain("material");
    // Only medium and high uncertainty is listed; low is a measured value, not a caveat.
    expect(kinds.filter((k) => k === "uncertainty")).toHaveLength(1);
  });

  it("keeps curved rooms as many straight walls, not a box", () => {
    const walls = Object.values(scene.nodes).filter((n) => n.type === "wall" && n.parentId?.startsWith("level"));
    expect(walls.length).toBeGreaterThanOrEqual(60);
  });
});
