import { describe, expect, it } from "vitest";
import {
  buildParametricSpecFromProject,
  inferProjectSpecification,
  parseUniversalBrief,
  type UniversalTypology,
} from "@/lib/universal-architecture";

const ALL_ELEVEN_TYPOLOGIES: Array<{ typology: UniversalTypology; brief: string; expectedFloors?: number }> = [
  { typology: "residence", brief: "2-storey contemporary concrete and timber residence on 12m × 18m plot with courtyard pool at daylight", expectedFloors: 2 },
  { typology: "office_tower", brief: "18-storey glass and steel office tower on 36m × 28m site", expectedFloors: 18 },
  { typology: "school", brief: "G+3 brick primary school campus with courtyard garden", expectedFloors: 4 },
  { typology: "hospital", brief: "5-storey concrete and glass hospital facility", expectedFloors: 5 },
  { typology: "mosque", brief: "Contemporary marble mosque with minarets and reflecting pool at dawn", expectedFloors: 1 },
  { typology: "museum", brief: "2-storey stone and glass contemporary museum with atrium", expectedFloors: 2 },
  { typology: "airport", brief: "2-storey steel and glass airport terminal on 84m × 38m plot", expectedFloors: 2 },
  { typology: "stadium", brief: "Open-air concrete and steel sports stadium for 40,000 spectators", expectedFloors: 3 },
  { typology: "hotel", brief: "7-storey stone and timber resort hotel with garden pool", expectedFloors: 7 },
  { typology: "industrial", brief: "Single-storey steel and concrete industrial warehouse", expectedFloors: 1 },
  { typology: "pavilion", brief: "Timber and glass architectural pavilion", expectedFloors: 1 },
];

const FIVE_BENCHMARKS = [
  "2-storey contemporary concrete and timber residence on 16m × 12m plot with courtyard pool",
  "G+2 brick and concrete primary school campus with 8 classrooms (1200 m²)",
  "Contemporary marble mosque with minarets and courtyard pool",
  "12-storey glass and steel commercial office tower (4800 m²)",
  "Open-air concrete and steel sports stadium (8000 m²)",
];

describe("Universal 3D Engine — 11-Typology Coverage & Benchmarks", () => {
  it.each(ALL_ELEVEN_TYPOLOGIES)(
    "parses $typology with positive bounded dimensions and explicit assumptions",
    ({ typology, brief, expectedFloors }) => {
      const parsed = parseUniversalBrief(brief);
      expect(parsed.typology).toBe(typology);
      if (expectedFloors !== undefined) {
        expect(parsed.floors).toBe(expectedFloors);
      }
      expect(parsed.widthM).toBeGreaterThanOrEqual(6);
      expect(parsed.widthM).toBeLessThanOrEqual(200);
      expect(parsed.depthM).toBeGreaterThanOrEqual(6);
      expect(parsed.depthM).toBeLessThanOrEqual(200);
      expect(parsed.floorHeightM).toBeGreaterThan(0);
      expect(parsed.primaryMaterial).toBeTruthy();
      expect(parsed.accentMaterial).toBeTruthy();
      expect(Array.isArray(parsed.assumptions)).toBe(true);
    },
  );

  it("produces valid bounded parametric AiArchitecturalSpec across the 5 benchmark briefs", () => {
    const metrics: Array<{
      brief: string;
      parseMs: number;
      specMs: number;
      floors: number;
      lengthM: number;
      widthM: number;
      totalHeightM: number;
      rooms: number;
    }> = [];

    for (const brief of FIVE_BENCHMARKS) {
      const t0 = performance.now();
      const parsed = parseUniversalBrief(brief);
      const t1 = performance.now();
      const projectSpec = inferProjectSpecification({ message: brief });
      const archSpec = buildParametricSpecFromProject(projectSpec);
      const t2 = performance.now();

      expect(parsed.typology).toBeTruthy();
      expect(archSpec.footprint.lengthM).toBeGreaterThan(0);
      expect(archSpec.footprint.widthM).toBeGreaterThan(0);
      expect(archSpec.footprint.totalHeightM).toBeGreaterThan(0);
      expect(archSpec.rooms.length).toBeGreaterThan(0);
      expect(archSpec.levels.length).toBe(archSpec.footprint.floors);

      metrics.push({
        brief: parsed.typology,
        parseMs: Math.round((t1 - t0) * 100) / 100,
        specMs: Math.round((t2 - t1) * 100) / 100,
        floors: archSpec.footprint.floors,
        lengthM: archSpec.footprint.lengthM,
        widthM: archSpec.footprint.widthM,
        totalHeightM: archSpec.footprint.totalHeightM,
        rooms: archSpec.rooms.length,
      });
    }

    expect(metrics).toHaveLength(5);
  });
});
