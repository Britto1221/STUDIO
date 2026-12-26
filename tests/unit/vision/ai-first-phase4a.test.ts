import sharp from "sharp";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { layoutCall, toLayoutReading } from "@/lib/gemini/layout";
import { FLOOR_PLAN_SYSTEM } from "@/lib/gemini/prompts";
import { withRecognition } from "@/lib/gemini/vision";
import { LayoutSubPlan } from "@/lib/vision/layout-schema";
import { Analysis } from "@/lib/vision/schemas";

let pngBase64 = "";

beforeAll(async () => {
  const buf = await sharp({
    create: { width: 100, height: 100, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } },
  }).png().toBuffer();
  pngBase64 = buf.toString("base64");
});

function makeBaseAnalysis(): Analysis {
  return Analysis.parse({
    imageKind: "floor_plan",
    drawingType: "Architectural sheet",
    recommendedMode: "render_floor_plan",
    designIntent: "Interpret architectural sheet.",
    requestedChanges: [],
    elements: [],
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
  });
}

const SINGLE_PLAN_WALLS = [
  { from: { x: 100, y: 100 }, to: { x: 900, y: 100 }, curved: false, via: null, outer: true, confidence: "high", provenance: "observed" },
  { from: { x: 900, y: 100 }, to: { x: 900, y: 900 }, curved: false, via: null, outer: true, confidence: "high", provenance: "observed" },
  { from: { x: 900, y: 900 }, to: { x: 100, y: 900 }, curved: false, via: null, outer: true, confidence: "high", provenance: "observed" },
  { from: { x: 100, y: 900 }, to: { x: 100, y: 100 }, curved: false, via: null, outer: true, confidence: "high", provenance: "observed" },
];

