import { describe, expect, it, vi } from "vitest";
import { exportModelGlb } from "@/features/vision/export/model";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { wallPath } from "@/lib/geometry/wall-path";
import { applyOperations } from "@/lib/model/operations";
import { pascalSceneFromGeometry } from "@/lib/pascal/scene";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { attachConstructionForms, compileConstruction } from "@/lib/vision/construction";
import { Geometry } from "@/lib/vision/schemas";

// Ground truth for a two-storey gallery: curved glazed front, a narrower upper floor,
// one stair cut, one swept canopy, and a closed lofted roof over the upper level.
const gallery = ConstructionPlan.parse({
  title: "River gallery",
  references: [
    { source: 0, role: "geometry", side: "front", note: "Curved glazing and entrance canopy." },
    { source: 1, role: "geometry", side: "rear", note: "Rear window and the upper setback." },
  ],
  levels: [
    { name: "Ground", height: 4, slabThickness: 0.25, perimeter: [
      { at: [0, 0], thickness: 0.22, curveOffset: 1, glazed: true, visibleIn: [0],
        openings: [{ kind: "door", offset: 4, width: 1.8, height: 2.4, sill: 0, visibleIn: [0] }] },
      { at: [12, 0], thickness: 0.22 }, { at: [12, 8], thickness: 0.22, visibleIn: [1] }, { at: [0, 8], thickness: 0.22 },
    ] },
    { name: "Upper gallery", height: 3.2, slabThickness: 0.22, perimeter: [
      { at: [1, 1], thickness: 0.22 }, { at: [11, 1], thickness: 0.22 },
      { at: [11, 7], thickness: 0.22, visibleIn: [1], openings: [
        { kind: "window", offset: 3, width: 2, height: 1.2, sill: 1, visibleIn: [1] },
      ] },
      { at: [1, 7], thickness: 0.22 },
    ], voids: [[[3, 3], [7, 3], [7, 5], [3, 5]]] },
  ],
  stairs: [{ name: "Gallery stair", from: 0, path: [[2, 4], [6, 4]], width: 1.2 }],
  columns: [{ level: 0, at: [9, 4], radius: 0.18 }],
  roof: { kind: "none", pitchDeg: 0 },
  materials: { floor: "#d2cac2", walls: "#eee7df", ceiling: "#dedbd8", roof: "#454d50" },
  forms: [
    { label: "Entry canopy", kind: "sweep", role: "canopy", level: 0, offset: 2.8, curve: "bezier",
      points: [[1, 0], [4, -1.2], [8, -1.2], [11, 0]], width: 1.8, height: 0.24, visibleIn: [0] },
    { label: "Gallery roof", kind: "loft", role: "roof", profiles: [
      { elevation: 0, outline: [[1, 1], [11, 1], [11, 7], [1, 7]] },
      { elevation: 1.4, outline: [[2, 2], [10, 1.5], [10, 6], [2, 6.5]] },
    ] },
  ],
  assumptions: ["Unseen side walls are proposed.", "The upper gallery layout is open."],
});

