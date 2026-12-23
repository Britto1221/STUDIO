import type { InspectionReport } from "@/lib/architecture/inspect";
import type { ReferenceView } from "@/lib/geometry/camera-views";
import type { ScenePerformanceMetrics } from "@/lib/geometry/performance";
import { verifyProtectedGeometry } from "@/lib/model/protection";
import type { Geometry } from "@/lib/vision/schemas";

export const REQUIRED_INSPECTION_VIEWPOINTS: readonly ReferenceView[] = [
  "front",
  "rear",
  "left",
  "right",
  "top",
  "axonometric",
  "perspective",
] as const;

export type QualityDefectCategory = "geometric" | "visual" | "structural" | "performance";
export type QualityDefectSeverity = "critical" | "major" | "minor";

export type QualityDefect = {
  id: string;
  dimension: "accuracy" | "visual";
  category: QualityDefectCategory;
  severity: QualityDefectSeverity;
  message: string;
  elementIds: string[];
};

export type DimensionEvaluation = {
  score: number;
  approved: boolean;
  checksPassed: string[];
  defects: QualityDefect[];
};

export type DualQualityEvaluation = {
  sceneRevision: number;
  accuracy: DimensionEvaluation;
  visual: DimensionEvaluation;
  overallApproved: boolean;
  viewpointCoverage: {
    captured: ReferenceView[];
    missing: ReferenceView[];
    complete: boolean;
  };
  performanceSummary?: ScenePerformanceMetrics;
  summary: string;
};

export type EvaluationComparison = {
  accuracyDelta: number;
  visualDelta: number;
  criticalDefectsBefore: number;
  criticalDefectsAfter: number;
  majorDefectsBefore: number;
  majorDefectsAfter: number;
  improved: boolean;
  regressed: boolean;
};

const clampScore = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

/**
 * Independent two-dimension evaluation separating:
 * A. Architectural accuracy (dimensions, alignment, openings, circulation, protected geometry)
 * B. Visual quality (materials, lighting, grounding, composition, detailing, multi-view coverage)
 *
 * Approval requires BOTH dimensions to pass independently. A visually impressive model with
 * geometric errors is rejected; a geometrically valid but visually unfinished model is held back.
 */
