import { describe, expect, it } from "vitest";
import { AnyNode, getLevelElevations } from "@pascal-app/core";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { SketchModel } from "@/lib/vision/schemas";
import { buildingFromSketch } from "@/lib/geometry/building";
import { pascalSceneFromGeometry } from "@/lib/pascal/scene";
import { compileConstruction } from "@/lib/vision/construction";
import { compositionBenchmarks } from "../../fixtures/architecture/composition";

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

  it("places composed floor and roof slabs at their canonical heights in Pascal", () => {
    const [fixture] = compositionBenchmarks;
    const composed = compileConstruction(fixture.plan, fixture.sources).geometry!;
    const pascal = pascalSceneFromGeometry(composed);
    const elevations = getLevelElevations(pascal.nodes);
    for (const slab of composed.slabs ?? []) {
      const node = pascal.nodes[`slab_${slab.id}`];
      expect(node.type).toBe("slab");
      if (node.type !== "slab") continue;
      expect((elevations.get(node.parentId!)?.baseY ?? 0) + node.elevation).toBeCloseTo(slab.base, 6);
      expect(node.holes).toEqual(slab.holes ?? []);
    }
  });

  it("maps a surveyed site polygon and an authored slab finish without changing canonical geometry", () => {
    const boundary: [number, number][] = [[-5, -5], [40, -3], [38, 30], [-6, 29]];
    const slab = geometry!.slabs![0];
    const input = { ...geometry!, siteEvidence: { source: "Measured field reference", provenance: "confirmed" as const, boundary },
      elementMaterials: [{ elementId: slab.id, material: "brick", color: "#aa644f" }] };
    const mapped = pascalSceneFromGeometry(input);
    expect(mapped.nodes.site_main).toMatchObject({ polygon: { points: boundary } });
    expect(mapped.nodes[`slab_${slab.id.replace(/[^A-Za-z0-9_-]/g, "_")}`]).toMatchObject({ material: { preset: "brick" } });
    expect(mapped.unsupported.some(({ id, kind }) => id === slab.id && kind === "material")).toBe(false);
    expect(input.siteEvidence.boundary).toEqual(boundary);
  });

  it("uses a native glazed door leaf, open passage and hosted column elevation and finish", () => {
    const host = geometry!.levels![0];
    const [door, second] = geometry!.openings.filter(({ kind }) => kind === "door");
    const input = { ...geometry!, openings: geometry!.openings.map((opening) => opening.id === door.id ? { ...opening, assembly: "glazed" as const }
      : opening.id === second.id ? { ...opening, assembly: "open" as const } : opening),
      columns: [{ id: "raised-post", at: [2, 3] as [number, number], levelId: host.id, radius: 0.2, height: 2.3, base: host.base + 0.4, provenance: "proposed" as const }],
      elementMaterials: [{ elementId: "raised-post", material: "timber", color: "#8a6a50" }] };
    const mapped = pascalSceneFromGeometry(input);
    expect(mapped.nodes[`door_${door.id.replace(/[^A-Za-z0-9_-]/g, "_")}`]).toMatchObject({ segments: [{ type: "glass", heightRatio: 1 }] });
    expect(mapped.nodes[`door_${second.id.replace(/[^A-Za-z0-9_-]/g, "_")}`]).toMatchObject({ openingKind: "opening", threshold: false });
    expect(mapped.nodes["column_raised-post"]).toMatchObject({ parentId: `level_${host.id}`, position: [2, 0.4, 3], material: { preset: "wood" } });
  });

  it("reports what Pascal does not model instead of dropping it", () => {
    const kinds = new Set(scene.unsupported.map((u) => u.kind));
    expect(kinds.has("stair")).toBe(true);
    expect(kinds.has("column")).toBe(false);
    expect(kinds.has("door") || kinds.has("window")).toBe(false);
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
    // A wall's own material is drawn by Pascal, with Pascal's brick preset, so it is not listed.
    expect(kinds).not.toContain("material");
    const wall = Object.values(extended.nodes).find((n) => n.id === `wall_${w0.id.replace(/[^A-Za-z0-9_-]/g, "_")}`) as { material?: { preset?: string } };
    expect(wall.material?.preset).toBe("brick");
    // Uncertainty is geometric and is not a renderer gap: it never appears among the unsupported items.
    expect(kinds).not.toContain("uncertainty");
  });

  it("puts the site's property line around the building, not Pascal's default square at the origin", () => {
    const site = scene.nodes.site_main as { polygon: { points: [number, number][] } };
    const xs = site.polygon.points.map((p) => p[0]), ys = site.polygon.points.map((p) => p[1]);
    for (const wall of geometry!.walls) for (const [x, y] of [wall.a, wall.b]) {
      expect(x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys)).toBe(true);
    }
  });

  it("draws every door and window as a Pascal node on its wall, and glazed walls as curtain walls", () => {
    const doors = Object.values(scene.nodes).filter((n) => n.type === "door");
    const windows = Object.values(scene.nodes).filter((n) => n.type === "window");
    expect(doors.length + windows.length).toBe(geometry!.openings.length);
    for (const opening of [...doors, ...windows] as { parentId: string; position: number[] }[]) {
      const wall = scene.nodes[opening.parentId as keyof typeof scene.nodes] as { children: string[] };
      expect(wall.children).toContain((opening as unknown as { id: string }).id);
    }
    expect(scene.unsupported.some((u) => u.kind === "door" || u.kind === "window")).toBe(false);
    const glazed = pascalSceneFromGeometry({ ...geometry!, walls: geometry!.walls.map((w, i) => (i === 0 ? { ...w, glazed: true } : w)) });
    expect(Object.values(glazed.nodes).filter((n) => n.type === "wall" && (n as { wallType?: string }).wallType === "curtain")).toHaveLength(1);
  });

  it("keeps curved rooms as many straight walls, not a box", () => {
    const walls = Object.values(scene.nodes).filter((n) => n.type === "wall" && n.parentId?.startsWith("level"));
    expect(walls.length).toBeGreaterThanOrEqual(60);
  });
});
