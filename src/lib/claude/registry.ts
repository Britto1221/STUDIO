import { z } from "zod";
import { OPENROUTER_MODEL_REGISTRY, type OpenRouterModelEntry, type ReasoningEffortLevel } from "@/lib/openrouter/registry";

/** Compatibility names retained while the Studio UI moves to provider-neutral model config. */
export const CLAUDE_MODEL_IDS = [
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "z-ai/glm-5.3:free",
  "prime-intellect/intellect-4:free",
  "nvidia/nemotron-3.5-super-vl:free",
  "particle-ai/particle-1:free",
  "google/gemini-helium",
  "minimax/minimax-m4",
  "moonshotai/kimi-k3.1-pro",
  "meta/muse-spark-1.3",
  "qwen/qwen4-max",
  "z-ai/glm-5.4",
] as const;

export const ClaudeModelId = z.enum(CLAUDE_MODEL_IDS);
export type ClaudeModelId = z.infer<typeof ClaudeModelId>;
export const REASONING_EFFORTS = ["low", "medium", "high", "xhigh"] as const;
export const ReasoningEffort = z.enum(REASONING_EFFORTS);
export type ReasoningEffort = z.infer<typeof ReasoningEffort>;

export type ClaudeModelSpec = {
  id: ClaudeModelId;
  displayName: string;
  apiModelId: string;
  provider: "openrouter";
  available: boolean;
  description: string;
  supportedEfforts: readonly ReasoningEffort[];
  defaultEffort: ReasoningEffort;
  inputCapabilities: readonly ("text" | "image" | "tools")[];
  outputCapabilities: readonly ("text" | "structured_json" | "streaming")[];
  contextWindowTokens: number;
  maxOutputTokens: number;
  capabilities?: { reasoning: boolean; tools: boolean; imageInput: boolean };
  pricingUsdPerMillion: { input: number; output: number; cacheRead: number; cacheCreation: number; estimated: true };
};

function asSpec(model: OpenRouterModelEntry): ClaudeModelSpec {
  const id = model.openrouterModelId as ClaudeModelId;
  const efforts: readonly ReasoningEffort[] = model.capabilities?.reasoning ? model.supportedEfforts : ["low"];
  return {
    id,
    displayName: model.displayName,
    apiModelId: id,
    provider: "openrouter",
    available: model.enabled && model.availability !== "preview" && Boolean(model.openrouterModelId),
    description: model.description ?? model.studioRole ?? model.displayName,
    supportedEfforts: efforts,
    defaultEffort: model.capabilities?.reasoning ? model.defaultEffort : "low",
    inputCapabilities: ["text", ...(model.capabilities?.imageInput ? ["image" as const] : []), ...(model.capabilities?.tools ? ["tools" as const] : [])],
    outputCapabilities: ["text", ...(model.capabilities?.jsonMode ? ["structured_json" as const] : []), ...(model.capabilities?.streaming ? ["streaming" as const] : [])],
    contextWindowTokens: model.contextWindow ?? 128_000,
    maxOutputTokens: model.maxOutputTokens ?? 8_192,
    capabilities: { reasoning: Boolean(model.capabilities?.reasoning), tools: Boolean(model.capabilities?.tools), imageInput: Boolean(model.capabilities?.imageInput) },
    pricingUsdPerMillion: {
      input: model.pricing?.inputPerMillionUsd ?? 0,
      output: model.pricing?.outputPerMillionUsd ?? 0,
      cacheRead: 0,
      cacheCreation: 0,
      estimated: true,
    },
  };
}

export const CLAUDE_MODEL_REGISTRY = Object.fromEntries(
  OPENROUTER_MODEL_REGISTRY.filter((model) => model.openrouterModelId && CLAUDE_MODEL_IDS.includes(model.openrouterModelId as ClaudeModelId))
    .map((model) => [model.openrouterModelId, asSpec(model)]),
) as Record<ClaudeModelId, ClaudeModelSpec>;

export const DEFAULT_CLAUDE_CONFIG: { modelId: ClaudeModelId; effort: ReasoningEffort } = {
  modelId: "google/gemini-helium",
  effort: "medium",
};

export function listClaudeModels(): ClaudeModelSpec[] {
  return CLAUDE_MODEL_IDS.map((id) => CLAUDE_MODEL_REGISTRY[id]).filter(Boolean);
}

export function resolveClaudeModel(modelId: string): ClaudeModelSpec | null {
  const parsed = ClaudeModelId.safeParse(modelId);
  if (!parsed.success) return null;
  const spec = CLAUDE_MODEL_REGISTRY[parsed.data];
  return spec?.available ? spec : null;
}

export function validateReasoningEffort(modelId: ClaudeModelId, effort: ReasoningEffort) {
  const spec = resolveClaudeModel(modelId);
  if (!spec) return { ok: false as const, error: `Model '${modelId}' is unavailable in Studio's OpenRouter registry.` };
  const check = (spec.supportedEfforts as readonly ReasoningEffortLevel[]).includes(effort);
  if (!check) return { ok: false as const, error: `Reasoning effort '${effort}' is not supported by ${spec.displayName}. Supported: ${spec.supportedEfforts.join(", ")}.` };
  return { ok: true as const, spec, effort };
}

export function reconcileEffortOnModelSwitch(nextModelId: ClaudeModelId, currentEffort: ReasoningEffort) {
  const spec = CLAUDE_MODEL_REGISTRY[nextModelId];
  if (spec.supportedEfforts.includes(currentEffort)) return { effort: currentEffort, adjusted: false };
  return { effort: spec.defaultEffort, adjusted: true, reason: `${spec.displayName} does not support '${currentEffort}' effort; switched to '${spec.defaultEffort}'.` };
}
