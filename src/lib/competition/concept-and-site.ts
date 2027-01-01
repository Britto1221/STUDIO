import type {
  DesignConcept,
  SiteAnalysisResult,
  SiteContextInput,
} from "./types";

export function generateDistinctConcepts(input: {
  areaTargetSqM?: number | null;
  siteType?: SiteContextInput["contextType"];
}): DesignConcept[] {
  const area = input.areaTargetSqM ?? 28;
  const siteLabel = input.siteType ?? "dense-urban-infill";

  return [
    {
      id: "concept-solar-courtyard-loft",
      title: "01 · Solar Courtyard Loft",
      centralIdea: `Carve a sunlit pocket courtyard inside a ${area} m² envelope with a raised sleeping mezzanine.`,
      narrative: "Splits day and night zones vertically around a planted thermal lightwell that drives stack ventilation.",
      philosophy: "Dignity through daylight and biophilic depth rather than horizontal sprawl.",
      spatialOrganization: "Ground social/kitchen/wet-core wrapped around a 4 m² micro-court; compact stair to sleeping loft.",
      massingStrategy: "Two-part stepped volume with clerestory monitor tilted for winter solar gain.",
      circulationStrategy: "Single-loaded gallery edge doubling as built-in storage wall.",
      environmentalStrategy: "Stack-effect clerestory vents, rainwater cistern under deck, high-mass lime plaster.",
      materialStrategy: "Cross-laminated timber (CLT) frame, charred cedar rainscreen, lime-hemp infill.",
      structuralConcept: "4-bay CLT portal frame on helical screw-pile footings for zero-concrete disassembly.",
      surroundingsRelationship: `Adapts to ${siteLabel} by turning inward for privacy while offering a green street threshold.`,
      mainInnovation: "Micro-courtyard thermal chimney integrated into a 28 m² footprint.",
      potentialWeaknesses: ["Loft stair requires careful accessibility planning for aging-in-place."],
      scores: {
        architecturalQuality: 9.1,
        spatialEfficiency: 8.6,
        functionality: 8.5,
        environmentalPerformance: 9.2,
        feasibility: 8.7,
        originality: 8.8,
        competitionRelevance: 9.3,
        visualizationPotential: 9.4,
      },
    },
    {
      id: "concept-kinetic-timber-spine",
      title: "02 · Kinetic Timber Spine",
      centralIdea: `Single-level ${area} m² universal-access plan organized along a transformable service-and-furniture spine.`,
      narrative: "A thick mechanical/storage wall houses fold-down dining, Murphy bed, and sliding acoustic screens to morph one room across 24 hours.",
      philosophy: "Time-zoned architecture: one generous room instead of four cramped cubicles.",
      spatialOrganization: "100% step-free single floor; fixed wet-core on north edge; transformable south living-work-sleep hall.",
      massingStrategy: "Low-slung horizontal pavilion with deep cantilevered eaves and operable timber shutters.",
      circulationStrategy: "Zero-corridor open floor plate with 1.5 m wheelchair turning circle.",
      environmentalStrategy: "Cross-ventilation louvers, rooftop PV array, greywater reed-bed planter.",
      materialStrategy: "Glulam beams, birch plywood joinery, recycled aluminum standing-seam roof.",
      structuralConcept: "Prefabricated 3.5 m × 8 m structural cassette modules craned onto padstones.",
      surroundingsRelationship: "Low profile respects tight neighboring daylight planes.",
      mainInnovation: "Step-free 24-hour kinetic furniture spine achieving full accessibility within 28 m².",
      potentialWeaknesses: ["Kinetic hardware requires long-term maintenance detailing."],
      scores: {
        architecturalQuality: 8.8,
        spatialEfficiency: 9.5,
        functionality: 9.4,
        environmentalPerformance: 8.7,
        feasibility: 9.1,
        originality: 8.9,
        competitionRelevance: 9.2,
        visualizationPotential: 8.9,
      },
    },
    {
      id: "concept-urban-lantern-tower",
      title: "03 · Vertical Urban Lantern",
      centralIdea: `Compact 14 m² × 2-level vertical tower activating leftover ${siteLabel} gaps.`,
      narrative: "Occupies a 3.5 m × 4 m urban sliver, stacking wet-core/kitchen below and translucent polycarbonate studio/bedroom above.",
      philosophy: "Reclaim overlooked urban voids with light-filled vertical micro-architecture.",
      spatialOrganization: "Ground entry + kitchen/bath (14 m²); upper live-work studio + sleeping alcove (14 m²).",
      massingStrategy: "Slender vertical prism with recessed ground entry and glowing upper lantern.",
      circulationStrategy: "Compact alternating-tread or quarter-turn stair tucked against party wall.",
      environmentalStrategy: "Aerogel-insulated translucent facade, night-flush roof hatch, vertical green trellis.",
      materialStrategy: "Galvanized steel frame (bolted for disassembly), multiwall polycarbonate, cork interior.",
      structuralConcept: "Bolted steel moment frame anchored to micropiles.",
      surroundingsRelationship: "Tucks cleanly between existing party walls without overshadowing neighbors.",
      mainInnovation: "Ultra-narrow 3.5 m urban gap activation with high-performance translucent envelope.",
      potentialWeaknesses: ["Two-storey stair consumes ~3 m² of net floor area."],
      scores: {
        architecturalQuality: 8.9,
        spatialEfficiency: 8.3,
        functionality: 8.2,
        environmentalPerformance: 8.6,
        feasibility: 8.5,
        originality: 9.3,
        competitionRelevance: 9.1,
        visualizationPotential: 9.5,
      },
    },
  ];
}