describe("architectural construction from references", () => {
  it("compiles a coherent envelope into one editable and exportable model", async () => {
    const result = compileConstruction(gallery, 2);
    expect(result.issues).toEqual([]);
    if (!result.geometry) throw new Error("Expected a building.");
    const model = Geometry.parse(JSON.parse(JSON.stringify(result.geometry)));
    expect(model.levels?.map(({ base }) => base)).toEqual([0, 4]);
    expect(model.walls).toHaveLength(8);
    expect(model.floor.length).toBeGreaterThan(4);
    expect(wallPath(model.walls[0]).arc).toBeTruthy();
    expect(model.openings.map(({ wallId }) => wallId)).toEqual(["level-1-wall-1", "level-2-wall-3"]);
    expect(model.stairs?.[0]).toMatchObject({ base: 0, top: 4, toLevelId: "level-2" });
    expect(model.forms).toMatchObject([{ base: 2.8, provenance: "observed" }, { base: 7.2, provenance: "inferred" }]);
    expect(model.sourceLinks?.filter(({ elementId }) => elementId.includes("opening")).map(({ source }) => source)).toEqual([0, 1]);
    expect(model.walls[1].provenance).toBe("inferred");
    const { object } = buildReferenceScene(model, { textures: false });
    expect(object.getObjectByName("Entry canopy")).toBeTruthy();
    expect(object.getObjectByName("Gallery roof")).toBeTruthy();
    const pascal = pascalSceneFromGeometry(model);
    expect(Object.values(pascal.nodes).filter(({ type }) => type === "wall")).toHaveLength(8);
    expect(pascal.unsupported.map(({ kind }) => kind)).toEqual(expect.arrayContaining(["parametric_sweep", "parametric_loft"]));
    expect(applyOperations(model, [{ kind: "set_form_parameter", formId: "form-1", parameter: "width", value: 2 }]).ok).toBe(true);

    // The exporter uses FileReader only to convert Blobs into buffers in binary mode.
    vi.stubGlobal("FileReader", class {
      result: ArrayBuffer | null = null;
      onloadend?: () => void;
      readAsArrayBuffer(blob: Blob) {
        void blob.arrayBuffer().then((buffer) => { this.result = buffer; this.onloadend?.(); });
      }
    });
    try {
      const glb = Buffer.from(await (await exportModelGlb(model)).arrayBuffer());
      expect(glb.subarray(0, 4).toString()).toBe("glTF");
      expect(glb.readUInt32LE(8)).toBe(glb.length);
      const asset = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)).trim()) as { nodes: { name?: string }[] };
      expect(asset.nodes.map(({ name }) => name)).toEqual(expect.arrayContaining(["Entry canopy", "Gallery roof", "level-1-wall-1"]));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("supports a single photo with explicit uncertainty and a conventional roof on the upper footprint", () => {
    const plan = structuredClone(gallery);
    plan.references.pop();
    plan.levels[0].perimeter[2].visibleIn = undefined;
    plan.levels[1].perimeter[2].visibleIn = undefined;
    plan.levels[1].perimeter[2].openings![0].visibleIn = undefined;
    plan.forms!.pop();
    plan.roof = { kind: "flat", pitchDeg: 0 };
    const result = compileConstruction(plan, 1);
    expect(result.issues).toEqual([]);
    expect(result.geometry?.roof.outline).toEqual([[1, 1], [11, 1], [11, 7], [1, 7]]);
    expect(result.geometry?.roof.provenance).toBe("inferred");
    expect(result.geometry?.facades?.map(({ side }) => side)).toEqual(["front"]);
  });

  it("rejects conflicting reference indices, a blocked stair, and edits to confirmed project facts", () => {
    expect(compileConstruction(gallery, 1).geometry).toBeNull();
    const blocked = structuredClone(gallery);
    blocked.levels[1].voids = [];
    expect(compileConstruction(blocked, 2).issues[0]).toContain("upper slab");
    const facts = [{ key: "building.floor_count", label: "Storeys", value: "3", unit: null,
      provenance: "confirmed" as const, category: "project", source: "User" }];
    expect(compileConstruction(gallery, 2, facts).issues[0]).toContain("confirmed count");
  });

  it("registers supplementary forms while preserving reviewed plan walls and slabs", () => {
    const model = compileConstruction(gallery, 2).geometry;
    if (!model) throw new Error("Expected the gallery geometry.");
    const plan = structuredClone(gallery);
    plan.planRegistration = { source: 0, anchors: [
      { image: [0, 1], model: [0, 0] }, { image: [1, 1], model: [12, 0] },
      { image: [1, 0], model: [12, 8] }, { image: [0, 0], model: [0, 8] },
    ] };
    const base = { geometry: { ...model, forms: [], sourceLinks: [], uncertainty: [] },
      report: { unplaced: [], assumptions: [], placement: [] },
      projectPlanPoint: (_source: number, [x, y]: [number, number]): [number, number] => [12 * x, 8 * (1 - y)] };
    const result = attachConstructionForms(base, plan, 2);
    expect(result.issues).toEqual([]);
    expect(result.geometry?.walls).toEqual(base.geometry.walls);
    expect(result.geometry?.slabs).toEqual(base.geometry.slabs);
    const canopy = result.geometry?.forms?.[0];
    expect(canopy).toMatchObject({ id: "detail-form-1", width: 1.8, base: 2.8 });
    if (canopy?.kind !== "sweep") throw new Error("Expected a registered sweep.");
    expect(canopy.spine.points.map(([x]) => x)).toEqual([1, 4, 8, 11]);
    expect(canopy.spine.points[1][1]).toBeCloseTo(-1.2);
    expect(canopy.spine.points[2][1]).toBeCloseTo(-1.2);
    plan.planRegistration.anchors[2].model = [6, 4];
    expect(attachConstructionForms(base, plan, 2).geometry).toBeNull();
  });

  it("registers a proposed wing, court and bridge onto reviewed slabs without replacing existing geometry", () => {
    const geometry = compileConstruction(gallery, 2).geometry!;
    geometry.walls[1].provenance = "confirmed";
    geometry.openings[0].provenance = "confirmed";
    geometry.slabs![0].provenance = "confirmed";
    const before = structuredClone(geometry);
    // The reviewed east wall is x=12. The proposal uses a survey frame translated from the drawing.
    const rect = (x: number, y: number, x1: number, y1: number): [number, number][] =>
      [[100 + x, 50 + y], [100 + x1, 50 + y], [100 + x1, 50 + y1], [100 + x, 50 + y1]];
    const plan = ConstructionPlan.parse({ ...gallery, forms: [], planRegistration: { source: 0, anchors: [
      { image: [0, 1], model: [100, 50] }, { image: [1, 1], model: [112, 50] }, { image: [1, 0], model: [112, 58] },
    ] }, masses: [
      { label: "East wing", outline: rect(12, 0, 27, 8), from: 0, to: 0, entryEdge: 0 },
      { label: "Wing court", outline: rect(15, 2, 21, 6), from: 0, to: 0, subtract: true },
      { label: "Gallery bridge", outline: rect(11, 5, 27, 7.5), from: 1, to: 1, glazed: true },
    ] });
    const reviewed = { geometry, report: { unplaced: [], assumptions: [], placement: [] },
      projectPlanPoint: (_source: number, [x, y]: [number, number]): [number, number] => [12 * x, 8 * (1 - y)] };
    const result = attachConstructionForms(reviewed, plan, 2);
    expect(result.issues).toEqual([]);
    expect(result.geometry?.walls.slice(0, geometry.walls.length)).toEqual(before.walls);
    expect(result.geometry?.openings.slice(0, geometry.openings.length)).toEqual(before.openings);
    expect(result.geometry?.slabs?.slice(0, geometry.slabs?.length)).toEqual(before.slabs);
    expect(result.geometry?.slabs?.find(({ id }) => id === "mass-1-east-wing-1-slab")?.holes).toHaveLength(1);
    expect(result.geometry?.walls.some(({ id, a, b }) => id.startsWith("mass-1-")
      && Math.abs(a[0] - 12) < 1e-6 && Math.abs(b[0] - 12) < 1e-6)).toBe(false);
    expect(result.geometry?.walls.find(({ id }) => id.startsWith("mass-3-"))).toMatchObject({ base: 4, glazed: true });
    const cutsReviewedPlate = structuredClone(plan);
    cutsReviewedPlate.masses![1].outline = rect(3, 2, 8, 6);
    expect(attachConstructionForms(reviewed, cutsReviewedPlate, 2).issues.join(" ")).toContain("cuts the referenced plate Ground");
    expect(geometry).toEqual(before);
  });
});
