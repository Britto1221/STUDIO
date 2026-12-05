import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { polygonArea, pointInPolygon } from "@/lib/geometry/validate";
import polygon from "polygon-clipping";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { compileConstruction } from "@/lib/vision/construction";
import { offsetPolygon } from "@/lib/vision/massing";
import { assessDesign } from "@/lib/architecture/assess";
import { Geometry } from "@/lib/vision/schemas";
import { compositionBenchmarks } from "../../fixtures/architecture/composition";

const rect = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const storey = (name: string, ring: [number, number][]) => ({
  name, height: 4, slabThickness: 0.3, perimeter: ring.map((at, i) => ({ at, thickness: 0.4, ...(i === 0 ? { visibleIn: [0] } : {}) })),
});

// A drawn three-storey front block, composed with a rear wing around a courtyard void, an interlocking stair
// tower, a stepped terrace, a cantilevered upper volume and a barrel-roofed hall.
const plan = ConstructionPlan.parse({
  title: "Composed institute",
  references: [{ source: 0, role: "geometry", side: "front", note: "Front elevation." }],
  levels: [storey("Ground", rect(0, 0, 30, 12)), storey("First", rect(0, 0, 30, 12)), storey("Second", rect(0, 0, 30, 12))],
  roof: { kind: "flat", pitchDeg: 0 },
  materials: { floor: "#d2cac2", walls: "#e8e2d8", ceiling: "#dedbd8", roof: "#6d6a66" },
  design: { intent: "A front block with a courtyard behind.", confirmed: ["Front"], missing: ["Rear"], styles: [], principles: [],
    roofStrategy: "Flat roofs with a barrel hall.", materialStrategy: "Render." },
  masses: [
    { label: "Rear wing", outline: rect(0, 10, 30, 32), from: 0, to: 1, rationale: "Encloses the court." },
    { label: "Courtyard", outline: rect(8, 16, 22, 26), from: 0, to: 1, subtract: true },
    { label: "Terraced block", outline: rect(30, 0, 42, 12), from: 0, to: 2, setback: 2 },
    { label: "Cantilever", outline: rect(-6, 2, 4, 10), from: 2, to: 2, glazed: true },
    { label: "Hall", outline: rect(30, 12, 42, 30), from: 0, to: 0, roof: "barrel", bay: 4 },
  ],
  assumptions: ["Rear composed."],
});

