import { describe, expect, it } from "vitest";
import {
  AiArchitecturalDesignPlanSchema,
  compileAiPlanToBuildingV2,
  executeArchitectural3DTurn,
  validateBuildingV2,
} from "@/lib/universal-architecture";

describe("Architectural Design Intelligence V2 Contract", () => {
  it("validates site analysis, climate, circulation, critique, unverified code compliance, and distinct alternatives", () => {
    const parsed = AiArchitecturalDesignPlanSchema.parse({
      title: "Site-Responsive Courtyard House",
      arrangement: "courtyard",
      stairType: "dog_legged",
      rationale: "Places habitable rooms around a shaded central court for daylight and cross-ventilation.",
      assumptions: ["Prevailing wind direction assumed SW; confirm site survey."],
      rooms: [
        { name: "Living Room", roomType: "living", floor: 0, privacy: "public", daylightRequired: true, adjacentTo: ["Courtyard"] },
        { name: "Master Bedroom", roomType: "bedroom", floor: 1, privacy: "private", daylightRequired: true, adjacentTo: [] },
      ],
      siteAnalysis: {
        widthM: 12,
        depthM: 18,
        northDirectionDeg: 0,
        accessSide: "south",
        setbacksM: { front: 3, rear: 2, side: 1.5 },
        noiseSources: ["South street traffic"],
        assumptions: ["Topography assumed flat"],
      },
      climateStrategy: {
        solarOrientation: "Living faces north/courtyard; deep eaves on west",
        prevailingWind: "SW assumed",
        crossVentilationStrategy: "Courtyard stack effect",
        shadingStrategy: "Deep overhang and louvres",
        simulationPerformed: false,
      },
      circulationStrategy: {
        publicPath: "South entry -> foyer -> living",
        privatePath: "Stair -> upper corridor -> bedrooms",
        servicePath: "Side utility -> kitchen",
        accessiblePath: "Step-free ground floor route",
      },
      spatialCritique: {
        weaknesses: ["West bedroom glazing exposed to afternoon sun"],
        prioritizedImprovements: ["Add vertical timber fins on west facade"],
      },
      codeCompliance: [
        {
          jurisdiction: "Unspecified local municipality",
          codeSource: "Local Building Code (not verified)",
          requirement: "Minimum habitable room daylight area",
          status: "unverified",
        },
      ],
      alternatives: [
        {
          concept: "Central Courtyard",
          arrangement: "courtyard",
          zoningStrategy: "Public south, private north/upper",
          circulationStrategy: "Perimeter gallery around court",
          environmentalStrategy: "Self-shaded microclimate",
          advantages: ["High privacy", "Strong daylight"],
          disadvantages: ["Higher perimeter wall ratio"],
        },
        {
          concept: "Linear Spine",
          arrangement: "linear",
          zoningStrategy: "Stacked front-to-back zones",
          circulationStrategy: "Direct linear corridor",
          environmentalStrategy: "End-to-end breeze corridor",
          advantages: ["Compact footprint"],
          disadvantages: ["Deeper internal rooms"],
        },
      ],
    });

    expect(parsed.siteAnalysis?.accessSide).toBe("south");
    expect(parsed.climateStrategy?.simulationPerformed).toBe(false);
    expect(parsed.circulationStrategy?.publicPath).toContain("living");
    expect(parsed.spatialCritique?.weaknesses).toHaveLength(1);
    expect(parsed.codeCompliance?.[0].status).toBe("unverified");
    expect(parsed.alternatives?.[0].arrangement).not.toBe(parsed.alternatives?.[1].arrangement);
  });

  it("enforces site setbacks on compiled footprint, rooms, partitions, and multi-floor alignment", async () => {
    const turn = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey residence on a 16m x 20m site",
      conversationId: "00000000-0000-0000-0000-000000000601",
    });

    const plan = AiArchitecturalDesignPlanSchema.parse({
      title: "Setback-Constrained Residence",
      arrangement: "courtyard",
      stairType: "dog_legged",
      rationale: "Compact courtyard plan respecting front, rear, and side setbacks.",
      rooms: [
        { name: "Living Room", roomType: "living", floor: 0, privacy: "public", daylightRequired: true, adjacentTo: [] },
        { name: "Master Bedroom", roomType: "bedroom", floor: 1, privacy: "private", daylightRequired: true, adjacentTo: [] },
      ],
      siteAnalysis: {
        widthM: 12,
        depthM: 18,
        setbacksM: { front: 3, rear: 2, side: 1.5 },
      },
    });

    const v2 = compileAiPlanToBuildingV2(plan, turn.payload.archSpec);
    const maxW = 12 - 1.5 * 2; // 9m
    const maxD = 18 - 3 - 2; // 13m

    expect(v2.footprintWidthM).toBeLessThanOrEqual(maxW);
    expect(v2.footprintDepthM).toBeLessThanOrEqual(maxD);
    expect(v2.floors).toHaveLength(2);

    const validation = validateBuildingV2(v2);
    expect(validation.valid, validation.criticalErrors.join("; ")).toBe(true);
    expect(validation.disconnectedRooms).toEqual([]);

    for (const fl of v2.floors) {
      expect(fl.footprintWidthM).toBeLessThanOrEqual(maxW);
      expect(fl.footprintDepthM).toBeLessThanOrEqual(maxD);
      for (const rm of fl.rooms) {
        expect(rm.width).toBeGreaterThan(0);
        expect(rm.depth).toBeGreaterThan(0);
        expect(rm.areaSqM).toBeGreaterThan(0);
        expect(Math.abs(rm.x) + rm.width / 2).toBeLessThanOrEqual(maxW / 2 + 0.05);
        expect(Math.abs(rm.z) + rm.depth / 2).toBeLessThanOrEqual(maxD / 2 + 0.05);
      }
      for (const p of fl.partitions) {
        expect(Math.max(Math.abs(p.x1), Math.abs(p.x2))).toBeLessThanOrEqual(maxW / 2 + 0.05);
        expect(Math.max(Math.abs(p.z1), Math.abs(p.z2))).toBeLessThanOrEqual(maxD / 2 + 0.05);
      }
    }
  });
});
