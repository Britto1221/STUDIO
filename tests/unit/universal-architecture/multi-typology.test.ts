import { describe, expect, it } from "vitest";
import {
  buildParametricSpecFromProject,
  composeUniversalPresentation,
  evaluateUniversalProject,
  executeUniversalGeometryPipeline,
  inferProjectSpecification,
  planUniversalSpaces,
  selectDeliverableDrawings,
} from "@/lib/universal-architecture";

const TWELVE_TYPOLOGY_FIXTURES: Array<{
  name: string;
  message: string;
  briefText?: string;
  site?: { widthM?: number; depthM?: number; climateZone?: string; orientation?: string };
  expectedScale: string;
  expectedFormat: "jpeg" | "png";
}> = [
  {
    name: "01 · Compact residence",
    message: "Design a 28 m² compact living home for IFA Compact Living 2027",
    expectedScale: "micro-building",
    expectedFormat: "jpeg",
  },
  {
    name: "02 · Multi-storey residential building",
    message: "Design a 3-storey 320 m² family residence with Living: 45 m2, Kitchen: 18 m2, Primary Bedroom: 24 m2",
    site: { widthM: 18, depthM: 24, climateZone: "Mediterranean", orientation: "South" },
    expectedScale: "building",
    expectedFormat: "png",
  },
  {
    name: "03 · School",
    message: "Design a 2-storey primary school (1200 m²) with 8 classrooms, assembly commons, and safe drop-off",
    expectedScale: "building",
    expectedFormat: "png",
  },
  {
    name: "04 · Healthcare facility",
    message: "Design a community healthcare clinic (850 m²) with triage, sterile clean/dirty separation, and consultation suites",
    expectedScale: "building",
    expectedFormat: "png",
  },
  {
    name: "05 · Commercial office",
    message: "Design a 4-storey timber commercial office (1600 m²) with flexible floorplate and public ground lobby",
    expectedScale: "building",
    expectedFormat: "png",
  },
  {
    name: "06 · Cultural or religious building",
    message: "Design a contemporary meditation sanctuary and cultural pavilion (420 m²) with processional courtyard",
    expectedScale: "building",
    expectedFormat: "png",
  },
  {
    name: "07 · Heritage monument",
    message: "Load Taj Mahal monument for conservation study and section analysis",
    expectedScale: "building",
    expectedFormat: "png",
  },
  {
    name: "08 · Interior renovation",
    message: "Plan an interior renovation of a 95 m² loft apartment with built-in millwork and acoustic partitions",
    expectedScale: "interior",
    expectedFormat: "png",
  },
  {
    name: "09 · Landscape / public realm",
    message: "Design a 2400 m² urban waterfront park and stormwater bioswale public plaza",
    expectedScale: "urban",
    expectedFormat: "png",
  },
  {
    name: "10 · Urban mixed-use development",
    message: "Develop an urban mixed-use masterplan (4500 m²) with active retail streetscape and transit plaza",
    expectedScale: "urban",
    expectedFormat: "png",
  },
  {
    name: "11 · Furniture / product design",
    message: "Design a knock-down steamed beech upholstered lounge armchair for repairable flat-pack shipping",
    expectedScale: "object",
    expectedFormat: "png",
  },
  {
    name: "12 · Unfamiliar hybrid design brief",
    message: "Design an amphibious floating botanical research station and community ferry shelter (310 m²) on a tidal estuary",
    expectedScale: "hybrid",
    expectedFormat: "png",
  },
];

describe("Studio Universal Architectural Intelligence — 12-Typology Validation", () => {
  it.each(TWELVE_TYPOLOGY_FIXTURES)(
    "processes $name through the single shared universal engine",
    async (fixture) => {
      const spec = inferProjectSpecification({
        message: fixture.message,
        briefText: fixture.briefText,
        site: fixture.site,
      });

      expect(spec.projectId).toBeTruthy();
      expect(spec.scale).toBe(fixture.expectedScale);
      expect(spec.spatialProgram.length).toBeGreaterThan(0);
      expect(spec.deliverables.presentation.format).toBe(fixture.expectedFormat);

      // Verify IFA constraints are NOT leaked into non-IFA projects
      if (!fixture.message.includes("IFA")) {
        expect(spec.activePackIds).not.toContain("competition-ifa-2027");
        expect(spec.deliverables.presentation.anonymityRequired).toBe(false);
      }

      const spacePlan = planUniversalSpaces(spec);
      expect(spacePlan.spaces.length).toBeGreaterThan(0);
      expect(spacePlan.totalProgrammedAreaSqM).toBeGreaterThan(0);

      const drawings = selectDeliverableDrawings(spec);
      expect(drawings.length).toBeGreaterThan(0);

      const evaluation = evaluateUniversalProject({ spec, spacePlan });
      expect(evaluation.evaluatedCriteriaCount).toBeGreaterThan(0);
      for (const item of evaluation.items) {
        expect(item.method).toBeTruthy();
        expect(["high", "medium", "low"]).toContain(item.confidence);
      }

      const sheets = await composeUniversalPresentation({
        spec,
        spacePlan,
        evaluation,
      });
      expect(sheets).toHaveLength(spec.deliverables.presentation.sheetCount);
      expect(new Set(sheets.map((s) => s.sha256)).size).toBe(sheets.length);
    },
    20000,
  );

  it("executes shared parametric 3D geometry & 7-view rendering across building, heritage, and object typologies", async () => {
    const schoolSpec = inferProjectSpecification({
      message: "Design a 2-storey primary school (600 m²) with 4 classrooms and a library commons",
    });
    const archSpec = buildParametricSpecFromProject(schoolSpec);
    expect(archSpec.footprint.floors).toBe(2);

    const schoolResult = await executeUniversalGeometryPipeline(schoolSpec, archSpec);
    expect(schoolResult.category).toBe("architecture");
    expect(schoolResult.viewNames).toHaveLength(7);

    const chairSpec = inferProjectSpecification({
      message: "Design a modern upholstered lounge armchair",
    });
    const chairResult = await executeUniversalGeometryPipeline(chairSpec);
    expect(chairResult.category).toBe("furniture");

    const heritageSpec = inferProjectSpecification({
      message: "Load Taj Mahal monument",
    });
    const heritageResult = await executeUniversalGeometryPipeline(heritageSpec);
    expect(heritageResult.category).toBe("heritage");
    expect(heritageResult.heritageAssetId).toBe("taj-mahal");
  }, 60000);
});
