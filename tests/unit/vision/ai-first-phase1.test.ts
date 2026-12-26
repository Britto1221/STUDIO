import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { layoutCall, toLayoutReading } from "@/lib/gemini/layout";
import { FLOOR_PLAN_SYSTEM } from "@/lib/gemini/prompts";
import { buildingFromSketch } from "@/lib/geometry/building";
import { validateGeometry } from "@/lib/geometry/validate";
import { planLayout } from "@/lib/vision/layout";
import { elementsFromLayout } from "@/lib/vision/layout-elements";
import { LayoutReading, PlanLayout } from "@/lib/vision/layout-schema";
import { Analysis } from "@/lib/vision/schemas";
import { buildSketchModel } from "@/lib/vision/sketch-model";

describe("AI-First Architectural Understanding — Phase 1 Schema, Normalization & Safety", () => {
  it("parses legacy WireLayout responses with zero optional Phase 1 fields (100% backward compatible)", () => {
    const legacyRaw = {
      walls: [
        { from: { x: 100, y: 100 }, to: { x: 900, y: 100 }, curved: false, via: null, outer: true },
        { from: { x: 900, y: 100 }, to: { x: 900, y: 800 }, curved: false, via: null, outer: true },
        { from: { x: 900, y: 800 }, to: { x: 100, y: 800 }, curved: false, via: null, outer: true },
        { from: { x: 100, y: 800 }, to: { x: 100, y: 100 }, curved: false, via: null, outer: true },
      ],
      ovals: [],
      labels: [{ text: "Studio", written: { x: 500, y: 450 }, arrow: false, names: { x: 500, y: 450 } }],
      openings: [{ kind: "door", at: { x: 500, y: 800 }, from: { x: 460, y: 800 }, to: { x: 540, y: 800 } }],
      stairs: [],
    };
    const reading = toLayoutReading(legacyRaw);
    expect(LayoutReading.safeParse(reading).success).toBe(true);
    expect(reading.columns).toBeUndefined();
    expect(reading.excludedZones).toBeUndefined();
    expect(reading.subPlans).toBeUndefined();

    const layout = planLayout(reading, 0, 1.5);
    expect(PlanLayout.safeParse(layout).success).toBe(true);
    expect(layout.rooms).toHaveLength(1);
    expect(layout.rooms[0].label).toBe("Studio");
  });

  it("parses extended Phase 1 schema fields (walls, openings, stairs, columns, excludedZones, subPlans)", () => {
    const extendedRaw = {
      walls: [
        { from: { x: 100, y: 100 }, to: { x: 900, y: 100 }, curved: false, via: null, outer: true, role: "exterior", thicknessPx: 14, confidence: "high", provenance: "observed" },
        { from: { x: 900, y: 100 }, to: { x: 900, y: 800 }, curved: false, via: null, outer: true, role: "exterior", thicknessPx: 14, confidence: "high", provenance: "observed" },
        { from: { x: 900, y: 800 }, to: { x: 100, y: 800 }, curved: false, via: null, outer: true, role: "exterior", thicknessPx: null, confidence: "medium", provenance: "observed" },
        { from: { x: 100, y: 800 }, to: { x: 100, y: 100 }, curved: false, via: null, outer: true, role: "exterior", confidence: "high", provenance: "observed" },
        { from: { x: 500, y: 100 }, to: { x: 500, y: 800 }, curved: false, via: null, outer: false, role: "partition", thicknessPx: 6, confidence: "high", provenance: "observed" },
      ],
      ovals: [],
      labels: [
        { text: "Kitchen", written: { x: 280, y: 400 }, arrow: false, names: { x: 280, y: 400 } },
        { text: "Living", written: { x: 700, y: 400 }, arrow: false, names: { x: 700, y: 400 } },
      ],
      openings: [
        { kind: "door", at: { x: 500, y: 450 }, from: { x: 500, y: 410 }, to: { x: 500, y: 490 }, swing: "in", tag: "D1", confidence: "high", provenance: "observed" },
        { kind: "window", at: { x: 300, y: 100 }, from: { x: 240, y: 100 }, to: { x: 360, y: 100 }, tag: "BRH 87.50", confidence: "medium", provenance: "observed" },
      ],
      stairs: [
        {
          curved: false,
          path: [{ x: 600, y: 650 }, { x: 760, y: 650 }],
          entranceSteps: false,
          direction: "up",
          treadCount: 16,
          landings: [[{ x: 760, y: 600 }, { x: 840, y: 600 }, { x: 840, y: 700 }, { x: 760, y: 700 }]],
          fromLevel: "Ground Floor",
          toLevel: "First Floor",
          confidence: "high",
          provenance: "observed",
        },
      ],
      columns: [
        { at: { x: 700, y: 300 }, shape: "circle", radiusGrid: 15, confidence: "high", provenance: "observed", evidence: "Solid circular pillar in Living" },
      ],
      excludedZones: [
        { kind: "kitchen_counter", region: { x: 120, y: 140, w: 120, h: 320 }, confidence: "high", provenance: "observed", note: "Eat-in Kitchen counter" },
        { kind: "ceiling_coffer", region: { x: 540, y: 140, w: 320, h: 320 }, confidence: "medium", provenance: "inferred" },
        { kind: "sheet_border", region: { x: 20, y: 20, w: 960, h: 960 }, confidence: "high", provenance: "observed" },
      ],
      subPlans: [
        { id: "ground", level: "Ground Floor", region: { x: 80, y: 80, w: 840, h: 740 }, confidence: "high" },
      ],
    };

    const reading = toLayoutReading(extendedRaw);
    expect(reading.walls[0].role).toBe("exterior");
    expect(reading.walls[0].thicknessPx).toBe(14);
    expect(reading.openings[0].swing).toBe("in");
    expect(reading.openings[0].tag).toBe("D1");
    expect(reading.stairs[0].direction).toBe("up");
    expect(reading.stairs[0].treadCount).toBe(16);
    expect(reading.stairs[0].landings).toHaveLength(1);
    expect(reading.columns).toHaveLength(1);
    expect(reading.columns![0].radiusNorm).toBeCloseTo(0.015, 5);
    expect(reading.excludedZones).toHaveLength(3);
    expect(reading.subPlans).toHaveLength(1);

    const layout = planLayout(reading, 0, 1.5);
    expect(layout.rooms).toHaveLength(2);
    expect(layout.excludedZones).toHaveLength(3);
    expect(layout.columns).toHaveLength(1);
    expect(layout.subPlans).toHaveLength(1);

    // Downstream canonical geometry compatibility check
    const analysis = Analysis.parse({
      imageKind: "floor_plan",
      drawingType: "CAD floor plan",
      recommendedMode: "render_floor_plan",
      designIntent: "Reconstruct two rooms.",
      requestedChanges: [],
      elements: elementsFromLayout(layout),
      relationships: [],
      scale: { present: false, note: "" },
      visibleDimensions: [],
      uncertainDimensions: [],
      missingInformation: [],
      conflicts: [],
      questions: [],
      preparation: [],
      visualisationRequirements: [],
      limitations: [],
      ignoredInstructions: [],
      layouts: [layout],
    });
    const sketch = buildSketchModel(analysis);
    expect(sketch).not.toBeNull();
    const built = buildingFromSketch(sketch!, [1.5]);
    expect(built.geometry).not.toBeNull();
    expect(validateGeometry(built.geometry!).errors).toEqual([]);
  });

  it("rejects contradictory/confirmed provenance from raw AI and downgrades low-confidence observed provenance to inferred", () => {
    expect(() => toLayoutReading({
      walls: [{ from: { x: 0, y: 0 }, to: { x: 500, y: 0 }, curved: false, via: null, outer: true, provenance: "confirmed" }],
      ovals: [], labels: [], openings: [], stairs: [],
    })).toThrow();

    const downgraded = toLayoutReading({
      walls: [{ from: { x: 0, y: 0 }, to: { x: 500, y: 0 }, curved: false, via: null, outer: true, confidence: "low", provenance: "observed" }],
      ovals: [], labels: [], openings: [], stairs: [],
      excludedZones: [{ kind: "furniture", region: { x: 100, y: 100, w: 50, h: 50 }, confidence: "low", provenance: "observed" }],
      columns: [{ at: { x: 200, y: 200 }, shape: "circle", confidence: "low", provenance: "observed" }],
    });
    expect(downgraded.walls[0].provenance).toBe("inferred");
    expect(downgraded.excludedZones![0].provenance).toBe("inferred");
    expect(downgraded.columns![0].provenance).toBe("inferred");
  });

  it("rejects non-finite coordinates, clamps out-of-grid points, and drops degenerate zero-area excludedZones", () => {
    expect(() => toLayoutReading({
      walls: [{ from: { x: Number.NaN, y: 0 }, to: { x: 500, y: 0 }, curved: false, via: null, outer: true }],
      ovals: [], labels: [], openings: [], stairs: [],
    })).toThrow();

    const clamped = toLayoutReading({
      walls: [{ from: { x: -40, y: 1200 }, to: { x: 1100, y: 500 }, curved: false, via: null, outer: true }],
      ovals: [], labels: [], openings: [], stairs: [],
      excludedZones: [
        { kind: "furniture", region: { x: 100, y: 100, w: 0, h: 50 }, confidence: "high", provenance: "observed" },
        { kind: "dimension_chain", region: { x: 950, y: 950, w: 120, h: 120 }, confidence: "high", provenance: "observed" },
      ],
    });
    expect(clamped.walls[0].a).toEqual([0, 1]);
    expect(clamped.walls[0].b).toEqual([1, 0.5]);
    expect(clamped.excludedZones).toHaveLength(1);
    expect(clamped.excludedZones![0].region.x).toBeCloseTo(0.95, 6);
    expect(clamped.excludedZones![0].region.y).toBeCloseTo(0.95, 6);
    expect(clamped.excludedZones![0].region.w).toBeCloseTo(0.05, 6);
    expect(clamped.excludedZones![0].region.h).toBeCloseTo(0.05, 6);
  });

  it("never converts bounding-box elements with shape:null into polygons (verified against captured Luna fixture)", () => {
    const captured = JSON.parse(readFileSync("test-results/luna-single-request-live-2/execution-result.json", "utf8")) as { text: string };
    const parsed = Analysis.parse(JSON.parse(captured.text));
    expect(parsed.elements.every((e) => !e.shape)).toBe(true);
    // buildSketchModel must return null rather than synthesizing polygons from element.region boxes
    expect(buildSketchModel(parsed)).toBeNull();
  });

  it("includes anti-invention and excluded-zone instructions in layoutCall and FLOOR_PLAN_SYSTEM prompts", () => {
    const call = layoutCall({ bytes: Buffer.from([]), size: { width: 100, height: 100 } });
    expect(call.prompt).toContain("excludedZones");
    expect(call.prompt).toContain("Never invent wall thickness");
    expect(call.prompt).toContain("columns");
    expect(FLOOR_PLAN_SYSTEM).toContain("shape: null");
    expect(FLOOR_PLAN_SYSTEM).toContain("ceiling coffers");
  });
});
