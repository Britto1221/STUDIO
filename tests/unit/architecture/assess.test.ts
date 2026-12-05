import { describe, expect, it } from "vitest";
import { assessDesign } from "@/lib/architecture/assess";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { compileConstruction } from "@/lib/vision/construction";
import { completionBenchmarks } from "../../fixtures/architecture/completion";

const plan = (overrides: Record<string, unknown> = {}) => ConstructionPlan.parse({
  title: "Assess", references: [{ source: 0, role: "geometry", side: "front", note: "Front elevation" }],
  levels: [{ name: "Ground", height: 4, slabThickness: 0.3, perimeter: [
    { at: [-10, -6], thickness: 0.4, openings: [0, 1, 2, 3, 4].map((i) => ({ kind: "window", offset: 1.25 + i * 4, width: 1.5, height: 2, sill: 1, visibleIn: [0] })) },
    { at: [10, -6], thickness: 0.4 }, { at: [10, 6], thickness: 0.4 }, { at: [-10, 6], thickness: 0.4 },
  ] }],
  roof: { kind: "flat", pitchDeg: 0 }, materials: { floor: "#cccccc", walls: "#eeeeee", ceiling: "#ffffff", roof: "#888888" },
  design: { intent: "Test", confirmed: [], missing: [], styles: ["gothic"], principles: [], roofStrategy: "Flat", materialStrategy: "Stone",
    sides: { left: "plain", right: "continue", rear: "continue" } },
  assumptions: [], ...overrides,
});
const model = (overrides: Record<string, unknown> = {}) => {
  const result = compileConstruction(plan(overrides), 1);
  if (!result.geometry) throw new Error(result.issues.join("; "));
  return result.geometry;
};

describe("design checks", () => {
  it("flags portal piers hiding windows and keeps the corrected benchmark openings clear", () => {
    const fixture = completionBenchmarks.find(({ id }) => id === "I-mughal-front")!;
    const corrected = compileConstruction(fixture.plan, fixture.sources).geometry!;
    const regress = structuredClone(corrected);
    for (const form of regress.forms ?? []) {
      if (form.kind === "component" && form.component.type === "gateway" && form.label.startsWith("Portal")) {
        form.component.width = 12;
      }
    }
    const occluded = (value: typeof corrected) => assessDesign(value).findings.filter(({ kind }) => kind === "occluded-opening");
    expect(occluded(regress).some(({ elementIds }) => elementIds.includes("level-1-wall-1-opening-2"))).toBe(true);
    expect(occluded(corrected).filter(({ elementIds }) => elementIds.includes("level-1-wall-1"))).toEqual([]);
    expect(corrected.openings).toEqual(regress.openings);
  });

  it("finds a blank side behind a front with a rhythm, and not a developed or deliberately plain one", () => {
    expect(assessDesign(model()).findings.filter(({ kind }) => kind === "blank-side")).toEqual([]);
    const { findings } = assessDesign(model({ design: undefined }));
    const blank = findings.filter(({ kind }) => kind === "blank-side");
    expect(blank.map(({ message }) => message)).toEqual(["left", "right", "rear"].map((side) => expect.stringMatching(new RegExp(`^The ${side} side of Ground has no openings while its front has 5`))));
    expect(blank[0].elementIds).toEqual(["level-1-wall-4"]);
  });

  it("finds a component that floats above every support, and accepts one seated on another", () => {
    const { findings } = assessDesign(model({ components: [
      { type: "drum", label: "Drum", at: [0, 0], radius: 3, height: 2, sides: 12, count: 0 },
      { type: "dome", label: "Dome", on: "Drum", at: [0, 0], radius: 3, rise: 3, shape: "hemispherical" },
      { type: "spire", label: "Loose finial", at: [6, 0], offset: 7, radius: 0.3, height: 2, shape: "finial" },
    ] }));
    expect(findings.filter(({ kind }) => kind === "floating").map(({ message }) => message)).toEqual(["Loose finial starts 2.00 m above the nearest support. Seat it on the element below it."]);
  });

  it("notes elements foreign to the chosen design language, without refusing them", () => {
    const { findings } = assessDesign(model({ components: [{ type: "dome", label: "Crossing dome", at: [0, 0], radius: 4, rise: 6, shape: "onion" }] }));
    expect(findings.find(({ kind }) => kind === "foreign")).toMatchObject({ level: "note", elementIds: ["component-1"],
      message: expect.stringMatching(/Crossing dome is an onion dome, which is foreign to Gothic/) });
  });

  it("notes a missing roof and an odd window, and counts what is drawn against what is proposed", () => {
    const p = plan({ roof: { kind: "none", pitchDeg: 0 } });
    p.levels[0].perimeter[0].openings![4] = { kind: "window", offset: 17.25, width: 1.5, height: 0.5, sill: 2.5, visibleIn: [0] };
    const geometry = compileConstruction(p, 1).geometry!;
    const { findings, provenance } = assessDesign(geometry);
    expect(findings.map(({ kind }) => kind)).toEqual(expect.arrayContaining(["roof", "proportion"]));
    expect(provenance.drawn).toBe(5);
    expect(provenance.proposed).toBeGreaterThan(0);
  });
});
