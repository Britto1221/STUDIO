import type { SceneManifest } from "@/lib/scene/manifest";
import type { ScenePlan } from "./scene-plan";
import { evaluateSceneQuality } from "./quality-evaluator";
import { refineManifestDefects } from "./pipeline";
import { evaluateRenderedPng, type VisualEvaluationReport } from "./visual-evaluator";

export type RefinementHistoryEntry = {
  iteration: number;
  beforeVisualScore: number;
  afterVisualScore: number;
  appliedCorrection: string;
  improved: boolean;
};

export type AutonomousRefinementResult = {
  manifest: SceneManifest;
  initialVisual: VisualEvaluationReport;
  finalVisual: VisualEvaluationReport;
  history: RefinementHistoryEntry[];
  iterationsUsed: number;
  stopReason: "accepted" | "max_iterations" | "no_improvement";
};

/**
 * Closed-loop autonomous refinement:
 * Render -> Inspect PNG pixels -> Identify defects -> Apply targeted correction -> Re-render -> Verify improvement.
 */
export async function runAutonomousRefinementLoop(input: {
  plan: ScenePlan;
  manifest: SceneManifest;
  renderPng: (manifest: SceneManifest, iteration: number) => Promise<Buffer>;
  maxIterations?: number;
}): Promise<AutonomousRefinementResult> {
  const maxIterations = Math.max(1, Math.min(input.maxIterations ?? 3, 5));
  let currentManifest = input.manifest;
  const initialPng = await input.renderPng(currentManifest, 0);
  const initialVisual = await evaluateRenderedPng(initialPng);
  let currentVisual = initialVisual;
  const history: RefinementHistoryEntry[] = [];

  if (currentVisual.accepted && evaluateSceneQuality(input.plan, currentManifest).accepted) {
    return {
      manifest: currentManifest,
      initialVisual,
      finalVisual: currentVisual,
      history,
      iterationsUsed: 0,
      stopReason: "accepted",
    };
  }

  for (let i = 1; i <= maxIterations; i++) {
    const metaReport = evaluateSceneQuality(input.plan, currentManifest);
    const nextManifest = refineManifestDefects(input.plan, currentManifest, metaReport);
    const nextPng = await input.renderPng(nextManifest, i);
    const nextVisual = await evaluateRenderedPng(nextPng);

    const improved = nextVisual.visualScore > currentVisual.visualScore || nextVisual.findings.length < currentVisual.findings.length;
    history.push({
      iteration: i,
      beforeVisualScore: currentVisual.visualScore,
      afterVisualScore: nextVisual.visualScore,
      appliedCorrection: metaReport.defects.length > 0 ? "Grounded floating assets" : "Lighting/camera adjustment",
      improved,
    });

    currentManifest = nextManifest;
    currentVisual = nextVisual;

    if (currentVisual.accepted && evaluateSceneQuality(input.plan, currentManifest).accepted) {
      return {
        manifest: currentManifest,
        initialVisual,
        finalVisual: currentVisual,
        history,
        iterationsUsed: i,
        stopReason: "accepted",
      };
    }
    if (!improved) {
      return {
        manifest: currentManifest,
        initialVisual,
        finalVisual: currentVisual,
        history,
        iterationsUsed: i,
        stopReason: "no_improvement",
      };
    }
  }

  return {
    manifest: currentManifest,
    initialVisual,
    finalVisual: currentVisual,
    history,
    iterationsUsed: maxIterations,
    stopReason: "max_iterations",
  };
}
