export type RequirementKind =
  | "explicit"
  | "recommendation"
  | "optional"
  | "missing"
  | "assumption"
  | "conflict"
  | "unverified";

export interface ProjectRequirement {
  id: string;
  kind: RequirementKind;
  statement: string;
  sourceExcerpt?: string;
}

export type ProjectScale =
  | "object"
  | "interior"
  | "micro-building"
  | "building"
  | "complex"
  | "urban"
  | "hybrid"
  | (string & {});

export interface SpaceProgramItem {
  id: string;
  name: string;
  zone: string;
  targetAreaSqM?: number;
  minClearanceM?: number;
  floor?: number;
  privacy?: "public" | "semi-private" | "private" | "clinical" | "service" | string;
  daylightRequired?: boolean;
  adjacentTo?: string[];
}

export type DrawingDeliverableType =
  | "site-plan"
  | "floor-plan"
  | "roof-plan"
  | "section"
  | "elevation"
  | "detail"
  | "axonometric"
  | "exploded-view"
  | "diagram"
  | "schedule"
  | "structural"
  | "interior"
  | "landscape"
  | "urban"
  | "perspective";

export interface PresentationConfig {
  purpose:
    | "competition-boards"
    | "client-presentation"
    | "academic-review"
    | "technical-sheets"
    | "concept-deck"
    | "general-deliverable";
  sheetCount: number;
  format: "jpeg" | "png";
  orientation: "landscape" | "portrait";
  maxFileSizeMb?: number;
  language: string;
  anonymityRequired: boolean;
  aiDisclosureRequired: boolean;
  staticImageryOnly: boolean;
}

export interface EvaluationCriterion {
  id: string;
  title: string;
  description: string;
  weight?: number;
}

/**
 * Canonical ProjectSpecification linking user intent, briefs, spatial program,
 * constraints, deliverables, and existing Studio ScenePlan / SceneManifest / DesignRecord.
 */
export interface ProjectSpecification {
  projectId: string;
  title: string;
  userIntent: string;
  projectType: string;
  typology: string;
  scale: ProjectScale;
  isHybridOrUnknown: boolean;
  activePackIds: string[];
  site: {
    location?: string;
    contextType?: string;
    widthM?: number;
    depthM?: number;
    climateZone?: string;
    orientation?: string;
    constraints: string[];
    missingInputs: string[];
  };
  spatialProgram: SpaceProgramItem[];
  areaConstraints: {
    targetGrossAreaSqM?: number;
    targetNetAreaSqM?: number;
    excludedOutdoorNote?: string;
  };
  geometryConstraints: {
    maxHeightM?: number;
    floors?: number;
    structuralGridM?: number;
    scenePlanRef?: string;
    sceneManifestRef?: string;
    designRecordRef?: string;
  };
  structuralRequirements: string[];
  environmentalConditions: string[];
  materials: string[];
  budgetConstraints?: string;
  regulatoryConstraints: string[];
  designReferences: string[];
  deliverables: {
    drawings: DrawingDeliverableType[];
    presentation: PresentationConfig;
    evaluationCriteria: EvaluationCriterion[];
  };
  requirements: ProjectRequirement[];
  uncertainties: string[];
  assumptions: string[];
  clarificationQuestions: string[];
  provenance: {
    sourceType: "natural-language" | "brief-text" | "pdf" | "multimodal" | "hybrid";
    extractedAtIso: string;
    profileId?: string;
  };
}

export interface SpecialistCapabilityPack {
  id: string;
  name: string;
  description: string;
  matches: (text: string, specHint?: Partial<ProjectSpecification>) => boolean;
  domainTerminology: string[];
  typicalSpaces: SpaceProgramItem[];
  applicableStandards: string[];
  evaluationCriteria: EvaluationCriterion[];
  defaultDrawings: DrawingDeliverableType[];
  presentationOverride?: Partial<PresentationConfig>;
}

export interface UniversalSpacePlanResult {
  projectType: string;
  totalProgrammedAreaSqM: number;
  targetGrossAreaSqM: number | null;
  estimatedCirculationSqM: number;
  circulationRatio: number;
  spaces: Array<{
    id: string;
    name: string;
    zone: string;
    areaSqM: number;
    privacy: string;
    daylightRequired: boolean;
  }>;
  adjacencyNotes: string[];
  clearanceAndConstraintFlags: string[];
  disclaimer: string;
}

export interface UniversalEvaluationItem {
  criterionId: string;
  title: string;
  score: number | null;
  method: "rule-based-analysis" | "geometric-audit" | "checklist-verification" | "insufficient-evidence";
  evidence: string[];
  assumptions: string[];
  confidence: "high" | "medium" | "low";
  limitations: string[];
  findings: string[];
  recommendations: string[];
}

export interface UniversalEvaluationReport {
  projectTitle: string;
  typology: string;
  evaluatedCriteriaCount: number;
  compositeScore: number | null;
  items: UniversalEvaluationItem[];
  summary: string;
}
