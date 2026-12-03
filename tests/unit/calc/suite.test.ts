import { describe, expect, it } from "vitest";
import { FORMS, runCalculator } from "@/features/calculators/forms";
import { CALCULATORS } from "@/features/calculators/registry";
import { carpetArea, polygonArea } from "@/lib/calc/area";
import { ramp, staircase } from "@/lib/calc/circulation";
import { concreteMix, finishes, masonry } from "@/lib/calc/materials";
import { occupancy, parking, siteCoverage } from "@/lib/calc/planning";
import { ISO_SHEETS, printResolution, sheetSize } from "@/lib/calc/print";
import { COMMON_SCALES } from "@/lib/calc/scale";
import type { Outcome } from "@/lib/calc/types";

function valid(outcome: Outcome) {
  if (!outcome.ok) throw new Error(outcome.errors.join(" "));
  return outcome.result;
}

function value(outcome: Outcome, label: string) {
  return valid(outcome).values.find((item) => item.label === label)?.value;
}

describe("calculator forms", () => {
  it("provides every registered calculator and requested common scale", () => {
    expect(Object.keys(FORMS).sort()).toEqual(CALCULATORS.map(({ slug }) => slug).sort());
    expect(COMMON_SCALES).toEqual(expect.arrayContaining([1, 2, 5, 10, 20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 350, 400, 500, 750, 1000, 1500, 2000, 2500]));
  });

  it("routes real and paper fields with their own units", () => {
    expect(value(runCalculator("scale-convert", { length: "8.5" }, "metric"), "Drawing length")).toBe(85);
    expect(value(runCalculator("scale-convert", { length: "10", lengthUnit: "ft", scale: "50" }, "metric"), "Drawing length")).toBeCloseTo(60.96);
    expect(value(runCalculator("scale-convert", { direction: "drawing-to-real", length: "2" }, "imperial"), "Real length")).toBe(5080);
    expect(runCalculator("scale-convert", { length: "0x10" }, "metric").ok).toBe(false);
    expect(runCalculator("scale-convert", { length: "1", lengthUnit: "constructor" }, "metric").ok).toBe(false);
    expect(runCalculator("shape-area", { shape: "constructor" }, "metric").ok).toBe(false);
  });

  it("validates rows and converts dimensions without converting counts", () => {
    const input = { length: "5", width: "4", height: "3", openings: "100, 200, 2", openingsUnit: "cm" };
    expect(value(runCalculator("room-area", input, "metric"), "Openings deducted")).toBeCloseTo(4);
    expect(runCalculator("room-area", { ...input, openings: "100, 200, 2, 9" }, "metric").ok).toBe(false);
  });

  it("preserves a small polygon area at large map coordinates and allows zero remaining carpet", () => {
    const offset = 999999990;
    const result = polygonArea([[offset, offset], [offset + 2, offset], [offset + 2, offset + 1], [offset, offset + 1]]);
    expect(result.area).toBe(2);
    expect(result.centroid).toEqual([offset + 1, offset + 0.5]);
    expect(value(carpetArea({ internal: 10, exclusions: 10 }), "Carpet area")).toBe(0);
    expect(carpetArea({ internal: 10, exclusions: 10.1 }).ok).toBe(false);
  });
});

describe("circulation", () => {
  const stair = { rise: 3010, desiredRiser: 175, tread: 265.5, width: 1000, landingLength: 1050, landingWidth: 1100 };
  it.each([["straight", 1], ["dog-legged", 2], ["l-shaped", 2], ["u-shaped", 3]])("counts risers and treads for %s", (layout, flights) => {
    const result = staircase({ ...stair, layout });
    expect(value(result, "Number of risers")).toBe(17);
    expect(value(result, "Adjusted riser height")).toBeCloseTo(3010 / 17);
    expect(value(result, "Number of treads")).toBe(17 - flights);
    expect(value(result, "Unfolded run including landings")).toBe((17 - flights) * 265.5 + (flights - 1) * 1050);
    expect(valid(result).diagram).toContain("Unfolded staircase section");
  });

  it("rejects a turning stair without a landing and implausibly large riser counts", () => {
    expect(staircase({ ...stair, layout: "dog-legged", landingWidth: undefined }).ok).toBe(false);
    expect(staircase({ ...stair, layout: "straight", rise: 1e9 }).ok).toBe(false);
  });

  it("finds ramp run in both gradient formats and calculates the slope length", () => {
    const base = { rise: 0.75, available: 8, width: 1.5 };
    const result = ramp({ ...base, gradientMode: "ratio", gradient: 12 });
    expect(value(result, "Horizontal run")).toBeCloseTo(9);
    expect(value(result, "Sloping length")).toBeCloseTo(Math.sqrt(81.5625));
    expect(value(result, "Horizontal length shortfall")).toBeCloseTo(1);
    expect(value(ramp({ ...base, gradientMode: "percent", gradient: 100 / 12 }), "Horizontal run")).toBeCloseTo(9);
    expect(value(ramp({ ...base, rise: 0, gradientMode: "ratio", gradient: 12 }), "Gradient percentage")).toBe(0);
    expect(ramp({ ...base, gradientMode: "percent", gradient: 0 }).ok).toBe(false);
  });
});