describe("AI-First Phase 4A — Sheet-Level Multi-Plan Recognition", () => {
  it("validates extended LayoutSubPlan kinds, backward compatibility, degenerate regions, floorRanks, and duplicate IDs", () => {
    // Backward-compatible Phase 1 subPlan
    expect(LayoutSubPlan.safeParse({
      id: "ground",
      level: "Ground Floor",
      region: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
    }).success).toBe(true);

    // Degenerate zero-width region rejected directly
    expect(LayoutSubPlan.safeParse({
      id: "bad",
      level: "Ground",
      region: { x: 0.1, y: 0.1, w: 0, h: 0.8 },
    }).success).toBe(false);

    // Non-integer / invalid floorRank rejected
    expect(() => toLayoutReading({
      walls: [], ovals: [], labels: [], openings: [], stairs: [],
      subPlans: [{ id: "g", level: "Ground", floorRank: 1.5, region: { x: 100, y: 100, w: 300, h: 300 } }],
    })).toThrow();

    // Contradictory "confirmed" provenance rejected on raw AI
    expect(() => toLayoutReading({
      walls: [], ovals: [], labels: [], openings: [], stairs: [],
      subPlans: [{ id: "g", level: "Ground", region: { x: 100, y: 100, w: 300, h: 300 }, provenance: "confirmed" }],
    })).toThrow();

    // Multi-kind sheet with missing label, duplicate id, degenerate box, and low-conf observed downgrade
    const reading = toLayoutReading({
      walls: [], ovals: [], labels: [], openings: [], stairs: [],
      subPlans: [
        { id: "plan-1", drawingKind: "floor_plan", level: "First Floor", floorRank: 1, buildingId: "main", region: { x: 370, y: 360, w: 580, h: 520 }, confidence: "high", provenance: "observed" },
        { id: "plan-1", drawingKind: "floor_plan", level: "Second Floor", floorRank: 2, buildingId: "main", region: { x: 110, y: 50, w: 580, h: 490 }, confidence: "high", provenance: "observed" },
        { id: "sched-1", drawingKind: "schedule", level: "", floorRank: null, region: { x: 750, y: 50, w: 150, h: 180 }, confidence: "high", provenance: "observed" },
        { id: "elev-1", drawingKind: "elevation", level: "", region: { x: 50, y: 600, w: 200, h: 150 }, confidence: "low", provenance: "observed" },
        { id: "degen", drawingKind: "detail", level: "", region: { x: 10, y: 10, w: 0, h: 100 } },
      ],
    });

    expect(reading.subPlans).toHaveLength(4); // degenerate dropped
    expect(reading.subPlans![1].id).toBe("plan-1-2");
    expect(reading.subPlans![1].missingInformation?.[0]).toContain("disambiguated");
    expect(reading.subPlans![2].drawingKind).toBe("schedule");
    expect(reading.subPlans![3].drawingKind).toBe("elevation");
    expect(reading.subPlans![3].provenance).toBe("inferred"); // downgraded from low+observed
  });

  it("preserves single-plan Phase 3 pixel-snap behavior when 1 floor_plan + non-plan schedule are detected", async () => {
    const layoutMock = vi.fn().mockResolvedValueOnce({
      walls: SINGLE_PLAN_WALLS,
      ovals: [],
      labels: [{ text: "Studio", written: { x: 500, y: 500 }, arrow: false, names: { x: 500, y: 500 } }],
      openings: [],
      stairs: [],
      subPlans: [
        { id: "main-plan", drawingKind: "floor_plan", level: "Ground Floor", floorRank: 0, region: { x: 80, y: 80, w: 840, h: 840 }, confidence: "high", provenance: "observed" },
        { id: "door-sched", drawingKind: "schedule", level: "", region: { x: 850, y: 50, w: 120, h: 120 }, confidence: "high", provenance: "observed" },
      ],
    });
    const res = await withRecognition(
      makeBaseAnalysis(),
      [{ mime: "image/png", data: pngBase64 }],
      { layout: layoutMock, pass: vi.fn() },
      {
        duplicates: [],
        supportingEvidence: [{ id: "cv-top", from: [0.1, 0.105], to: [0.9, 0.105], confidence: "high", thicknessPx: 8 }],
      },
    );

    expect(layoutMock).toHaveBeenCalledTimes(1);
    expect(res.limitations.some((l) => l.includes("pixel-aligned 1 walls"))).toBe(true);
    expect(res.layouts![0].subPlans).toHaveLength(2);
  });

  it("detects multi-plan sheets (overlapping 1F+2F or multiple buildings), skips Phase 3 full-sheet snap, and caps review at 1", async () => {
    const multiPlanOpenEnd = {
      walls: [
        ...SINGLE_PLAN_WALLS,
        { from: { x: 500, y: 100 }, to: { x: 500, y: 500 }, curved: false, via: null, outer: false }, // open_end triggers review
      ],
      ovals: [],
      labels: [{ text: "Living", written: { x: 500, y: 500 }, arrow: false, names: { x: 500, y: 500 } }],
      openings: [],
      stairs: [],
      subPlans: [
        { id: "1f", drawingKind: "floor_plan", level: "First Floor", floorRank: 1, buildingId: "main", region: { x: 370, y: 360, w: 580, h: 520 }, confidence: "high", provenance: "observed" },
        { id: "2f", drawingKind: "floor_plan", level: "Second Floor", floorRank: 2, buildingId: "main", region: { x: 110, y: 50, w: 580, h: 490 }, confidence: "high", provenance: "observed" },
        { id: "door-sched", drawingKind: "schedule", level: "", region: { x: 750, y: 50, w: 150, h: 180 }, confidence: "high", provenance: "observed" },
      ],
    };
    const reviewFix = {
      missingWalls: [{ from: { x: 500, y: 500 }, to: { x: 500, y: 900 }, curved: false, via: null }],
      missingOvals: [],
      extraWalls: [],
    };
    const layoutMock = vi.fn().mockResolvedValueOnce(multiPlanOpenEnd).mockResolvedValueOnce(reviewFix);
    const res = await withRecognition(
      makeBaseAnalysis(),
      [{ mime: "image/png", data: pngBase64 }],
      { layout: layoutMock, pass: vi.fn() },
      {
        duplicates: [],
        supportingEvidence: [{ id: "cv-top", from: [0.1, 0.105], to: [0.9, 0.105], confidence: "high" }],
      },
    );

    // Strictly 1 review call even with 3 subPlans; Phase 3 full-sheet snap is NOT applied
    expect(layoutMock).toHaveBeenCalledTimes(2);
    expect(res.limitations.some((l) => l.includes("Multi-plan sheet detected (2 floor plans: First Floor, Second Floor)"))).toBe(true);
    expect(res.limitations.some((l) => l.includes("pixel-aligned"))).toBe(false);
    expect(res.layouts![0].subPlans).toHaveLength(3);
  });

  it("handles non-floor-plan-only sheets (elevation/schedule) and malformed failures safely", async () => {
    const elevOnly = {
      walls: [],
      ovals: [],
      labels: [],
      openings: [],
      stairs: [],
      subPlans: [
        { id: "elev-front", drawingKind: "elevation", level: "", region: { x: 50, y: 100, w: 800, h: 400 }, confidence: "high", provenance: "observed" },
        { id: "sched", drawingKind: "schedule", level: "", region: { x: 50, y: 550, w: 400, h: 300 }, confidence: "high", provenance: "observed" },
      ],
    };
    const layoutMock = vi.fn().mockResolvedValueOnce(elevOnly).mockResolvedValueOnce({ missingWalls: [], missingOvals: [], extraWalls: [] });
    const passMock = vi.fn().mockRejectedValue(new Error("skip"));
    const res = await withRecognition(
      makeBaseAnalysis(),
      [{ mime: "image/png", data: pngBase64 }],
      { layout: layoutMock, pass: passMock },
      { duplicates: [] },
    );
    expect(res.layouts).toBeUndefined();
    expect(res.limitations.some((l) => l.includes("No floor_plan regions detected on sheet (found: elevation, schedule)"))).toBe(true);

    // Malformed / rejected model output falls back safely without crashing
    const failMock = vi.fn().mockRejectedValueOnce(new Error("malformed JSON"));
    const resFail = await withRecognition(
      makeBaseAnalysis(),
      [{ mime: "image/png", data: pngBase64 }],
      { layout: failMock, pass: passMock },
      { duplicates: [] },
    );
    expect(resFail.limitations.some((l) => l.includes("could not be read"))).toBe(true);
  });

  it("includes sheet-triage and anti-invention instructions in layoutCall and FLOOR_PLAN_SYSTEM prompts", () => {
    const call = layoutCall({ bytes: Buffer.from([]), size: { width: 100, height: 100 } });
    expect(call.prompt).toContain("subPlans");
    expect(call.prompt).toContain("Never infer floor ordering from sheet position alone");
    expect(call.prompt).toContain("never classify schedules, elevations, sections");
    expect(FLOOR_PLAN_SYSTEM).toContain("On multi-drawing sheets");
  });
});