describe("massing composition", () => {
  it("offsets polygons inwards", () => {
    expect(offsetPolygon(rect(0, 0, 10, 10), -1)).toEqual([[1, 1], [9, 1], [9, 9], [1, 9]]);
  });

  it("compiles masses into clipped walls, plates, voids and roofs without touching the drawn storeys", () => {
    const result = compileConstruction(plan, 1);
    expect(result.issues).toEqual([]);
    const model = Geometry.parse(JSON.parse(JSON.stringify(result.geometry)));
    const drawn = model.walls.filter((wall) => wall.provenance === "observed");
    expect(drawn.map(({ a, b }) => [a, b])).toEqual(Array.from({ length: 3 }, () => [[0, 0], [30, 0]]));
    const wing = model.walls.filter((wall) => wall.id.startsWith("mass-1-"));
    // The wing's front edge runs inside the drawn block, so only its part beyond y = 12 is built.
    expect(wing.every((wall) => Math.min(wall.a[1], wall.b[1]) >= 12 - 1e-6)).toBe(true);
    // Its walls stop at the courtyard; the court is lined with its own walls on both wing storeys.
    const court = model.walls.filter((wall) => wall.id.startsWith("mass-2-"));
    expect(court).toHaveLength(8);
    expect(model.slabs?.find((slab) => slab.id === "mass-1-rear-wing-1-slab")?.holes).toHaveLength(1);
    // The terrace steps back 2 m a storey; the cantilever's plate is its soffit over open ground.
    const terrace = model.slabs!.filter((slab) => slab.id.startsWith("mass-3-") && slab.role !== "roof");
    expect(terrace.map((slab) => Math.max(...slab.outline.map(([x]) => x)) - Math.min(...slab.outline.map(([x]) => x)))).toEqual([12, 8, 4]);
    expect(model.slabs?.find((slab) => slab.id === "mass-4-cantilever-3-slab")).toMatchObject({ base: 8 });
    expect(model.walls.filter((wall) => wall.id.startsWith("mass-4-")).every((wall) => wall.glazed)).toBe(true);
    expect(model.forms?.find((form) => form.id === "mass-5-hall-roof-form")).toMatchObject({ role: "vault", base: 4 });
    // Every composed window sits on a composed wall, inside its length.
    for (const opening of model.openings.filter((item) => item.wallId.startsWith("mass-"))) {
      const wall = model.walls.find((item) => item.id === opening.wallId)!;
      expect(opening.offset + opening.width).toBeLessThanOrEqual(Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]) + 1e-6);
    }
    expect(model.footprints?.filter((item) => item.void)).toHaveLength(2);
  });

  it("refuses a mass that floats free of the building and reads the composition", () => {
    const floating = ConstructionPlan.parse({ ...plan, masses: [{ label: "Pavilion", outline: rect(60, 60, 70, 70), from: 0, to: 0 }] });
    expect(compileConstruction(floating, 1).issues.join(" ")).toMatch(/Pavilion does not touch/);
    floating.masses![0].detached = true;
    expect(compileConstruction(floating, 1).issues).toEqual([]);
    const axial = ConstructionPlan.parse({ ...plan, strategy: { typology: "Institute", composition: "axial-symmetric", primary: "Front block",
      assemblies: [{ name: "Front block", role: "primary-mass", method: "perimeter-walls" }] } });
    const findings = assessDesign(compileConstruction(axial, 1).geometry!).findings.filter((item) => item.kind === "composition");
    const text = findings.map((item) => item.message).join(" ");
    expect(text).toMatch(/terraced block sits off the composition's axis/);
    expect(text).toMatch(/cantilever cantilevers 6\.0 m/);
    expect(text).not.toMatch(/courtyard is/);
  });

  it("gives interlocking walls a single exterior side and builds the whole composition", () => {
    const result = compileConstruction(plan, 1);
    const { object } = buildReferenceScene(result.geometry!, { detail: 2, textures: false });
    const bounds = new THREE.Box3().setFromObject(object);
    expect(bounds.max.y).toBeGreaterThan(12);
    expect(bounds.min.x).toBeLessThan(-5);
  });

  it("rejects a void that splits the primary envelope or cuts a referenced slab", () => {
    const split = ConstructionPlan.parse({ ...plan, masses: [{ label: "Trench", outline: rect(12, -1, 18, 13), from: 0, to: 0, subtract: true }] });
    expect(compileConstruction(split, 1).issues.join(" ")).toMatch(/Voids separate/);
    const hole = ConstructionPlan.parse({ ...plan, levels: plan.levels.map((level) => ({ ...level, visibleIn: [0] })),
      masses: [{ label: "Light well", outline: rect(12, 2, 18, 10), from: 0, to: 0, subtract: true }] });
    expect(compileConstruction(hole, 1).issues.join(" ")).toMatch(/cuts the referenced plate Ground/);
  });

  it("does not count the footprint of a cut-out court as support for an upper mass", () => {
    const unsupported = ConstructionPlan.parse({ ...plan,
      levels: [storey("Ground", rect(0, 0, 30, 30)), ...plan.levels.slice(1)],
      masses: [
        { label: "Open court", outline: rect(8, 17, 20, 27), from: 0, to: 0, subtract: true },
        { label: "Floating studio", outline: rect(10, 19, 18, 25), from: 1, to: 1 },
      ],
    });
    expect(compileConstruction(unsupported, 1).issues.join(" ")).toMatch(/Floating studio does not touch/);
  });

  it("keeps the institute courtyard open and gives each plate and shared wall one owner", () => {
    const [fixture] = compositionBenchmarks;
    const result = compileConstruction(ConstructionPlan.parse(fixture.plan), fixture.sources);
    expect(result.issues).toEqual([]);
    const model = result.geometry!;
    const slabs = model.slabs!;
    const court: [number, number] = [18, 23];
    for (const [index, slab] of slabs.entries()) {
      expect(pointInPolygon(court, slab.outline) && !slab.holes?.some((hole) => pointInPolygon(court, hole))).toBe(false);
      for (const other of slabs.slice(index + 1).filter((item) => item.base === slab.base)) {
        const shared = polygon.intersection([slab.outline, ...(slab.holes ?? [])], [other.outline, ...(other.holes ?? [])]);
        expect(shared.reduce((sum, rings) => sum + rings.reduce((area, ring) => area + polygonArea(ring), 0), 0)).toBeCloseTo(0, 7);
      }
    }
    expect(model.walls.some(({ a, b, base }) => base === 0 && a[1] === 42 && b[1] === 42
      && Math.min(a[0], b[0]) < 28 && Math.max(a[0], b[0]) > 8)).toBe(false);
    const doors = model.openings.filter(({ kind }) => kind === "door").map(({ wallId }) => wallId);
    expect(doors).toContain("level-1-wall-3");
    expect(doors.some((id) => id.startsWith("mass-3-rear-range"))).toBe(true);
    expect(model.stairs?.map(({ fromLevelId, toLevelId }) => [fromLevelId, toLevelId]))
      .toEqual([["level-1", "level-2"], ["level-2", "level-3"]]);
    for (const stair of model.stairs ?? []) {
      expect(slabs.some(({ levelId, holes }) => levelId === stair.toLevelId
        && holes?.some((hole) => pointInPolygon(stair.path.at(-1)!, hole)))).toBe(true);
    }
  });
});
