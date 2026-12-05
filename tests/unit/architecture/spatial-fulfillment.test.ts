import { describe, expect, it } from "vitest";
import { convertGeometry } from "@/lib/geometry/units";
import { compileConstruction } from "@/lib/vision/construction";
import { evaluateSpatialFulfillment, SpatialProgram } from "@/lib/vision/spatial-program";
import { benchmarks } from "../../fixtures/architecture/benchmarks";

describe("spatial fulfilment", () => {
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