describe("site planning", () => {
  it("compares the supplied limits and prevents double allocation", () => {
    const input = { site: 800, footprint: 200, floors: 500, landscape: 150, other: 100, maxFar: 0.5, minLandscape: 20 };
    const result = siteCoverage(input);
    expect(value(result, "FAR / FSI")).toBeCloseTo(0.625);
    expect(value(result, "Ground coverage")).toBe(25);
    expect(value(result, "Open space percentage")).toBe(75);
    expect(value(result, "Site area utilisation")).toBe(56.25);
    expect(valid(result).warnings).toContain("FAR / FSI exceeds your maximum.");
    expect(valid(result).warnings).toContain("Landscape area is below your minimum.");
    expect(siteCoverage({ ...input, landscape: 600 }).ok).toBe(false);
  });

  it("estimates parking, programme distribution and planning occupancy", () => {
    expect(value(parking({ spaces: 5, length: 5, width: 2.5, circulation: 40, available: 150 }), "Estimated parking area")).toBeCloseTo(87.5);
    expect(value(occupancy({ mode: "occupancy", area: 17, perPerson: 3, people: 10 }), "Estimated whole-person capacity")).toBe(5);
    const result = runCalculator("occupancy", { mode: "programme", rows: "Studio, 2, 40\nStore, 1, 20" }, "metric");
    expect(value(result, "Studio share")).toBe(80);
    expect(value(result, "Total area required")).toBe(100);
  });
});

describe("sheets and print", () => {
  it("matches the ISO sheet series and handles a fitting scale on landscape A3", () => {
    expect(Object.values(ISO_SHEETS)).toEqual([[841, 1189], [594, 841], [420, 594], [297, 420], [210, 297], [148, 210]]);
    const input = { sheet: "A3", orientation: "landscape", top: 10, right: 10, bottom: 10, left: 10, drawingWidth: 20000, drawingHeight: 10000 };
    const result = sheetSize(input);
    expect(value(result, "Printable size")).toBe("400 × 277 mm");
    expect(value(result, "Largest common scale that fits")).toBe("1:50");
    expect(value(result, "Plotted drawing size")).toBe("400 × 200 mm");
    expect(sheetSize({ ...input, left: 500 }).ok).toBe(false);
  });

  it("uses 25.4 mm per inch and preserves proportions for uniform resizing", () => {
    expect(value(printResolution({ mode: "pixels", width: 25.4, height: 12.7, dpi: 300 }), "Image width")).toBe(300);
    expect(value(printResolution({ mode: "pixels", width: 25.41, height: 12.7, dpi: 300 }), "Image width")).toBe(301);
    expect(value(printResolution({ mode: "resize", width: 100, height: 50, targetWidth: 85, targetHeight: 40 }), "Uniform fit resize")).toBe(80);
  });
});

describe("materials", () => {
  it("estimates masonry including waste and rejects impossible sizing", () => {
    const input = { kind: "brick", area: 8, length: 0.19, height: 0.09, depth: 0.1, joint: 0.01, layers: 1, waste: 10 };
    const result = masonry(input);
    expect(value(result, "Whole units to order")).toBe(440);
    expect(value(result, "Wet mortar")).toBeCloseTo(0.116);
    expect(masonry({ ...input, length: 0 }).ok).toBe(false);
  });

  it("estimates finish quantities for tile, flooring, plaster and paint", () => {
    const pieces = { area: 10, length: 0.5, width: 0.5, pack: 6, waste: 5 };
    expect(value(finishes({ mode: "tiles", ...pieces }), "Whole packs")).toBe(7);
    expect(value(finishes({ mode: "flooring", ...pieces }), "Pieces to order")).toBe(42);
    expect(value(finishes({ mode: "plaster", area: 10, thickness: 0.0125, waste: 0 }), "Wet plaster volume")).toBe(0.125);
    expect(value(finishes({ mode: "paint", area: 40, coats: 2, coverage: 8, container: 3, waste: 10 }), "Whole containers")).toBe(4);
  });

  it("splits dry concrete volume by mix parts and rounds up cement bags", () => {
    const input = { volume: 1, waste: 10, dryFactor: 1.5, cement: 1, sand: 2, aggregate: 3, density: 1440, bag: 50 };
    const result = concreteMix(input);
    expect(value(result, "Cement mass")).toBeCloseTo(396);
    expect(value(result, "Whole cement bags")).toBe(8);
    expect(value(result, "Sand volume")).toBeCloseTo(0.55);
    expect(value(concreteMix({ ...input, volume: 0 }), "Whole cement bags")).toBe(0);
  });
});
