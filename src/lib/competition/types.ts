export type RequirementClassification =
  | "explicit"
  | "recommendation"
  | "optional"
  | "missing"
  | "assumption";

export interface ExtractedRequirement {
  id: string;
  classification: RequirementClassification;
  text: string;
  sourceExcerpt?: string;
}

export type IfaCategoryId =
  | "environmental_stewardship"
  | "urban_fabric"
  | "realism_representation"
  | "programmatic_innovation"
  | "speculative_building_science"
  | "novel_visualization";

export interface IfaCategoryDefinition {
  id: IfaCategoryId;
  code: "A" | "B" | "C" | "D" | "E" | "F";
  title: string;
  considerations: string[];
}

export interface CompetitionBriefProfile {
  competitionName: string;
  organizingInstitution: string;
  designTheme: string;
  areaTargetSqM: number | null;
  areaConfirmationRequired: boolean;
  maxBoards: number;
  submissionFormat: "JPEG";
  maxFileSizeMb: number;
  language: "English";
  anonymityRequired: boolean;
  aiDisclosureRequired: boolean;
  staticImageryOnly: boolean;
  categories: IfaCategoryDefinition[];
  requirements: ExtractedRequirement[];
}

export interface DesignConcept {
  id: string;
  title: string;
  centralIdea: string;
  narrative: string;
  philosophy: string;
  spatialOrganization: string;
  massingStrategy: string;
  circulationStrategy: string;
  environmentalStrategy: string;
  materialStrategy: string;
  structuralConcept: string;
  surroundingsRelationship: string;
  mainInnovation: string;
  potentialWeaknesses: string[];
  scores: {
    architecturalQuality: number;
    spatialEfficiency: number;
    functionality: number;
    environmentalPerformance: number;
    feasibility: number;
    originality: number;
    competitionRelevance: number;
    visualizationPotential: number;
  };
}

export interface SiteContextInput {
  location?: string;
  widthM?: number;
  depthM?: number;
  contextType:
    | "dense-urban-infill"
    | "narrow-plot"
    | "courtyard-site"
    | "suburban-plot"
    | "rural-setting"
    | "leftover-urban-space";
  climateZone?: string;
  sunOrientation?: string;
  prevailingWind?: string;
  roadAccess?: string;
  existingVegetation?: string;
  surroundingBuildings?: string;
  noiseAndPrivacyNotes?: string;
}

export interface SiteAnalysisResult {
  hasMeasuredDimensions: boolean;
  needsHypotheticalConfirmation: boolean;
  contextType: SiteContextInput["contextType"];
  solarExposure: string;
  naturalVentilation: string;
  daylightAndShading: string;
  privacyAndAccess: string;
  microclimateNotes: string[];
  missingData: string[];
}

export interface SpaceAreaEntry {
  roomId: string;
  name: string;
  floor: number;
  widthM: number;
  depthM: number;
  areaSqM: number;
}

export interface CompactSpaceProgramEvaluation {
  targetAreaSqM: number;
  grossFloorAreaSqM: number;
  netUsableAreaSqM: number;
  excludedOutdoorAreaSqM: number;
  circulationRatio: number;
  areaDeltaSqM: number;
  spaces: SpaceAreaEntry[];
  clearancesAndConflicts: string[];
  jurisdictionDisclaimer: string;
}

export interface MaterialComparisonEntry {
  name: string;
  sourceInfo: string;
  applications: string[];
  environmentalConsiderations: string;
  maintenanceConsiderations: string;
  constructionImplications: string;
}

export interface EnvironmentalEvaluation {
  evidenceType: "rule-based-analysis";
  climateScenario: string;
  climateAssumed: boolean;
  orientationAssessment: string;
  daylightAndShadingScore: number;
  crossVentilationScore: number;
  materialSustainabilityNotes: string[];
  disassemblyAndWasteNotes: string[];
  materialsCompared: MaterialComparisonEntry[];
  recommendations: string[];
}

export interface StructuralFeasibilityReport {
  disclaimer: string;
  foundationConcept: string;
  structuralSystem: string;
  envelopeStrategy: string;
  prefabAndDisassembly: string;
  flaggedIssues: string[];
  requiresLicensedEngineerReview: string[];
}

export interface CategoryEvaluation {
  categoryId: IfaCategoryId;
  code: "A" | "B" | "C" | "D" | "E" | "F";
  title: string;
  score: number;
  evidence: string[];
  strengths: string[];
  weaknesses: string[];
  missingResponses: string[];
  recommendations: string[];
}

export interface CompetitionScorecard {
  competitionName: string;
  overallReadinessScore: number;
  categories: CategoryEvaluation[];
  summary: string;
}

export interface BoardPanel {
  id: string;
  label: string;
  kind: "render" | "drawing" | "diagram" | "detail";
  sourceViewName?: string;
  png?: Buffer;
  svg?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  caption?: string;
}

export interface PresentationBoardInput {
  boardNumber: 1 | 2 | 3 | 4;
  title: string;
  subtitle: string;
  orientation: "landscape" | "portrait";
  widthPx?: number;
  heightPx?: number;
  sections: Array<{ heading: string; body: string }>;
  imageBuffers?: Array<{ label: string; png: Buffer }>;
  panels?: BoardPanel[];
  accentHex?: string;
}

export interface RenderedPresentationBoard {
  boardNumber: 1 | 2 | 3 | 4;
  title: string;
  format: "jpeg";
  widthPx: number;
  heightPx: number;
  jpeg: Buffer;
  byteLength: number;
  sha256: string;
  svgSource: string;
  panelLabels: string[];
  sourceViewNames: string[];
}

export interface BoardVisualQualityReport {
  passed: boolean;
  checks: Array<{ id: string; label: string; passed: boolean; detail: string }>;
  duplicateBoardNumbers: number[];
  duplicateTitles: string[];
  duplicateHashes: string[];
  duplicateSourceViews: string[];
  missingCategories: string[];
  defects: string[];
}

export interface SubmissionValidationReport {
  readyForSubmission: boolean;
  checks: Array<{ id: string; label: string; passed: boolean; detail: string }>;
  anonymityViolations: string[];
  aiToolsDisclosed: string[];
  blockers: string[];
}
