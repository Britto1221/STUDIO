import {
  AiArchitecturalSpec,
  buildArchitecturalModelFromAiSpec,
  renderSevenArchitecturalViews,
} from "@/lib/3d-engine/ai-architect";
import { buildArchitecturalBuildingGroup } from "@/lib/3d-engine/architectural-model";
import { inferCategoryFromPrompt } from "@/lib/3d-engine/assembly-dispatcher";
import { resolveHeritageAssetRequest } from "@/lib/heritage/asset-resolver";
import { parseUniversalBrief, type UniversalTypology } from "./brief-parser";
import type { ProjectSpecification, UniversalSpacePlanResult } from "./types";

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

const TYPOLOGY_MATERIAL_PALETTES: Record<
  UniversalTypology,
  { walls: string; trim: string; roof: string; floor: string; glazing: string; wallHex: string; trimHex: string }
> = {
  residence: {
    walls: "Architectural concrete & warm timber cladding",
    trim: "Thermally broken bronze aluminum",
    roof: "Standing-seam insulated membrane roof",
    floor: "Engineered oak timber & terrazzo",
    glazing: "Low-E architectural glazing",
    wallHex: "#DCD4C4",
    trimHex: "#263D32",
  },
  office_tower: {
    walls: "Unitized low-iron glass curtain wall with steel mullions",
    trim: "Anodized charcoal steel",
    roof: "Mechanical penthouse & crown parapet",
    floor: "Raised access floor over concrete deck",
    glazing: "Solar-control double glazing",
    wallHex: "#7FA6BE",
    trimHex: "#2B343E",
  },
  school: {
    walls: "Exposed terracotta brick & architectural precast concrete",
    trim: "Powder-coated slate steel",
    roof: "Insulated membrane with skylight monitors",
    floor: "Durable terrazzo & acoustic vinyl",
    glazing: "High-daylight operable windows",
    wallHex: "#A85D49",
    trimHex: "#3C464D",
  },
  hospital: {
    walls: "Precast architectural concrete & hygienic composite cladding",
    trim: "Brushed anodized aluminum",
    roof: "MEP equipment deck & parapet screen",
    floor: "Seamless antibacterial terrazzo",
    glazing: "Acoustic Low-E glazing with shading louvers",
    wallHex: "#E3E4E0",
    trimHex: "#3B525E",
  },
  mosque: {
    walls: "Carved white marble & dressed limestone",
    trim: "Warm gilded brass & carved stone cornice",
    roof: "Central double-shell onion dome & corner minaret caps",
    floor: "Honed marble courtyard & prayer hall stone",
    glazing: "Perforated mashrabiya jali screen glazing",
    wallHex: "#F2EDE2",
    trimHex: "#C79C48",
  },
  museum: {
    walls: "Honed limestone panels & sculptural concrete",
    trim: "Dark patinated steel",
    roof: "North-light sawtooth skylight roof",
    floor: "Honed basalt & oak gallery boards",
    glazing: "UV-filtered museum atrium glass",
    wallHex: "#D5C8B2",
    trimHex: "#2A2E30",
  },
  airport: {
    walls: "Long-span painted steel frame & glazed concourse envelope",
    trim: "Satin structural steel",
    roof: "Sweeping insulated aluminum standing-seam canopy",
    floor: "Polished granite concourse paving",
    glazing: "Structural point-fixed curtain wall",
    wallHex: "#CBD3D8",
    trimHex: "#46515B",
  },
  stadium: {
    walls: "Ribbed architectural concrete bowl & structural steel diagrid",
    trim: "Galvanized tension steel ring",
    roof: "Cantilevered tensile membrane & steel ring truss",
    floor: "Concrete concourse & natural turf pitch",
    glazing: "VIP hospitality concourse glazing",
    wallHex: "#C7C3BA",
    trimHex: "#3C4652",
  },
  hotel: {
    walls: "Travertine stone podium & timber balcony screens",
    trim: "Warm bronze aluminum",
    roof: "Landscaped terrace roof with shaded pergola",
    floor: "Natural limestone & engineered wood",
    glazing: "Floor-to-ceiling acoustic sliders",
    wallHex: "#DDD0BC",
    trimHex: "#5B4636",
  },
  industrial: {
    walls: "Insulated corrugated steel cladding & precast concrete dado",
    trim: "Dark industrial steel",
    roof: "Long-span portal-frame standing-seam roof",
    floor: "Power-troweled reinforced concrete slab",
    glazing: "Clerestory polycarbonate daylighting bands",
    wallHex: "#8D969E",
    trimHex: "#30363C",
  },
  pavilion: {
    walls: "Cross-laminated timber (CLT) frame & slender steel posts",
    trim: "Charred cedar & matte black steel",
    roof: "Cantilevered timber diagrid canopy",
    floor: "Flamed basalt & timber decking",
    glazing: "Frameless sliding glass enclosure",
    wallHex: "#B58559",
    trimHex: "#252724",
  },
};

