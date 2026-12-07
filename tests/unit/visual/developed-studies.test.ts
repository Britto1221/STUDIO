import { describe, expect, it } from "vitest";
import { compileConstruction } from "@/lib/vision/construction";
import { roomOverlap } from "@/lib/geometry/room-boundary";
import { furnitureCorners, polygonArea } from "@/lib/geometry/validate";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { interiorStation } from "@/lib/geometry/camera-views";
import { isFurnitureForm } from "@/lib/geometry/form-schema";
import { completionBenchmarks } from "../../fixtures/architecture/completion";
import { furnishedLibrary, furnishedResidence } from "../../fixtures/architecture/furnished";
import { stressBenchmarks } from "../../fixtures/architecture/stress";
import { courthouseStudy, developedStudy } from "../../fixtures/architecture/developed-studies";

const studies = [furnishedResidence, furnishedLibrary, ...completionBenchmarks.filter(({ id }) => id === "O-tropical"),
  ...stressBenchmarks.filter(({ id }) => ["historical-palace", "organic-cultural-centre"].includes(id)).map((item) => ({ ...item, sources: 0 }))];
const required: Record<string, string[]> = {
  "A-residence-furnished": ["lounge-chair", "table-group", "kitchen-run", "bed", "wc", "washbasin"],
  "O-tropical": ["desk-chair", "workstation"],
  "P-plan-elevation-furnished": ["bookshelf", "table-group"],
  "historical-palace": ["bench"],
  "organic-cultural-centre": ["exhibition-plinth", "bench"],
};

describe("developed offline scenes", () => {
  it("compiles the courthouse hierarchy, public forecourt and portico", () => {
    const { geometry, issues } = compileConstruction(courthouseStudy.plan, 0);
    expect(geometry, issues.join("\n")).not.toBeNull();
    expect(geometry!.slabs?.some(({ role }) => role === "site")).toBe(true);
    expect(geometry!.forms?.some(({ label, assemblyId }) => label === "Portico roof" && assemblyId)).toBe(true);
  });

  it("gives the library entry a dimensioned canopy that meets its forecourt", () => {
    const result = compileConstruction(developedStudy(furnishedLibrary.id, furnishedLibrary.plan), furnishedLibrary.sources);
    expect(result.geometry, result.issues.join("\n")).not.toBeNull();
    expect(result.geometry!.design?.intent).toContain("canopy");
    const canopy = result.geometry!.forms?.find((form) =>
      form.kind === "component" && form.label === "Library entry canopy" && form.component.type === "canopy");
    expect(canopy?.kind).toBe("component");
    if (canopy?.kind !== "component" || canopy.component.type !== "canopy") return;
    expect(canopy.component).toMatchObject({ width: 4.8, depth: 3.5, height: 3.6, thickness: 0.24, count: 2 });
    expect(canopy.base).toBe(0);
    const court = result.geometry!.slabs?.find(({ label }) => label === "Library entrance court");
    expect(court).toBeDefined();
    const [x, z] = canopy.center;
    const xs = court!.outline.map(([pointX]) => pointX);
    const zs = court!.outline.map(([, pointZ]) => pointZ);
    expect(x - canopy.component.width / 2).toBeGreaterThanOrEqual(Math.min(...xs));
    expect(x + canopy.component.width / 2).toBeLessThanOrEqual(Math.max(...xs));
    expect(z - canopy.component.depth / 2).toBeGreaterThanOrEqual(Math.min(...zs));
    expect(z + canopy.component.depth / 2).toBeCloseTo(Math.max(...zs) + 0.3, 5);
    const trees = result.geometry!.forms?.filter((form) => form.kind === "component" && form.component.type === "landscape" && form.component.shape === "tree") ?? [];
    expect(trees).toHaveLength(1);
    const tree = trees[0];
    if (tree?.kind !== "component" || tree.component.type !== "landscape" || tree.component.shape !== "tree") return;
    const treeCount = tree.component.count ?? 1;
    const treeRadius = tree.component.radius ?? 0;
    const treeWidth = tree.component.width ?? treeRadius * 2;
    expect(treeCount).toBe(2);
    const treeStride = Math.max(treeWidth, tree.component.depth ?? treeWidth) * 1.35;
    const treeHalfSpread = (treeCount - 1) * treeStride / 2 + treeRadius;
    expect(tree.center[0] + treeHalfSpread).toBeLessThan(canopy.center[0] - canopy.component.width / 2);
  });

  it.each(studies)("$id compiles with dimensioned room contents", ({ id, plan, sources }) => {
    const result = compileConstruction(developedStudy(id, plan), sources);
    expect(result.geometry, result.issues.join("\n")).not.toBeNull();
    const model = result.geometry!;
    const furniture = (model.forms ?? []).filter(isFurnitureForm);
    expect(furniture.map(({ component }) => component.shape))
      .toEqual(expect.arrayContaining(required[id]));
    if (id === "O-tropical") for (const { id: levelId } of model.levels ?? []) {
      expect(furniture.filter((form) => form.levelId === levelId && form.component.shape === "desk-chair").length).toBeGreaterThan(10);
    }
    for (const form of furniture.filter(({ id }) => id.startsWith("interior-"))) {
      const { component, center, rotation } = form;
      const room = model.rooms?.find(({ id }) => form.id.startsWith(`interior-${id}-`));
      expect(room?.levelId).toBe(form.levelId);
      const [x, y] = center;
      const footprint = furnitureCorners({ id: form.id, label: form.label, x, y, rotation,
        w: component.width, d: component.depth, h: component.height, color: "#888888" });
      expect(roomOverlap(footprint, room!.outline!)).toBeCloseTo(Math.abs(polygonArea(footprint)), 5);
    }
    expect(interiorStation(model)).not.toBeNull();
    const fixture = furniture.find(({ id }) => id.startsWith("interior-"))!;
    for (const detail of [1, 2, 3, 4] as const) {
      const { object } = buildReferenceScene(model, { detail, textures: false });
      expect(object.children.some((child) => child.userData.id === fixture.id)).toBe(detail >= 2);
    }
  });
});
