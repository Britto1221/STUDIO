import type { AiArchitecturalSpec } from "@/lib/3d-engine/ai-architect";
import type {
  CompactSpaceProgramEvaluation,
  EnvironmentalEvaluation,
  MaterialComparisonEntry,
  SiteContextInput,
  SpaceAreaEntry,
  StructuralFeasibilityReport,
} from "./types";

const MATERIAL_DATABASE: Record<string, MaterialComparisonEntry> = {
  "cross-laminated-timber": {
    name: "Cross-Laminated Timber (CLT) & Steamed Beech Frame",
    sourceInfo: "FSC/PEFC certified regional softwood/hardwood",
    applications: ["Primary structural chassis", "Floor cassette", "Roof deck", "Built-in joinery"],
    environmentalConsiderations:
      "Biogenic carbon storage potential and lower embodied energy than cast-in-situ concrete; dry-jointed assembly supports end-of-life disassembly.",
    maintenanceConsiderations:
      "Requires ventilated rainscreen or sacrificial cladding on weather-exposed faces and periodic oil/sealant inspection in wet zones.",
    constructionImplications:
      "CNC-prefabricated cassettes enable crane-free or light-crane infill assembly in 3–5 days with minimal site waste.",
  },
  "rammed-earth": {
    name: "Stabilized Rammed Earth / Compressed Earth Blocks",
    sourceInfo: "Excavated subsoil or regional quarry fines",
    applications: ["Thermal mass spine wall", "Interior acoustic partition"],
    environmentalConsiderations:
      "Very low embodied carbon when unstabilized or lightly lime-stabilized; provides passive thermal flywheel moderation.",
    maintenanceConsiderations:
      "Must be protected from rising damp and driving rain via plinth elevation and generous roof overhangs.",
    constructionImplications:
      "Higher dead weight requires continuous strip or screw-pile grade beam foundation; slower curing than timber cassettes.",
  },
  "recycled-aluminum": {
    name: "Post-Consumer Recycled Standing-Seam Aluminum / Zinc Cladding",
    sourceInfo: "Min. 75% recycled content sheet metal",
    applications: ["Ventilated roof", "West/East rainscreen", "Flashing & drip edges"],
    environmentalConsiderations:
      "High initial embodied energy offset by infinite recyclability and dry mechanical clip-fastening for 100% panel recovery.",
    maintenanceConsiderations:
      "50+ year service life with near-zero maintenance; inspect gutter/flashing seams annually.",
    constructionImplications:
      "Lightweight (approx. 2.5–4 kg/m²) reduces structural roof load and installs rapidly over timber battens.",
  },
  "hempcrete-wood-fiber": {
    name: "Wood-Fiber & Hemp-Lime Bio-Insulation",
    sourceInfo: "Agricultural hemp hurd + forestry wood-fiber offcuts",
    applications: ["Wall cavity thermal envelope", "Roof thermal blanket", "Acoustic infill"],
    environmentalConsiderations:
      "Carbon-negative bio-based insulation; vapor-open assembly regulates indoor humidity naturally in compact volumes.",
    maintenanceConsiderations:
      "Requires breathable vapor-permeable membrane and proper exterior drainage plane to prevent trapped moisture.",
    constructionImplications:
      "Friction-fit batts or pre-insulated timber cassettes speed installation without skin-irritating synthetic fibers.",
  },
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function evaluateCompactSpacePlan(
  spec: AiArchitecturalSpec,
  options?: {
    targetAreaSqM?: number;
    excludedOutdoorAreaSqM?: number;
  },
): CompactSpaceProgramEvaluation {
  const targetAreaSqM = options?.targetAreaSqM ?? 28;
  const wallT = spec.footprint.wallThicknessM ?? 0.2;

  // Gross enclosed footprint across levels (excluding open terrace/courtyard)
  const grossFloorAreaSqM = round2(
    spec.levels.reduce(
      (sum, lvl) => sum + lvl.footprintWidthM * lvl.footprintDepthM,
      0,
    ),
  );

  const spaces: SpaceAreaEntry[] = spec.rooms.map((r) => ({
    roomId: r.id,
    name: r.name,
    floor: r.floor,
    widthM: round2(r.width),
    depthM: round2(r.depth),
    areaSqM: round2(r.width * r.depth),
  }));

  const netUsableAreaSqM = round2(
    spaces.reduce((sum, s) => sum + s.areaSqM, 0),
  );

  const terrace = spec.site?.terrace;
  const excludedOutdoorAreaSqM = round2(
    options?.excludedOutdoorAreaSqM ??
      (terrace ? terrace.width * terrace.depth : 0),
  );

  const circulationSpaces = spaces.filter((s) =>
    /corridor|hall|stair|entry|circulation|passage|lobby/i.test(s.name),
  );
  const circulationArea = circulationSpaces.reduce((s, r) => s + r.areaSqM, 0);
  const unallocatedCirculation = Math.max(0, grossFloorAreaSqM - netUsableAreaSqM - wallT * 8);
  const effectiveCirculation =
    circulationArea > 0 ? circulationArea : unallocatedCirculation;
  const circulationRatio =
    grossFloorAreaSqM > 0
      ? round2(effectiveCirculation / grossFloorAreaSqM)
      : 0;

  const clearancesAndConflicts: string[] = [];

  for (const s of spaces) {
    const minDim = Math.min(s.widthM, s.depthM);
    if (minDim < 0.9 && !/shaft|closet|storage|alcove/i.test(s.name)) {
      clearancesAndConflicts.push(
        `Room "${s.name}" (${s.roomId}) has narrow dimension ${minDim} m (< 0.90 m minimum functional clearance).`,
      );
    }
    if (/bath|wc|toilet|wet/i.test(s.name) && s.areaSqM < 2.2) {
      clearancesAndConflicts.push(
        `Wet zone "${s.name}" is ${s.areaSqM} m² (< 2.2 m²), check fixture turning radius and door swing.`,
      );
    }
  }

  for (const op of spec.openings) {
    if (op.kind === "door" && op.width < 0.8) {
      clearancesAndConflicts.push(
        `Door "${op.id}" width ${op.width} m is below 0.80 m clear passage guideline.`,
      );
    }
    if (op.height + op.sillHeight > spec.footprint.floorToFloorHeightM - 0.15) {
      clearancesAndConflicts.push(
        `Opening "${op.id}" head height (${round2(op.height + op.sillHeight)} m) encroaches on floor/roof structural zone (${spec.footprint.floorToFloorHeightM} m).`,
      );
    }
  }

  if (grossFloorAreaSqM > targetAreaSqM + 0.5) {
    clearancesAndConflicts.push(
      `Gross enclosed area (${grossFloorAreaSqM} m²) exceeds ${targetAreaSqM} m² target by ${round2(grossFloorAreaSqM - targetAreaSqM)} m².`,
    );
  }

  return {
    targetAreaSqM,
    grossFloorAreaSqM,
    netUsableAreaSqM,
    excludedOutdoorAreaSqM,
    circulationRatio,
    areaDeltaSqM: round2(grossFloorAreaSqM - targetAreaSqM),
    spaces,
    clearancesAndConflicts,
    jurisdictionDisclaimer:
      "Minimum habitable room, stair, and accessibility clearances are evaluated against general architectural compact-living benchmarks; local municipal building codes and fire-egress regulations govern final permitting.",
  };
}

export function evaluateEnvironmentalPerformance(
  spec: AiArchitecturalSpec,
  site?: SiteContextInput,
): EnvironmentalEvaluation {
  const climateAssumed = !site?.climateZone;
  const climateScenario =
    site?.climateZone ??
    "Temperate-continental mixed climate (assumed scenario — site climate data not provided)";

  const windows = spec.openings.filter((o) => o.kind === "window");
  const totalWindowArea = windows.reduce((s, w) => s + w.width * w.height, 0);
  const floorArea = Math.max(
    1,
    spec.levels.reduce((s, l) => s + l.footprintWidthM * l.footprintDepthM, 0),
  );
  const glazingToFloorRatio = round2(totalWindowArea / floorArea);

  const axes = new Set(windows.map((w) => w.axis));
  const zPositions = windows.map((w) => w.z);
  const hasOppositeFacades =
    zPositions.some((z) => z > 0.5) && zPositions.some((z) => z < -0.5);
  const hasCrossVentilation =
    (axes.has("x") && axes.has("z")) || hasOppositeFacades;

  const hasClerestoryOrMonitor =
    spec.roof.type === "shed" ||
    spec.roof.type === "butterfly" ||
    spec.roof.type === "multi-level" ||
    windows.some((w) => w.sillHeight >= 1.8);

  const daylightAndShadingScore = Math.min(
    10,
    Math.max(
      4,
      round2(
        5.5 +
          (glazingToFloorRatio >= 0.15 && glazingToFloorRatio <= 0.4 ? 2.5 : 1.0) +
          (hasClerestoryOrMonitor ? 1.5 : 0.4) +
          ((spec.roof.overhangM ?? 0) >= 0.4 ? 0.5 : 0),
      ),
    ),
  );

  const crossVentilationScore = Math.min(
    10,
    Math.max(
      4,
      round2(
        4.5 +
          (hasCrossVentilation ? 3.5 : 1.0) +
          (hasClerestoryOrMonitor ? 1.5 : 0.5),
      ),
    ),
  );

  const materialsCompared: MaterialComparisonEntry[] = [
    MATERIAL_DATABASE["cross-laminated-timber"],
    MATERIAL_DATABASE["hempcrete-wood-fiber"],
    MATERIAL_DATABASE["recycled-aluminum"],
    MATERIAL_DATABASE["rammed-earth"],
  ];

  const recommendations: string[] = [];
  if (spec.roof.overhangM !== undefined && spec.roof.overhangM < 0.45) {
    recommendations.push(
      `Increase roof overhang from ${spec.roof.overhangM} m to >= 0.50 m on solar-exposed facades to cut summer solar gain.`,
    );
  }
  if (!hasCrossVentilation) {
    recommendations.push(
      "Add operable high-level or opposite-facade openings to establish true cross-ventilation and stack-effect night purging.",
    );
  }
  if (climateAssumed) {
    recommendations.push(
      "Confirm actual site climate zone and prevailing wind rose before sizing shading fins and insulation R-values.",
    );
  }

  return {
    evidenceType: "rule-based-analysis",
    climateScenario,
    climateAssumed,
    orientationAssessment: site?.sunOrientation
      ? `Evaluated against stated orientation (${site.sunOrientation}); glazing-to-floor ratio is ${glazingToFloorRatio} (${windows.length} glazed openings across ${axes.size} facade orientations).`
      : `Orientation assumed (primary glazing facing south/equator); glazing-to-floor ratio is ${glazingToFloorRatio} (${windows.length} glazed openings across ${axes.size} facade orientations).`,
    daylightAndShadingScore,
    crossVentilationScore,
    materialSustainabilityNotes: [
      `Primary exterior finish (${spec.materials.walls}) paired with ${spec.materials.roof} roof assembly.`,
      "Dry-bolted CLT + wood-fiber cassette wall avoids wet trades and sequesters biogenic carbon.",
      "Ventilated metal/timber rainscreen protects primary structure from moisture degradation.",
    ],
    disassemblyAndWasteNotes: [
      "Modular 1.2 m structural grid minimizes offcut waste during CNC panel nesting.",
      "Reversible screw-pile foundation and mechanical timber/metal fasteners permit full relocation or component reuse.",
    ],
    materialsCompared,
    recommendations,
  };
}

export function evaluateStructuralFeasibility(
  spec: AiArchitecturalSpec,
  site?: SiteContextInput,
): StructuralFeasibilityReport {
  const maxSpan = Math.max(
    ...spec.levels.map((l) => Math.min(l.footprintWidthM, l.footprintDepthM)),
  );
  const flaggedIssues: string[] = [];

  if (maxSpan > 5.5) {
    flaggedIssues.push(
      `Clear structural span (${maxSpan} m) may require deeper glulam beams or an intermediate column/shear wall.`,
    );
  }
  if (spec.footprint.floors > 1 && spec.footprint.wallThicknessM < 0.16) {
    flaggedIssues.push(
      `Multi-level wall thickness (${spec.footprint.wallThicknessM} m) is thin for insulated structural CLT cassettes; verify acoustic and thermal assembly thickness.`,
    );
  }
  if (!site?.widthM || !site?.depthM) {
    flaggedIssues.push(
      "Geotechnical bearing capacity and site access width for crane/panel delivery are unverified (missing site data).",
    );
  }

  return {
    disclaimer:
      "Preliminary architectural structural feasibility concept only. All member sizing, lateral bracing, and foundation bearing designs must be verified by a licensed structural engineer.",
    foundationConcept:
      "Low-impact helical steel screw-piles with perimeter glulam grade beams, elevating the timber floor cassette 300 mm above grade for moisture protection and zero concrete demolition.",
    structuralSystem: `Demountable Cross-Laminated Timber (CLT) wall & roof cassettes (${spec.footprint.wallThicknessM} m assembly) on a 1.2 m modular grid; maximum clear span approx. ${round2(maxSpan)} m.`,
    envelopeStrategy:
      "Vapor-open wood-fiber insulated timber cassettes with exterior ventilated rainscreen, continuous airtightness tape at cassette joints, and triple-glazed thermally broken timber-aluminum frames.",
    prefabAndDisassembly:
      "Pre-cut flat-pack cassettes (max 2.4 m × 4.8 m) deliverable through tight urban alleys or narrow infill passages and assembled with reversible concealed steel connectors.",
    flaggedIssues,
    requiresLicensedEngineerReview: [
      "Lateral wind and seismic shear transfer across mezzanine/clerestory openings",
      "Helical pile torque and soil bearing verification",
      "Fire-rating and party-wall separation for dense urban infill sites",
    ],
  };
}
