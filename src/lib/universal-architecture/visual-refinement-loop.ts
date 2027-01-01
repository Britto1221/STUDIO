import { z } from "zod";
import type {
  ArchitecturalSceneDocument,
  BespokeSceneSpec,
} from "./scene-representation";
import { validateBespokeScene, bespokeToSharedScene } from "./scene-representation";
import {
  executeGuardedVisionCritique,
  type PersistentVisionAccountingAdapter,
} from "./vision-cost-accounting";

export const InspectionViewNameSchema = z.enum([
  "front",
  "rear",
  "side",
  "aerial",
  "axonometric",
  "perspective",
]);

export type InspectionViewName = z.infer<typeof InspectionViewNameSchema>;

export interface RenderedInspectionView {
  view: InspectionViewName;
  mimeType: string;
  base64Data: string;
  width: number;
  height: number;
}

export const VisualCritiqueIssueSchema = z.object({
  issue: z.string().min(1),
  severity: z.enum(["critical", "major", "minor", "info"]),
  affectedComponent: z.string().min(1),
  visualEvidence: z.string().min(1),
  recommendedCorrection: z.string().min(1),
  confidence: z.number().min(0).max(1),
  geometricallyVerifiable: z.boolean(),
});

export type VisualCritiqueIssue = z.infer<typeof VisualCritiqueIssueSchema>;

export const StructuredVisualInspectionResultSchema = z.object({
  summary: z.string(),
  overallScore: z.number().min(0).max(100),
  briefCompliance: z.boolean(),
  issues: z.array(VisualCritiqueIssueSchema),
});

export type StructuredVisualInspectionResult = z.infer<
  typeof StructuredVisualInspectionResultSchema
>;

export interface RefinementIterationRecord {
  iteration: number;
  deterministicValid: boolean;
  inspectionStatus: "completed" | "skipped" | "failed";
  inspectionError?: string;
  criticalIssueCount: number;
  overallScore: number | null;
  modifiedComponents: string[];
  preservedComponents: number;
  viewsInspected: InspectionViewName[];
}

export interface AutonomousRefinementOptions {
  /** Hard upper bound (clamped to 1..5). */
  maxIterations?: number;
  /** Optional cumulative spending limit across all refinement iterations (USD). */
  maxJobCostUsd?: number;
  /** Optional previously spent cost when resuming an interrupted job (USD). */
  initialSpentCostUsd?: number;
  /** Optional pre-execution cost estimator invoked before each inspection call. */
  estimateNextIterationCostUsd?: (
    scene: ArchitecturalSceneDocument,
    views: RenderedInspectionView[],
    iteration: number,
  ) => number;
  /** Optional actual cost reporter invoked after each completed inspection. */
  lastIterationCostUsd?: () => number;
  /** Optional persistent PostgreSQL accounting guard; when supplied, every inspection goes through executeGuardedVisionCritique(). */
  persistentAccounting?: {
    adapter: PersistentVisionAccountingAdapter;
    jobId: string;
    modelId: string;
    /** Explicit trusted server-side authorisation flag (defaults to false). */
    authorized?: boolean;
  };
  /** Optional renderer producing actual images for the requested views. */
  renderViews?: (
    scene: ArchitecturalSceneDocument,
    views: InspectionViewName[],
    iteration: number,
  ) => Promise<RenderedInspectionView[]>;
  /** Optional multimodal vision critique callback. */
  invokeVisionCritique?: (input: {
    scene: ArchitecturalSceneDocument;
    views: RenderedInspectionView[];
    iteration: number;
  }) => Promise<unknown>;
  /** Optional targeted revision hook returning a modified bespoke spec (preserving unaffected components). */
  applyBespokeRevision?: (
    spec: BespokeSceneSpec,
    issues: VisualCritiqueIssue[],
    iteration: number,
  ) => { updated: BespokeSceneSpec; modifiedComponents: string[] };
}