export interface ArchitecturalValidationCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface ArchitecturalValidationReport {
  valid: boolean;
  isHighRise: boolean;
  structuralStrategy: "low-rise-frame" | "mid-rise-core" | "high-rise-podium-core-crown";
  checks: ArchitecturalValidationCheck[];
  warnings: string[];
  disclaimer: string;
}

export function validateArchitecturalGeometry(
  spec: ProjectSpecification,
  archSpec: AiArchitecturalSpec,
): ArchitecturalValidationReport {
  const checks: ArchitecturalValidationCheck[] = [];
  const warnings: string[] = [];
  const { footprint, levels, rooms, openings, staircase, roof } = archSpec;
  const isHighRise = footprint.floors > 6;
  const structuralStrategy: ArchitecturalValidationReport["structuralStrategy"] = isHighRise
    ? "high-rise-podium-core-crown"
    : footprint.floors >= 3
      ? "mid-rise-core"
      : "low-rise-frame";

  checks.push({
    id: "footprint-positive",
    label: "Building footprint bounds",
    passed: footprint.lengthM >= 3 && footprint.widthM >= 3 && footprint.lengthM <= 140 && footprint.widthM <= 140,
    detail: `${footprint.lengthM.toFixed(1)} m × ${footprint.widthM.toFixed(1)} m`,
  });

  if (spec.site.widthM && spec.site.depthM) {
    const fitsSite =
      footprint.lengthM <= spec.site.widthM + 0.01 &&
      footprint.widthM <= spec.site.depthM + 0.01;
    checks.push({
      id: "site-fit",
      label: "Footprint within site bounds",
      passed: fitsSite,
      detail: fitsSite
        ? `Fits within ${spec.site.widthM} m × ${spec.site.depthM} m site`
        : `Footprint (${footprint.lengthM}×${footprint.widthM} m) exceeds site (${spec.site.widthM}×${spec.site.depthM} m)`,
    });
    if (!fitsSite) {
      warnings.push("Building footprint exceeds stated site dimensions; verify setbacks.");
    }
  }

  checks.push({
    id: "floor-count-match",
    label: "Floor count and level alignment",
    passed: levels.length === footprint.floors,
    detail: `${levels.length} levels generated for ${footprint.floors} floors`,
  });

  const expectedHeight = r2(levels.reduce((sum, l) => sum + l.heightM, 0));
  const heightAligned = Math.abs(expectedHeight - footprint.totalHeightM) <= 0.5;
  checks.push({
    id: "floor-height-sum",
    label: "Cumulative floor height alignment",
    passed: heightAligned,
    detail: `Sum ${expectedHeight.toFixed(2)} m vs declared ${footprint.totalHeightM.toFixed(2)} m`,
  });

  const wallThickOk = footprint.wallThicknessM >= 0.1 && footprint.wallThicknessM <= 0.6;
  checks.push({
    id: "wall-thickness",
    label: "Wall thickness bounds",
    passed: wallThickOk,
    detail: `${footprint.wallThicknessM.toFixed(2)} m`,
  });

  const roomsBounded = rooms.every(
    (rm) => rm.width >= 0.8 && rm.depth >= 0.8 && rm.floor >= 0 && rm.floor < footprint.floors,
  );
  checks.push({
    id: "room-dimensions",
    label: "Room dimension bounds",
    passed: roomsBounded,
    detail: `${rooms.length} room(s) validated`,
  });

  const circOk = footprint.floors === 1 || staircase.present;
  checks.push({
    id: "vertical-circulation",
    label: "Vertical circulation core",
    passed: circOk,
    detail: circOk
      ? footprint.floors === 1
        ? "Single-storey (no stair core required)"
        : `${isHighRise ? "Central lift + stair core" : "Staircase"} (${staircase.widthM.toFixed(1)} m wide)`
      : "Multi-storey building is missing vertical circulation",
  });

  const openingsOk = openings.every(
    (op) => op.width >= 0.5 && op.height >= 0.5 && op.floor >= 0 && op.floor < footprint.floors,
  );
  checks.push({
    id: "openings-bounds",
    label: "Door and window placement",
    passed: openingsOk,
    detail: `${openings.length} opening(s) within level bounds`,
  });

  const overhangM = roof.overhangM ?? 0;
  const parapetHeightM = roof.parapetHeightM ?? 0;
  checks.push({
    id: "roof-placement",
    label: "Roof configuration",
    passed: overhangM >= 0 && parapetHeightM >= 0,
    detail: `${roof.type} roof, overhang ${overhangM.toFixed(2)} m, parapet ${parapetHeightM.toFixed(2)} m`,
  });

  return {
    valid: checks.every((c) => c.passed),
    isHighRise,
    structuralStrategy,
    checks,
    warnings,
    disclaimer:
      "Rule-based geometric validation confirms bounding, alignment, and schema consistency only; it does not certify structural safety, fire life-safety, or building-code compliance.",
  };
}