export function evaluateArchitecturalQuality(
  geometry: Geometry,
  inspection: InspectionReport,
  options: {
    previousGeometry?: Geometry;
    allowedRemovals?: readonly string[];
    capturedViews?: readonly ReferenceView[];
    performance?: ScenePerformanceMetrics;
    requireAllViewpoints?: boolean;
    minAccuracyScore?: number;
    minVisualScore?: number;
  } = {},
): DualQualityEvaluation {
  const minAccuracy = options.minAccuracyScore ?? 80;
  const minVisual = options.minVisualScore ?? 75;

  // --- Dimension A: Architectural Accuracy ---
  let accuracyScore = 100;
  const accuracyPassed: string[] = [];
  const accuracyDefects: QualityDefect[] = [];
  const addAccDefect = (
    id: string,
    category: QualityDefectCategory,
    severity: QualityDefectSeverity,
    message: string,
    elementIds: string[] = [],
  ) => {
    accuracyDefects.push({ id, dimension: "accuracy", category, severity, message, elementIds });
    accuracyScore -= severity === "critical" ? 30 : severity === "major" ? 12 : 4;
  };

  if (inspection.ok) accuracyPassed.push("geometry_validation_clean");
  if (inspection.technicalDefectCount === 0) accuracyPassed.push("no_technical_defects");

  if (options.previousGeometry) {
    const protection = verifyProtectedGeometry(options.previousGeometry, geometry, options.allowedRemovals);
    if (protection.ok) {
      accuracyPassed.push("protected_geometry_preserved");
    } else {
      const affected = [...new Set([...protection.lostConfirmed, ...protection.modifiedVerified])];
      addAccDefect(
        "acc-protected-integrity",
        "geometric",
        "critical",
        `Protected/confirmed geometry was altered or removed (${affected.join(", ")}).`,
        affected,
      );
    }
  }

  for (const [idx, finding] of inspection.findings.entries()) {
    const isStructural = finding.category === "blocked-circulation" || finding.category === "disconnected-assembly" || finding.category === "roof-relationship";
    const isGeometric = finding.category === "invalid-geometry" || finding.category === "wall-junction" || finding.category === "opening-host" || finding.category === "inconsistent-levels" || finding.category === "unintended-intersection" || finding.category === "unintended-repetition" || finding.category === "reference-deviation";
    if (!isStructural && !isGeometric) continue;
    const severity: QualityDefectSeverity = finding.severity === "error" ? "critical" : finding.severity === "issue" ? "major" : "minor";
    addAccDefect(`acc-${idx}`, isStructural ? "structural" : "geometric", severity, finding.message, finding.elementIds);
  }

  if (inspection.spatial) {
    const unfulfilled = inspection.spatial.spaces.filter((s) => s.missing.length > 0);
    if (unfulfilled.length === 0) {
      accuracyPassed.push("spatial_program_fulfilled");
    } else {
      for (const space of unfulfilled.slice(0, 6)) {
        addAccDefect(
          `acc-space-${space.id}`,
          "structural",
          "major",
          `Space "${space.name}" is missing: ${space.missing.slice(0, 3).join(", ")}.`,
          [space.roomId ?? space.siteAreaId ?? space.id],
        );
      }
    }
  }

  if (geometry.walls.length > 0 && geometry.openings.length > 0) accuracyPassed.push("openings_present");
  if ((geometry.levels?.length ?? 1) === inspection.dimensions.storeys) accuracyPassed.push("storey_count_consistent");

  const finalAccuracy = clampScore(accuracyScore);
  const accuracyApproved =
    finalAccuracy >= minAccuracy &&
    !accuracyDefects.some((d) => d.severity === "critical");

  // --- Dimension B: Visual Quality ---
  let visualScore = 100;
  const visualPassed: string[] = [];
  const visualDefects: QualityDefect[] = [];
  const addVisDefect = (
    id: string,
    category: QualityDefectCategory,
    severity: QualityDefectSeverity,
    message: string,
    elementIds: string[] = [],
  ) => {
    visualDefects.push({ id, dimension: "visual", category, severity, message, elementIds });
    visualScore -= severity === "critical" ? 25 : severity === "major" ? 10 : 5;
  };

  const dq = inspection.designQuality;
  if (dq.materialTransitions === "layered") {
    visualPassed.push("layered_materials");
  } else {
    addVisDefect("vis-materials-uniform", "visual", "minor", "Material palette is uniform; consider layering primary, secondary, and trim finishes.");
  }

  if (dq.facadeDepth === "developed" || dq.intentionalSimplicity) {
    visualPassed.push("facade_depth_appropriate");
  } else {
    addVisDefect("vis-facade-flat", "visual", "major", "Façade articulation is flat; consider reveals, fins, shading, or cornice hierarchy.");
  }

  if (dq.entranceComposition === "articulated") {
    visualPassed.push("entrance_articulated");
  } else if (dq.entranceComposition === "missing") {
    addVisDefect("vis-entrance-missing", "visual", "major", "No clear entrance composition detected.");
  } else {
    addVisDefect("vis-entrance-basic", "visual", "minor", "Entrance composition is basic; consider canopy, threshold, or porch framing.");
  }

  if (dq.roofArticulation === "articulated" || dq.intentionalSimplicity) {
    visualPassed.push("roof_articulated");
  } else if (dq.roofArticulation === "missing") {
    addVisDefect("vis-roof-missing", "visual", "major", "No roof articulation or surface detected.");
  } else {
    addVisDefect("vis-roof-flat", "visual", "minor", "Roof is an unarticulated flat slab; verify parapet, drainage, or overhang detailing.");
  }

  if (dq.siteAndLandscape === "integrated") {
    visualPassed.push("site_landscape_integrated");
  } else {
    addVisDefect("vis-site-minimal", "visual", "minor", "Site and landscape context is minimal.");
  }

  if (dq.massingHierarchy === "articulated" || dq.intentionalSimplicity) {
    visualPassed.push("massing_hierarchy_clear");
  } else {
    addVisDefect("vis-massing-single", "visual", "minor", "Single unarticulated volume without secondary massing or courtyard relief.");
  }

  if (geometry.sceneSettings?.lightingPreset) {
    visualPassed.push("lighting_preset_configured");
  }
  if (geometry.sceneSettings?.cameraComposition || geometry.sceneSettings?.preferredView) {
    visualPassed.push("camera_composition_configured");
  }

  // Multi-viewpoint coverage check
  const capturedSet = new Set<ReferenceView>(options.capturedViews ?? []);
  const captured = REQUIRED_INSPECTION_VIEWPOINTS.filter((v) => capturedSet.has(v));
  const missing = REQUIRED_INSPECTION_VIEWPOINTS.filter((v) => !capturedSet.has(v));
  if (missing.length === 0) {
    visualPassed.push("all_inspection_viewpoints_captured");
  } else if (options.requireAllViewpoints) {
    addVisDefect(
      "vis-missing-viewpoints",
      "visual",
      "major",
      `Missing required inspection viewpoints: ${missing.join(", ")}.`,
    );
  }

  // Optional performance check
  if (options.performance) {
    if (options.performance.warnings.length === 0) {
      visualPassed.push("performance_within_budget");
    } else {
      for (const [i, warning] of options.performance.warnings.entries()) {
        addVisDefect(`perf-${i}`, "performance", "minor", warning);
      }
    }
  }

  const finalVisual = clampScore(visualScore);
  const visualApproved =
    finalVisual >= minVisual &&
    !visualDefects.some((d) => d.severity === "critical");

  const overallApproved = accuracyApproved && visualApproved;
  const summary = overallApproved
    ? `Approved: accuracy ${finalAccuracy}/100, visual ${finalVisual}/100.`
    : !accuracyApproved && !visualApproved
      ? `Rejected: accuracy (${finalAccuracy}/100) and visual (${finalVisual}/100) both require remediation.`
      : !accuracyApproved
        ? `Rejected for architectural accuracy (${finalAccuracy}/100) despite visual score (${finalVisual}/100).`
        : `Held back for visual quality (${finalVisual}/100); architectural accuracy passed (${finalAccuracy}/100).`;

  return {
    sceneRevision: geometry.revision ?? 0,
    accuracy: { score: finalAccuracy, approved: accuracyApproved, checksPassed: accuracyPassed, defects: accuracyDefects },
    visual: { score: finalVisual, approved: visualApproved, checksPassed: visualPassed, defects: visualDefects },
    overallApproved,
    viewpointCoverage: { captured, missing, complete: missing.length === 0 },
    ...(options.performance ? { performanceSummary: options.performance } : {}),
    summary,
  };
}

