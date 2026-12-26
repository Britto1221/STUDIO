import {
  IDENTITY_TRANSFORM,
  SCENE_COORDINATE_SYSTEM,
  SCENE_COORDINATE_UNITS,
  SceneManifest,
  type SceneAssetNode,
} from "@/lib/scene/manifest";
import { invokeClaudeJson } from "@/lib/claude/adapter";
import { DEFAULT_CLAUDE_CONFIG, type ClaudeModelId, type ReasoningEffort } from "@/lib/claude/registry";
import { ScenePlan } from "./scene-plan";
import { type SceneQualityReport } from "./quality-evaluator";

export async function planSceneWithClaude(input: {
  prompt: string;
  modelId?: ClaudeModelId;
  effort?: ReasoningEffort;
  signal?: AbortSignal;
  apiKey?: string;
  fetcher?: typeof fetch;
}): Promise<ScenePlan> {
  const res = await invokeClaudeJson({
    modelId: input.modelId ?? DEFAULT_CLAUDE_CONFIG.modelId,
    effort: input.effort ?? DEFAULT_CLAUDE_CONFIG.effort,
    system: [
      "You are Studio's 3D Scene Planner.",
      "Convert the user's request into a structured ScenePlan with coherent proportions, materials, lighting, camera, and subcomponents.",
    ].join(" "),
    content: [{ type: "text", text: input.prompt }],
    schema: ScenePlan,
    signal: input.signal,
    apiKey: input.apiKey,
    fetcher: input.fetcher,
  });
  return res.data;
}

/**
 * Compiles a `ScenePlan` into a representation-aware `SceneManifest`
 * with deterministic ground-plane contact for grounded objects.
 */
export function assembleManifestFromPlan(plan: ScenePlan, manifestId = "studio-3d-scene"): SceneManifest {
  const assets: SceneAssetNode[] = plan.objects.map((obj) => {
    const [w, h, d] = obj.dimensionsMetres;
    const minY = obj.grounded ? 0 : obj.position[1];
    const maxY = minY + h;
    return {
      id: obj.id,
      category: obj.category,
      representation: obj.modelingStrategy === "glb-asset" ? "glb-mesh" : "procedural-terrain",
      transform: {
        ...IDENTITY_TRANSFORM,
        position: [obj.position[0], minY, obj.position[2]],
        rotation: { order: "XYZ", unit: "deg", euler: obj.rotationDeg },
        scale: obj.scale,
      },
      bounds: {
        world: {
          mode: "world",
          unit: SCENE_COORDINATE_UNITS,
          min: [obj.position[0] - w / 2, minY, obj.position[2] - d / 2],
          max: [obj.position[0] + w / 2, maxY, obj.position[2] + d / 2],
          size: [w, h, d],
        },
      },
      provenance: "procedural",
      exportable: obj.modelingStrategy === "glb-asset",
      assetMetadata: { name: obj.name, tags: obj.subcomponents },
      validationStatus: "valid",
      ...(obj.modelingStrategy === "glb-asset" ? { assetUri: `/assets/${obj.id}.glb` } : {}),
    };
  });

  return SceneManifest.parse({
    id: manifestId,
    version: 1,
    coordinateSystem: SCENE_COORDINATE_SYSTEM,
    units: SCENE_COORDINATE_UNITS,
    assets,
    relationships: [],
    environment: plan.environment,
    dependencies: [],
    validation: { status: "valid", issues: [] },
  });
}

export function refineManifestDefects(_plan: ScenePlan, manifest: SceneManifest, report: SceneQualityReport): SceneManifest {
  if (report.defects.length === 0) return manifest;
  const floatingIds = new Set(report.defects.filter((d) => d.criterion === "proportions" && d.objectId).map((d) => d.objectId!));
  if (floatingIds.size === 0) return manifest;

  const updatedAssets = manifest.assets.map((asset) => {
    if (!floatingIds.has(asset.id) || !asset.bounds.world) return asset;
    const h = asset.bounds.world.size[1];
    return {
      ...asset,
      transform: {
        ...asset.transform,
        position: [asset.transform.position[0], 0, asset.transform.position[2]] as [number, number, number],
      },
      bounds: {
        ...asset.bounds,
        world: {
          ...asset.bounds.world,
          min: [asset.bounds.world.min[0], 0, asset.bounds.world.min[2]] as [number, number, number],
          max: [asset.bounds.world.max[0], h, asset.bounds.world.max[2]] as [number, number, number],
        },
      },
    };
  });

  return SceneManifest.parse({ ...manifest, assets: updatedAssets });
}
