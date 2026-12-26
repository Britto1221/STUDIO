import { describe, expect, it } from "vitest";
import { CALCULATORS } from "@/features/calculators/registry";
import { FORMS, runCalculator } from "@/features/calculators/forms";

describe("Phase 2F — Measure Functional & Mathematical Accuracy (All 21 Calculators)", () => {
  it("registers all 21 calculators and executes cleanly without throwing", () => {
    expect(CALCULATORS).toHaveLength(21);
    for (const calc of CALCULATORS) {
      expect(FORMS[calc.slug]).toBeDefined();
      const outcome = runCalculator(calc.slug, {}, "metric");
      expect(typeof outcome.ok).toBe("boolean");
      if (!outcome.ok) {
        expect(Array.isArray(outcome.errors)).toBe(true);
      }
    }
  });

  it("rejects non-numeric and negative/zero invalid inputs cleanly", () => {
    const badScale = runCalculator("scale-convert", { length: "abc", scale: "100" }, "metric");
    expect(badScale.ok).toBe(false);

    const zeroScale = runCalculator("scale-convert", { length: "10", scale: "0" }, "metric");
    expect(zeroScale.ok).toBe(false);

    const negRoom = runCalculator("room-area", { length: "-5", width: "4", height: "3" }, "metric");
    expect(negRoom.ok).toBe(false);

    const unknown = runCalculator("nonexistent-calculator", {}, "metric");
    expect(unknown.ok).toBe(false);
  });

  it("verifies independent formulas across Scale, Units, Area, Circulation, Site, Sheets & Materials", () => {
    // 1. Scale convert: 10 m at 1:100 -> 100 mm
    const sc = runCalculator(
      "scale-convert",
      { direction: "real-to-drawing", length: "10", scale: "100" },
      "metric",
    );
    expect(sc.ok).toBe(true);
    if (sc.ok) {
      expect(JSON.stringify(sc.result)).toContain("100");
    }

    // 2. Length unit conversion: 2 m -> 2000 mm
    const len = runCalculator("length", { value: "2", from: "m" }, "metric");
    expect(len.ok).toBe(true);
    if (len.ok) {
      expect(JSON.stringify(len.result)).toContain("2,000");
    }

    // 3. Shape area: rectangle 6 x 4 = 24 m2
    const area = runCalculator("shape-area", { shape: "rectangle", length: "6", width: "4" }, "metric");
    expect(area.ok).toBe(true);
    if (area.ok) {
      expect(JSON.stringify(area.result)).toContain("24");
    }

    // 4. Site coverage / FAR: 1000 m2 plot, 400 m2 footprint, 1200 m2 total floor -> 40% coverage, FAR 1.2
    const site = runCalculator(
      "site-coverage",
      { site: "1000", footprint: "400", floors: "1200" },
      "metric",
    );
    expect(site.ok).toBe(true);
    if (site.ok) {
      const joined = JSON.stringify(site.result);
      expect(joined).toContain("40");
      expect(joined).toContain("1.2");
    }

    // 5. Staircase: 3000 mm height, 150 mm target riser -> 20 risers
    const stair = runCalculator(
      "staircase",
      { layout: "straight", rise: "3000", desiredRiser: "150", tread: "280", width: "1200" },
      "metric",
    );
    expect(stair.ok).toBe(true);
    if (stair.ok) {
      expect(JSON.stringify(stair.result)).toContain("20");
    }

    // 6. Imperial length conversion: 1 ft -> 12 in
    const imp = runCalculator("length", { value: "1", from: "ft" }, "imperial");
    expect(imp.ok).toBe(true);
    if (imp.ok) {
      expect(JSON.stringify(imp.result)).toContain("12");
    }
  });
});
