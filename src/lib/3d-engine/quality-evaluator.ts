import type { SceneManifest } from "@/lib/scene/manifest";
import type { ScenePlan } from "./scene-plan";

export type QualityCriterion =
  | "requestFidelity"
  | "completeness"
  | "geometry"
  | "proportions"
  | "materials"
  | "lighting"
  | "composition"
  | "detail"
  | "consistency"
  | "stability";

export type QualityDefect = {
  criterion: QualityCriterion;
  objectId?: string;
  severity: "error" | "warning";
  message: string;
};

export type SceneQualityReport = {
  accepted: boolean;
  overallScore: number;
  scores: Record<QualityCriterion, number>;
  defects: QualityDefect[];
};

const WEIGHTS: Record<QualityCriterion, number> = {
  requestFidelity: 0.15,
  completeness: 0.15,
  geometry: 0.15,
  proportions: 0.1,
  materials: 0.1,
  lighting: 0.08,
  composition: 0.07,
  detail: 0.07,
  consistency: 0.05,
  stability: 0.08,
};

export const QUALITY_ACCEPTANCE_THRESHOLD = 0.75;

/**
 * Evaluates a `SceneManifest` against its `ScenePlan` using measurable
 * geometric, completeness, grounding, and stability criteria.
 */
export function evaluateSceneQuality(plan: ScenePlan, manifest: SceneManifest): SceneQualityReport {
  const defects: QualityDefect[] = [];
  const assetIds = new Set(manifest.assets.map((a) => a.id));

  const missingObjects = plan.objects.filter((o) => !assetIds.has(o.id));
  for (const m of missingObjects) {
    defects.push({
      criterion: "completeness",
      objectId: m.id,
      severity: "error",
      message: `Planned object '${m.name}' (${m.id}) is missing from SceneManifest.`,
    });
  }

  let invalidGeometryCount = 0;
  let floatingCount = 0;
  for (const asset of manifest.assets) {
    if (asset.validationStatus === "invalid") {
      invalidGeometryCount += 1;
      defects.push({
        criterion: "geometry",
        objectId: asset.id,
        severity: "error",
        message: `Asset '${asset.id}' failed geometry validation.`,
      });
    }
    const planned = plan.objects.find((o) => o.id === asset.id);
    if (planned?.grounded && asset.bounds.world && asset.bounds.world.min[1] > 0.05) {
      floatingCount += 1;
      defects.push({
        criterion: "proportions",
        objectId: asset.id,
        severity: "warning",
        message: `Grounded object '${asset.id}' is floating at y=${asset.bounds.world.min[1].toFixed(2)}m.`,
      });
    }
  }

  const totalPlanned = Math.max(1, plan.objects.length);
  const completeness = Math.max(0, 1 - missingObjects.length / totalPlanned);
  const geometry = manifest.assets.length > 0 ? Math.max(0, 1 - invalidGeometryCount / manifest.assets.length) : 0;
  const proportions = manifest.assets.length > 0 ? Math.max(0, 1 - floatingCount / manifest.assets.length) : 0;
  const detailCount = plan.objects.reduce((sum, o) => sum + o.subcomponents.length, 0);
  const detail = Math.min(1, 0.5 + detailCount / (totalPlanned * 4));
  const stability = manifest.validation.status === "invalid" ? 0 : 1;

  const scores: Record<QualityCriterion, number> = {
    requestFidelity: completeness,
    completeness,
    geometry,
    proportions,
    materials: plan.objects.every((o) => Boolean(o.material)) ? 1 : 0.6,
    lighting: plan.environment.lightingPreset ? 1 : 0.7,
    composition: plan.camera.preferredView ? 1 : 0.7,
    detail,
    consistency: 1,
    stability,
  };

  const overallScore = Number(
    (Object.keys(WEIGHTS) as QualityCriterion[]).reduce((acc, k) => acc + scores[k] * WEIGHTS[k], 0).toFixed(4),
  );

  const accepted =
    overallScore >= QUALITY_ACCEPTANCE_THRESHOLD &&
    geometry >= 0.8 &&
    stability >= 0.8 &&
    defects.every((d) => d.severity !== "error");

  return { accepted, overallScore, scores, defects };
}