export function planUniversalSpaces(
  spec: ProjectSpecification,
  archSpec?: AiArchitecturalSpec,
): UniversalSpacePlanResult {
  const targetGrossAreaSqM = spec.areaConstraints.targetGrossAreaSqM ?? null;

  const spaces = archSpec
    ? archSpec.rooms.map((rm) => {
        const matched = spec.spatialProgram.find(
          (p) => p.name.toLowerCase() === rm.name.toLowerCase() || p.id === rm.id,
        );
        return {
          id: rm.id,
          name: rm.name,
          zone: matched?.zone ?? (/bath|wc|kitchen|utility|service|core|lift|stair/i.test(rm.name) ? "service" : "primary"),
          areaSqM: r2(rm.width * rm.depth),
          privacy: matched?.privacy ?? "semi-private",
          daylightRequired: matched?.daylightRequired ?? true,
        };
      })
    : spec.spatialProgram.map((sp) => ({
        id: sp.id,
        name: sp.name,
        zone: sp.zone,
        areaSqM: r2(sp.targetAreaSqM ?? 16),
        privacy: sp.privacy ?? "semi-private",
        daylightRequired: sp.daylightRequired ?? true,
      }));

  const totalProgrammedAreaSqM = r2(
    spaces.reduce((s, item) => s + item.areaSqM, 0),
  );

  const grossArea =
    archSpec
      ? r2(archSpec.levels.reduce((s, l) => s + l.footprintWidthM * l.footprintDepthM, 0))
      : targetGrossAreaSqM ?? r2(totalProgrammedAreaSqM * 1.18);

  const estimatedCirculationSqM = r2(
    Math.max(0, grossArea - totalProgrammedAreaSqM),
  );
  const circulationRatio =
    grossArea > 0 ? r2(estimatedCirculationSqM / grossArea) : 0;

  const adjacencyNotes: string[] = [];
  for (const sp of spec.spatialProgram) {
    if (sp.adjacentTo && sp.adjacentTo.length > 0) {
      adjacencyNotes.push(`${sp.name} linked to [${sp.adjacentTo.join(", ")}].`);
    }
  }
  if (adjacencyNotes.length === 0) {
    adjacencyNotes.push(
      `Grouped ${spaces.length} spatial zones by privacy/service hierarchy (${Array.from(new Set(spaces.map((s) => s.zone))).join(", ")}).`,
    );
  }

  const clearanceAndConstraintFlags: string[] = [];
  if (
    targetGrossAreaSqM !== null &&
    totalProgrammedAreaSqM > targetGrossAreaSqM
  ) {
    clearanceAndConstraintFlags.push(
      `Programmed net area (${totalProgrammedAreaSqM} m²) exceeds target gross area (${targetGrossAreaSqM} m²).`,
    );
  }
  if (spec.scale !== "object" && circulationRatio > 0.32) {
    clearanceAndConstraintFlags.push(
      `Circulation/unallocated ratio (${(circulationRatio * 100).toFixed(0)}%) is high; verify corridor efficiency.`,
    );
  }

  return {
    projectType: spec.projectType,
    totalProgrammedAreaSqM,
    targetGrossAreaSqM,
    estimatedCirculationSqM,
    circulationRatio,
    spaces,
    adjacencyNotes,
    clearanceAndConstraintFlags,
    disclaimer:
      "Adaptive spatial planning estimates are derived from the supplied ProjectSpecification; local municipal codes, accessibility standards, and life-safety egress regulations govern final design.",
  };
}

