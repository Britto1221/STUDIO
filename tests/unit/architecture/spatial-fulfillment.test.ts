import { describe, expect, it } from "vitest";
import { convertGeometry } from "@/lib/geometry/units";
import { floorAreaSqm } from "@/lib/geometry/floor-area";
import { compileConstruction } from "@/lib/vision/construction";
import { evaluateSpatialFulfillment, SpatialProgram } from "@/lib/vision/spatial-program";
import { benchmarks } from "../../fixtures/architecture/benchmarks";

describe("spatial fulfilment", () => {
  it("unions overlapping plates per elevation, fills covered voids, and counts distinct floors", () => {
    const result = compileConstruction(benchmarks[0].plan, benchmarks[0].sources);
    if (!result.geometry?.slabs?.length) throw new Error("Fixture has no floor slab");
    const slab = result.geometry.slabs[0];
    const rect = (x1: number, y1: number, x2: number, y2: number): [number, number][] => [[x1,y1],[x2,y1],[x2,y2],[x1,y2]];
    const model = { ...result.geometry, slabs: [
      { ...slab, outline: rect(0, 0, 10, 10), holes: [rect(2, 2, 4, 4)], base: 0 },
      { ...slab, id: "overlap", outline: rect(3, 0, 13, 10), holes: [], base: 0 },
      { ...slab, id: "upper", outline: rect(0, 0, 10, 10), holes: [], base: 3 },
      { ...slab, id: "roof", role: "roof" as const, outline: rect(0, 0, 10, 10), base: 6 },
    ] };
    // Ground: union 130 minus the 2 m² part of the void not covered by the second plate; upper: 100.
    expect(floorAreaSqm(model)).toBe(228);
    expect(floorAreaSqm(convertGeometry(model, "mm"))).toBeCloseTo(228);
  });

  it("subtracts courtyard voids, converts model units and reports insufficient area", () => {
    const result = compileConstruction(benchmarks[0].plan, benchmarks[0].sources);
    if (!result.geometry?.slabs?.length) throw new Error("Fixture has no floor slab");
    const model = {
      ...result.geometry,
      slabs: [{ ...result.geometry.slabs[0], outline: [[0, 0], [10, 0], [10, 10], [0, 10]] as [number, number][],
        holes: [[[1, 1], [9, 1], [9, 9], [1, 9]] as [number, number][]] }],
    };
    const program = SpatialProgram.parse({
      typology: "gallery", intent: "Gallery around a courtyard", siteContext: "Urban site",
      spaces: [{ id: "gallery", name: "Gallery", category: "program", zone: "public", level: 0,
        targetAreaM2: 120, daylight: "filtered", acoustics: "buffered" }],
      circulation: { primarySpine: "Entry route", verticalCores: [], entrances: ["Entry"] },
      hierarchy: { level1Site: "Site", level2Massing: "Court", level3Structure: "Frame", level4Envelope: "Walls", level5Detailing: "Finish" },
    });
    const metres = evaluateSpatialFulfillment(program, model);
    const millimetres = evaluateSpatialFulfillment(program, convertGeometry(model, "mm"));
    expect(metres.coverageRatio).toBe(0.3); // (100 - 64) / 120
    expect(millimetres.coverageRatio).toBe(metres.coverageRatio);
    expect(metres.ok).toBe(false);
    expect(metres.findings.some((finding) => finding.category === "spatial-proportion")).toBe(true);
    const boundary = evaluateSpatialFulfillment({ ...program, spaces: [{ ...program.spaces[0], targetAreaM2: 104 }] }, model);
    expect(boundary.coverageRatio).toBe(0.35);
    expect(boundary.findings.some((finding) => finding.category === "spatial-proportion")).toBe(true);
  });
});