export interface AutonomousRefinementResult {
  finalScene: ArchitecturalSceneDocument;
  iterationsCompleted: number;
  stopReason:
    | "converged"
    | "deterministic-invalid"
    | "inspection-unavailable"
    | "inspection-failed"
    | "no-improvement"
    | "budget-exhausted";
  inspectionPerformed: boolean;
  lastCritique: StructuredVisualInspectionResult | null;
  history: RefinementIterationRecord[];
  /** Cumulative reported spend across completed inspections (USD). */
  cumulativeCostUsd: number;
  /** Explicit separation: AI visual critique never overrides deterministic validation. */
  deterministicValidationPassed: boolean;
  disclaimers: string[];
}

/**
 * Selects appropriate inspection viewpoints based on scene strategy and typology.
 */
export function selectInspectionViews(scene: ArchitecturalSceneDocument): InspectionViewName[] {
  if (scene.strategy === "bespoke-procedural") {
    return ["front", "rear", "side", "aerial", "perspective"];
  }
  return ["front", "side", "aerial", "axonometric"];
}

/**
 * Default safe, targeted bespoke revision that scales/adjusts only explicitly flagged components
 * while preserving all unaffected components.
 */
function defaultApplyBespokeRevision(
  spec: BespokeSceneSpec,
  issues: VisualCritiqueIssue[],
): { updated: BespokeSceneSpec; modifiedComponents: string[] } {
  const clone: BespokeSceneSpec = structuredClone(spec);
  const modified: string[] = [];

  for (const issue of issues) {
    if (issue.severity !== "critical" && issue.severity !== "major") continue;
    const comp = clone.components.find(
      (c) => c.id === issue.affectedComponent || c.label.toLowerCase() === issue.affectedComponent.toLowerCase(),
    );
    if (!comp) continue;

    const rec = issue.recommendedCorrection.toLowerCase();
    if (rec.includes("height") || rec.includes("taller") || rec.includes("raise")) {
      comp.dimensions.height = Math.min(350, comp.dimensions.height * 1.12);
      modified.push(comp.id);
    } else if (rec.includes("lower") || rec.includes("shorter") || rec.includes("reduce")) {
      comp.dimensions.height = Math.max(0.2, comp.dimensions.height * 0.9);
      modified.push(comp.id);
    } else if (rec.includes("wider") || rec.includes("broaden") || rec.includes("scale")) {
      comp.dimensions.width = Math.min(350, comp.dimensions.width * 1.1);
      comp.dimensions.depth = Math.min(350, comp.dimensions.depth * 1.1);
      modified.push(comp.id);
    }
  }

  return { updated: clone, modifiedComponents: [...new Set(modified)] };
}

/**
 * Bounded autonomous visual inspection and refinement coordinator.
 * Supports both BuildingV2 and bespoke procedural scenes.
 */