/**
 * Generates a parametric AiArchitecturalSpec from any ProjectSpecification.
 * Supports low-rise/mid-rise (1–6F) AND true high-rise towers (7–40F) using a
 * podium + central vertical circulation core + repeated structural floorplate + crown strategy.
 */
export function buildParametricSpecFromProject(
  spec: ProjectSpecification,
): AiArchitecturalSpec {
  const parsed = parseUniversalBrief(spec.userIntent);
  const palette = TYPOLOGY_MATERIAL_PALETTES[parsed.typology] ?? TYPOLOGY_MATERIAL_PALETTES.pavilion;
  const spacePlan = planUniversalSpaces(spec);
  const requestedFloors = spec.geometryConstraints.floors ?? parsed.floors;
  const floors = Math.max(1, Math.min(40, requestedFloors));
  const isHighRise = floors > 6;

  const gross = Math.max(
    12,
    spec.areaConstraints.targetGrossAreaSqM ??
      Math.max(24, spacePlan.totalProgrammedAreaSqM * 1.18, parsed.widthM * parsed.depthM * Math.min(floors, 6)),
  );
  const perFloorArea = gross / floors;
  const defaultLength = spec.site.widthM ? Math.min(130, spec.site.widthM * 0.85) : parsed.widthM;
  const defaultWidth = spec.site.depthM ? Math.min(130, spec.site.depthM * 0.85) : parsed.depthM;
  const lengthM = r2(
    Math.max(
      4,
      Math.min(
        130,
        spec.areaConstraints.targetGrossAreaSqM
          ? Math.sqrt(perFloorArea * 1.35)
          : defaultLength,
      ),
    ),
  );
  const widthM = r2(
    Math.max(
      3.5,
      Math.min(
        130,
        spec.areaConstraints.targetGrossAreaSqM
          ? perFloorArea / lengthM
          : defaultWidth,
      ),
    ),
  );
  const floorHeightM = isHighRise
    ? 3.8
    : parsed.floorHeightM > 0 && parsed.floorHeightM <= 10
      ? r2(parsed.floorHeightM)
      : spec.scale === "complex" || spec.typology.includes("commercial")
        ? 3.6
        : 3.2;

  const levels = isHighRise
    ? Array.from({ length: floors }, (_, fl) => {
        const isPodium = fl === 0;
        const isCrown = fl === floors - 1;
        const elev = r2(fl === 0 ? 0 : 4.8 + (fl - 1) * floorHeightM);
        const h = isPodium ? 4.8 : isCrown ? 4.5 : floorHeightM;
        const w = isPodium ? r2(Math.min(140, lengthM * 1.18)) : isCrown ? r2(Math.max(6, lengthM * 0.84)) : lengthM;
        const d = isPodium ? r2(Math.min(140, widthM * 1.18)) : isCrown ? r2(Math.max(6, widthM * 0.84)) : widthM;
        const label = isPodium
          ? "Level 0 (Podium & Lobby)"
          : isCrown
            ? `Level ${fl} (Crown / Mechanical)`
            : `Level ${fl} (Typical Floorplate)`;
        return {
          floor: fl,
          label,
          elevationM: elev,
          heightM: h,
          footprintWidthM: w,
          footprintDepthM: d,
          offsetX: 0,
          offsetZ: 0,
        };
      })
    : Array.from({ length: floors }, (_, fl) => ({
        floor: fl,
        label: `Level ${fl} (${spec.projectType})`,
        elevationM: r2(fl * floorHeightM),
        heightM: floorHeightM,
        footprintWidthM: lengthM,
        footprintDepthM: widthM,
        offsetX: 0,
        offsetZ: 0,
      }));

  const totalHeightM = r2(levels.reduce((sum, l) => sum + l.heightM, 0));

  // For high-rise towers, allocate a central vertical circulation core + perimeter lease zone
  // on representative floors instead of naively packing hundreds of tiny rooms.
  const rooms = isHighRise
    ? [
        {
          id: "core-main",
          name: "Vertical Core (Lifts & Fire Stairs)",
          floor: 0,
          x: 0,
          z: 0,
          width: r2(Math.max(3.6, lengthM * 0.24)),
          depth: r2(Math.max(3.6, widthM * 0.28)),
        },
        {
          id: "podium-lobby",
          name: "Podium Lobby & Reception",
          floor: 0,
          x: 0,
          z: r2(widthM * 0.28),
          width: r2(Math.max(4, lengthM * 0.7)),
          depth: r2(Math.max(3, widthM * 0.26)),
        },
        {
          id: "typ-floorplate-mid",
          name: "Typical Office Floorplate (Structural Grid)",
          floor: Math.min(floors - 1, Math.floor(floors / 2)),
          x: 0,
          z: 0,
          width: r2(Math.max(4, lengthM - 1.2)),
          depth: r2(Math.max(4, widthM - 1.2)),
        },
        {
          id: "crown-mech",
          name: "Mechanical Crown & Sky Terrace",
          floor: floors - 1,
          x: 0,
          z: 0,
          width: r2(Math.max(3, lengthM * 0.72)),
          depth: r2(Math.max(3, widthM * 0.72)),
        },
      ]
    : spacePlan.spaces.slice(0, 12).map((sp, idx) => {
        const fl = idx % floors;
        const cols = Math.max(1, Math.ceil(Math.sqrt(Math.ceil(spacePlan.spaces.length / floors))));
        const slotW = r2(Math.max(1.1, (lengthM - 0.8) / cols));
        const slotD = r2(Math.max(1.1, (widthM - 0.8) / cols));
        const col = Math.floor(idx / floors) % cols;
        const row = Math.floor(Math.floor(idx / floors) / cols) % cols;
        return {
          id: sp.id,
          name: sp.name.slice(0, 48),
          floor: fl,
          x: r2(-lengthM / 2 + 0.4 + slotW * (col + 0.5)),
          z: r2(-widthM / 2 + 0.4 + slotD * (row + 0.5)),
          width: r2(Math.min(slotW * 0.92, Math.max(1.2, Math.sqrt(sp.areaSqM)))),
          depth: r2(Math.min(slotD * 0.92, Math.max(1.2, Math.sqrt(sp.areaSqM)))),
        };
      });

  const roofType: "flat" | "sloped" | "gable" | "hip" | "shed" | "butterfly" =
    parsed.typology === "industrial"
      ? "shed"
      : parsed.typology === "pavilion"
        ? "flat"
        : "flat";

  return AiArchitecturalSpec.parse({
    title: spec.title.slice(0, 150),
    typology: parsed.typology,
    architecturalStyle: `${spec.projectType} (${isHighRise ? "High-Rise Core + Podium" : "Contemporary Parametric"})`,
    designIntent: spec.userIntent.slice(0, 580),
    footprint: {
      lengthM,
      widthM,
      totalHeightM,
      floors,
      floorToFloorHeightM: floorHeightM,
      wallThicknessM: isHighRise ? 0.3 : 0.22,
      measurementSource: spec.areaConstraints.targetGrossAreaSqM ? "measured" : "inferred",
      confidence: spec.areaConstraints.targetGrossAreaSqM ? 0.88 : 0.7,
    },
    levels,
    rooms:
      rooms.length > 0
        ? rooms
        : [
            {
              id: "r-1",
              name: "Primary Space",
              floor: 0,
              x: 0,
              z: 0,
              width: r2(Math.max(1, lengthM - 0.8)),
              depth: r2(Math.max(1, widthM - 0.8)),
            },
          ],
    openings: [
      // Walls along the X axis (front/back) use axis "x"; walls along Z (side elevations) use axis "z".
      { id: "d-main", floor: 0, kind: "door", x: r2(-lengthM * 0.25), z: r2(Math.min(58, widthM / 2)), width: 1.4, height: 2.4, sillHeight: 0, axis: "x" },
      { id: "w-front", floor: 0, kind: "window", x: r2(lengthM * 0.15), z: r2(Math.min(58, widthM / 2)), width: r2(Math.min(6.0, lengthM * 0.35)), height: 2.0, sillHeight: 0.6, axis: "x" },
      { id: "w-back", floor: 0, kind: "window", x: 0, z: r2(Math.max(-58, -widthM / 2)), width: r2(Math.min(5.0, lengthM * 0.3)), height: 1.8, sillHeight: 0.8, axis: "x" },
      { id: "w-side-left", floor: 0, kind: "window", x: r2(-lengthM / 2), z: 0, width: r2(Math.min(3.2, widthM * 0.35)), height: 1.8, sillHeight: 0.8, axis: "z" },
      { id: "w-side-right", floor: 0, kind: "window", x: r2(lengthM / 2), z: 0, width: r2(Math.min(3.2, widthM * 0.35)), height: 1.8, sillHeight: 0.8, axis: "z" },
      ...(floors > 1
        ? [
            { id: "w-upper-front-l", floor: 1, kind: "window", x: r2(-lengthM * 0.2), z: r2(Math.min(58, widthM / 2)), width: r2(Math.min(3.4, lengthM * 0.24)), height: 1.8, sillHeight: 0.8, axis: "x" },
            { id: "w-upper-front-r", floor: 1, kind: "window", x: r2(lengthM * 0.2), z: r2(Math.min(58, widthM / 2)), width: r2(Math.min(3.4, lengthM * 0.24)), height: 1.8, sillHeight: 0.8, axis: "x" },
            { id: "w-upper-back", floor: 1, kind: "window", x: 0, z: r2(Math.max(-58, -widthM / 2)), width: r2(Math.min(4.2, lengthM * 0.28)), height: 1.8, sillHeight: 0.8, axis: "x" },
          ]
        : []),
    ],
    staircase: {
      present: floors > 1,
      x: 0,
      z: 0,
      widthM: isHighRise ? 2.4 : 1.2,
      steps: isHighRise ? 20 : 12,
    },
    roof: {
      type: roofType,
      overhangM: isHighRise ? 0.35 : 0.5,
      fasciaHeightM: 0.28,
      parapetHeightM: isHighRise ? 1.2 : 0.35,
      terracePresent: parsed.typology === "hotel" || isHighRise,
    },
    materials: palette,
    landscaping: {
      includeTrees: spec.scale !== "interior" && spec.scale !== "object",
      includeShrubs: spec.scale !== "interior" && spec.scale !== "object",
    },
  });
}