export function analyzeSiteContext(site?: Partial<SiteContextInput>): SiteAnalysisResult {
  const hasDims = typeof site?.widthM === "number" && site.widthM > 0 && typeof site?.depthM === "number" && site.depthM > 0;
  const missingData: string[] = [];
  if (!hasDims) missingData.push("Site plot width and depth (ask user for real measurements or hypothetical site approval).");
  if (!site?.climateZone) missingData.push("Climate zone (needed for passive heating/cooling calibration).");
  if (!site?.sunOrientation) missingData.push("Solar / North orientation.");
  if (!site?.prevailingWind) missingData.push("Prevailing wind direction.");

  const contextType = site?.contextType ?? "dense-urban-infill";

  return {
    hasMeasuredDimensions: hasDims,
    needsHypotheticalConfirmation: !hasDims,
    contextType,
    solarExposure: site?.sunOrientation
      ? `Calibrated to supplied orientation (${site.sunOrientation}); prioritize south/equator-facing glazing with summer overhang.`
      : "Unverified solar orientation; confirm North arrow before locking roof overhang and glazing ratios.",
    naturalVentilation: site?.prevailingWind
      ? `Cross-ventilation aligned with prevailing wind (${site.prevailingWind}) via operable opposite-facade openings.`
      : "Prevailing wind unknown; design dual-aspect operable openings + stack clerestory.",
    daylightAndShading:
      contextType === "dense-urban-infill" || contextType === "narrow-plot"
        ? "High surrounding obstruction risk; prioritize high-level clerestory or courtyard daylighting."
        : "Perimeter daylight available; balance glazing with exterior timber/louver shading.",
    privacyAndAccess: site?.roadAccess
      ? `Primary threshold oriented toward ${site.roadAccess}; buffer sleeping/wet zones away from street edge.`
      : "Road/pedestrian access not specified; verify entry edge.",
    microclimateNotes: [
      site?.existingVegetation ? `Preserve/integrate existing vegetation: ${site.existingVegetation}.` : "Vegetation survey not supplied.",
      site?.noiseAndPrivacyNotes ? `Acoustic/privacy constraint: ${site.noiseAndPrivacyNotes}.` : "Acoustic constraints not supplied.",
    ],
    missingData,
  };
}