export async function runAutonomousVisualRefinementLoop(
  initialScene: ArchitecturalSceneDocument,
  options: AutonomousRefinementOptions = {},
): Promise<AutonomousRefinementResult> {
  const maxIterations = Math.max(1, Math.min(5, options.maxIterations ?? 5));
  const viewsToRender = selectInspectionViews(initialScene);
  const history: RefinementIterationRecord[] = [];
  const disclaimers = [
    "Image-based visual critique evaluates composition and appearance only; it does not prove structural, engineering, or building-code compliance.",
  ];

  let currentScene = initialScene;
  let lastCritique: StructuredVisualInspectionResult | null = null;
  let previousScore = -1;
  let inspectionPerformed = false;
  let cumulativeCostUsd = options.initialSpentCostUsd ?? 0;

  for (let iteration = 1; iteration <= maxIterations; iteration++) {
    const detValid = currentScene.deterministicValid;

    // Without a renderer or vision callback, never pretend visual inspection occurred.
    if (!options.renderViews || !options.invokeVisionCritique) {
      history.push({
        iteration,
        deterministicValid: detValid,
        inspectionStatus: "skipped",
        criticalIssueCount: 0,
        overallScore: null,
        modifiedComponents: [],
        preservedComponents: currentScene.componentCount,
        viewsInspected: [],
      });
      return {
        finalScene: currentScene,
        iterationsCompleted: iteration,
        stopReason: detValid ? "inspection-unavailable" : "deterministic-invalid",
        inspectionPerformed: false,
        lastCritique: null,
        history,
        cumulativeCostUsd,
        deterministicValidationPassed: detValid,
        disclaimers,
      };
    }

    let renderedViews: RenderedInspectionView[] = [];
    try {
      renderedViews = await options.renderViews(currentScene, viewsToRender, iteration);
    } catch (err) {
      history.push({
        iteration,
        deterministicValid: detValid,
        inspectionStatus: "failed",
        inspectionError: err instanceof Error ? err.message : "View rendering failed",
        criticalIssueCount: 0,
        overallScore: null,
        modifiedComponents: [],
        preservedComponents: currentScene.componentCount,
        viewsInspected: [],
      });
      return {
        finalScene: currentScene,
        iterationsCompleted: iteration,
        stopReason: "inspection-failed",
        inspectionPerformed,
        lastCritique,
        history,
        cumulativeCostUsd,
        deterministicValidationPassed: detValid,
        disclaimers,
      };
    }

    // Check remaining cumulative job budget BEFORE invoking multimodal vision.
    if (
      typeof options.maxJobCostUsd === "number" &&
      Number.isFinite(options.maxJobCostUsd) &&
      options.estimateNextIterationCostUsd
    ) {
      const nextEst = options.estimateNextIterationCostUsd(currentScene, renderedViews, iteration);
      if (cumulativeCostUsd + nextEst > options.maxJobCostUsd) {
        history.push({
          iteration,
          deterministicValid: detValid,
          inspectionStatus: "skipped",
          inspectionError: `Cumulative job budget exceeded (spent $${cumulativeCostUsd.toFixed(5)} + est $${nextEst.toFixed(5)} > max $${options.maxJobCostUsd.toFixed(5)}).`,
          criticalIssueCount: 0,
          overallScore: null,
          modifiedComponents: [],
          preservedComponents: currentScene.componentCount,
          viewsInspected: [],
        });
        return {
          finalScene: currentScene,
          iterationsCompleted: iteration,
          stopReason: "budget-exhausted",
          inspectionPerformed,
          lastCritique,
          history,
          cumulativeCostUsd,
          deterministicValidationPassed: detValid,
          disclaimers,
        };
      }
    }

    let critique: StructuredVisualInspectionResult;
    try {
      let raw: unknown;
      if (options.persistentAccounting) {
        const estCost = options.estimateNextIterationCostUsd
          ? options.estimateNextIterationCostUsd(currentScene, renderedViews, iteration)
          : 0;
        const guarded = await executeGuardedVisionCritique({
          adapter: options.persistentAccounting.adapter,
          jobId: options.persistentAccounting.jobId,
          iteration,
          modelId: options.persistentAccounting.modelId,
          estimatedCostUsd: estCost,
          authorized: options.persistentAccounting.authorized,
          execute: async () => {
            const out = await options.invokeVisionCritique!({
              scene: currentScene,
              views: renderedViews,
              iteration,
            });
            return {
              result: out,
              confirmedCostUsd: options.lastIterationCostUsd ? options.lastIterationCostUsd() : estCost,
            };
          },
        });
        if (!guarded.executed || guarded.status === "uncertain") {
          throw new Error(guarded.reason);
        }
        raw = guarded.result;
      } else {
        raw = await options.invokeVisionCritique({
          scene: currentScene,
          views: renderedViews,
          iteration,
        });
      }
      critique = StructuredVisualInspectionResultSchema.parse(raw);
      inspectionPerformed = true;
      lastCritique = critique;
      if (options.lastIterationCostUsd) {
        cumulativeCostUsd += options.lastIterationCostUsd();
      }
    } catch (err) {
      history.push({
        iteration,
        deterministicValid: detValid,
        inspectionStatus: "failed",
        inspectionError: err instanceof Error ? err.message : "Multimodal visual critique failed",
        criticalIssueCount: 0,
        overallScore: null,
        modifiedComponents: [],
        preservedComponents: currentScene.componentCount,
        viewsInspected: renderedViews.map((v) => v.view),
      });
      return {
        finalScene: currentScene,
        iterationsCompleted: iteration,
        stopReason: "inspection-failed",
        inspectionPerformed,
        lastCritique,
        history,
        cumulativeCostUsd,
        deterministicValidationPassed: detValid,
        disclaimers,
      };
    }

    const criticalIssues = critique.issues.filter((i) => i.severity === "critical");
    const stopForNoIssues = detValid && criticalIssues.length === 0 && critique.briefCompliance;
    const stopForNoImprovement =
      iteration > 1 && previousScore >= 0 && critique.overallScore <= previousScore && criticalIssues.length > 0;

    if (stopForNoIssues) {
      history.push({
        iteration,
        deterministicValid: detValid,
        inspectionStatus: "completed",
        criticalIssueCount: 0,
        overallScore: critique.overallScore,
        modifiedComponents: [],
        preservedComponents: currentScene.componentCount,
        viewsInspected: renderedViews.map((v) => v.view),
      });
      return {
        finalScene: currentScene,
        iterationsCompleted: iteration,
        stopReason: "converged",
        inspectionPerformed,
        lastCritique: critique,
        history,
        cumulativeCostUsd,
        deterministicValidationPassed: detValid,
        disclaimers,
      };
    }

    if (stopForNoImprovement) {
      history.push({
        iteration,
        deterministicValid: detValid,
        inspectionStatus: "completed",
        criticalIssueCount: criticalIssues.length,
        overallScore: critique.overallScore,
        modifiedComponents: [],
        preservedComponents: currentScene.componentCount,
        viewsInspected: renderedViews.map((v) => v.view),
      });
      return {
        finalScene: currentScene,
        iterationsCompleted: iteration,
        stopReason: "no-improvement",
        inspectionPerformed,
        lastCritique: critique,
        history,
        cumulativeCostUsd,
        deterministicValidationPassed: detValid,
        disclaimers,
      };
    }

    previousScore = critique.overallScore;

    // Apply targeted component-preserving revisions when bespoke spec is present.
    let modifiedComponents: string[] = [];
    if (currentScene.strategy === "bespoke-procedural" && currentScene.bespokeScene) {
      const reviser = options.applyBespokeRevision ?? defaultApplyBespokeRevision;
      const rev = reviser(currentScene.bespokeScene, critique.issues, iteration);
      modifiedComponents = rev.modifiedComponents;
      const nextValidation = validateBespokeScene(rev.updated);
      currentScene = bespokeToSharedScene(rev.updated, nextValidation);
    }

    history.push({
      iteration,
      deterministicValid: currentScene.deterministicValid,
      inspectionStatus: "completed",
      criticalIssueCount: criticalIssues.length,
      overallScore: critique.overallScore,
      modifiedComponents,
      preservedComponents: Math.max(0, currentScene.componentCount - modifiedComponents.length),
      viewsInspected: renderedViews.map((v) => v.view),
    });

    if (iteration === maxIterations) {
      return {
        finalScene: currentScene,
        iterationsCompleted: iteration,
        stopReason: currentScene.deterministicValid ? "budget-exhausted" : "deterministic-invalid",
        inspectionPerformed,
        lastCritique: critique,
        history,
        cumulativeCostUsd,
        deterministicValidationPassed: currentScene.deterministicValid,
        disclaimers,
      };
    }
  }

  return {
    finalScene: currentScene,
    iterationsCompleted: history.length,
    stopReason: "budget-exhausted",
    inspectionPerformed,
    lastCritique,
    history,
    cumulativeCostUsd,
    deterministicValidationPassed: currentScene.deterministicValid,
    disclaimers,
  };
}