export async function executeUniversalGeometryPipeline(
  spec: ProjectSpecification,
  overrideArchSpec?: AiArchitecturalSpec,
): Promise<{
  category: "architecture" | "furniture" | "vehicle" | "heritage";
  archSpec?: AiArchitecturalSpec;
  validation?: ArchitecturalValidationReport;
  heritageAssetId?: string;
  viewNames: string[];
}> {
  if (spec.activePackIds.includes("cultural-heritage")) {
    const heritage = resolveHeritageAssetRequest(spec.userIntent);
    if (heritage.status === "resolved" && heritage.asset) {
      return {
        category: "heritage",
        heritageAssetId: heritage.asset.id,
        viewNames: ["3d-perspective", "front-elevation", "side-elevation", "floor-plan", "section"],
      };
    }
  }

  const inferredCategory = inferCategoryFromPrompt(spec.userIntent);
  if (spec.scale === "object" || inferredCategory === "furniture" || inferredCategory === "vehicle") {
    return {
      category: inferredCategory === "vehicle" ? "vehicle" : "furniture",
      viewNames: ["3d-perspective", "front-elevation", "side-elevation"],
    };
  }

  const archSpec = overrideArchSpec ?? buildParametricSpecFromProject(spec);
  const validation = validateArchitecturalGeometry(spec, archSpec);
  const model = buildArchitecturalModelFromAiSpec(archSpec);
  const group = buildArchitecturalBuildingGroup(model, {
    paintHex: archSpec.materials.wallHex,
  });
  const views = await renderSevenArchitecturalViews(group, model);

  return {
    category: "architecture",
    archSpec,
    validation,
    viewNames: views.map((v) => v.name),
  };
}