/** Compares two evaluation snapshots to objectively confirm whether a targeted correction improved quality. */
export function compareQualityEvaluations(
  before: DualQualityEvaluation,
  after: DualQualityEvaluation,
): EvaluationComparison {
  const count = (evalObj: DualQualityEvaluation, sev: QualityDefectSeverity) =>
    [...evalObj.accuracy.defects, ...evalObj.visual.defects].filter((d) => d.severity === sev).length;

  const criticalBefore = count(before, "critical");
  const criticalAfter = count(after, "critical");
  const majorBefore = count(before, "major");
  const majorAfter = count(after, "major");
  const accuracyDelta = after.accuracy.score - before.accuracy.score;
  const visualDelta = after.visual.score - before.visual.score;
  const regressed = criticalAfter > criticalBefore || accuracyDelta < 0;
  const improved = !regressed && (
    criticalAfter < criticalBefore ||
    majorAfter < majorBefore ||
    accuracyDelta > 0 ||
    visualDelta > 0
  );

  return {
    accuracyDelta,
    visualDelta,
    criticalDefectsBefore: criticalBefore,
    criticalDefectsAfter: criticalAfter,
    majorDefectsBefore: majorBefore,
    majorDefectsAfter: majorAfter,
    improved,
    regressed,
  };
}
