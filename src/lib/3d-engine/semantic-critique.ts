import { z } from "zod";
import type { SceneManifest } from "@/lib/scene/manifest";
import { invokeClaudeJson } from "@/lib/claude/adapter";
import { DEFAULT_CLAUDE_CONFIG, type ClaudeModelId, type ReasoningEffort } from "@/lib/claude/registry";
import type { ClaudeContentBlock } from "@/lib/claude/provider";
import type { ScenePlan } from "./scene-plan";

export const SemanticCritiqueFinding = z.object({
  id: z.string().min(1).max(80),
  severity: z.enum(["error", "warning", "note"]),
  description: z.string().min(1).max(500),
  evidence: z.string().min(1).max(400),
  affectedObjectId: z.string().max(80).optional(),
  suggestedCorrection: z.string().min(1).max(400),
  confidence: z.number().min(0).max(1),
  correctionSupported: z.boolean(),
});
export type SemanticCritiqueFinding = z.infer<typeof SemanticCritiqueFinding>;

export const SemanticCritiquePayload = z.object({
  findings: z.array(SemanticCritiqueFinding).max(20),
});

export type SemanticCritiqueReport = {
  executed: boolean;
  provider: "claude" | "unavailable";
  findings: SemanticCritiqueFinding[];
  reason?: string;
};

/**
 * Sends actual rendered PNGs + ScenePlan + SceneManifest metadata to Claude
 * for semantic visual critique. Returns `executed: false` when no OpenRouter key is configured.
 */
export async function critiqueRenderedSceneWithClaude(input: {
  prompt: string;
  plan: ScenePlan;
  manifest: SceneManifest;
  renderedPngs: { view: string; dataBase64: string }[];
  modelId?: ClaudeModelId;
  effort?: ReasoningEffort;
  signal?: AbortSignal;
  apiKey?: string;
  fetcher?: typeof fetch;
}): Promise<SemanticCritiqueReport> {
  const key = (input.apiKey ?? process.env.OPENROUTER_API_KEY ?? "").trim();
  if (!key) {
    return {
      executed: false,
      provider: "unavailable",
      findings: [],
      reason: "OPENROUTER_API_KEY is not configured; semantic image critique unavailable.",
    };
  }

  const content: ClaudeContentBlock[] = [
    {
      type: "text",
      text: JSON.stringify({
        prompt: input.prompt,
        planTitle: input.plan.title,
        objectIds: input.manifest.assets.map((a) => a.id),
      }),
    },
    ...input.renderedPngs.map((img) => ({
      type: "image" as const,
      source: { type: "base64" as const, media_type: "image/png" as const, data: img.dataBase64 },
    })),
  ];

  const res = await invokeClaudeJson({
    modelId: input.modelId ?? DEFAULT_CLAUDE_CONFIG.modelId,
    effort: input.effort ?? DEFAULT_CLAUDE_CONFIG.effort,
    system: "You are Studio's semantic 3D visual critic. Inspect the rendered PNGs and return concrete, object-level findings.",
    content,
    schema: SemanticCritiquePayload,
    signal: input.signal,
    apiKey: key,
    fetcher: input.fetcher,
  });

  return {
    executed: true,
    provider: "claude",
    findings: res.data.findings,
  };
}

/**
 * Applies a targeted object-level grounding correction for a supported semantic finding
 * while preserving all unrelated assets.
 */
export function applySemanticCorrection(manifest: SceneManifest, finding: SemanticCritiqueFinding): SceneManifest {
  if (!finding.correctionSupported || !finding.affectedObjectId) return manifest;
  return {
    ...manifest,
    assets: manifest.assets.map((asset) => {
      if (asset.id !== finding.affectedObjectId || !asset.bounds.world) return asset;
      const h = asset.bounds.world.size[1];
      return {
        ...asset,
        transform: {
          ...asset.transform,
          position: [asset.transform.position[0], 0, asset.transform.position[2]],
        },
        bounds: {
          ...asset.bounds,
          world: {
            ...asset.bounds.world,
            min: [asset.bounds.world.min[0], 0, asset.bounds.world.min[2]],
            max: [asset.bounds.world.max[0], h, asset.bounds.world.max[2]],
          },
        },
      };
    }),
  };
}
