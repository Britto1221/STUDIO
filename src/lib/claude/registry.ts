import { z } from "zod";

export const CLAUDE_MODEL_IDS = [
  "claude-opus-5-6",
  "claude-sonnet-5-6",
  "claude-haiku-5-5",
] as const;

export const ClaudeModelId = z.enum(CLAUDE_MODEL_IDS);
export type ClaudeModelId = z.infer<typeof ClaudeModelId>;

export const REASONING_EFFORTS = ["low", "medium", "high"] as const;
export const ReasoningEffort = z.enum(REASONING_EFFORTS);
export type ReasoningEffort = z.infer<typeof ReasoningEffort>;

export type ClaudeModelSpec = {
  id: ClaudeModelId;
  displayName: string;
  apiModelId: string;
  provider: "anthropic";
  available: boolean;
  description: string;
  supportedEfforts: readonly ReasoningEffort[];
  defaultEffort: ReasoningEffort;
  inputCapabilities: readonly ("text" | "image" | "tools")[];
  outputCapabilities: readonly ("text" | "structured_json" | "streaming")[];
  contextWindowTokens: number;
  maxOutputTokens: number;
  pricingUsdPerMillion: {
    input: number;
    output: number;
    cacheRead: number;
    cacheCreation: number;
    estimated: true;
  };
};

export const CLAUDE_MODEL_REGISTRY: Record<ClaudeModelId, ClaudeModelSpec> = {
  "claude-opus-5-6": {
    id: "claude-opus-5-6",
    displayName: "Claude Opus 5.6",
    apiModelId: "claude-opus-5-6",
    provider: "anthropic",
    available: true,
    description: "Complex reasoning, difficult scenes, complicated geometry planning, and advanced design decisions.",
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "low",
    inputCapabilities: ["text", "image", "tools"],
    outputCapabilities: ["text", "structured_json", "streaming"],
    contextWindowTokens: 200_000,
    maxOutputTokens: 16_384,
    pricingUsdPerMillion: {
      input: 15,
      output: 75,
      cacheRead: 1.5,
      cacheCreation: 18.75,
      estimated: true,
    },
  },
  "claude-sonnet-5-6": {
    id: "claude-sonnet-5-6",
    displayName: "Claude Sonnet 5.6",
    apiModelId: "claude-sonnet-5-6",
    provider: "anthropic",
    available: true,
    description: "Balanced reasoning, normal creation workflows, generation, and refinement.",
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    inputCapabilities: ["text", "image", "tools"],
    outputCapabilities: ["text", "structured_json", "streaming"],
    contextWindowTokens: 200_000,
    maxOutputTokens: 16_384,
    pricingUsdPerMillion: {
      input: 3,
      output: 15,
      cacheRead: 0.3,
      cacheCreation: 3.75,
      estimated: true,
    },
  },
  "claude-haiku-5-5": {
    id: "claude-haiku-5-5",
    displayName: "Claude Haiku 5.5",
    apiModelId: "claude-haiku-5-5",
    provider: "anthropic",
    available: true,
    description: "Fast, lightweight, and routine operations.",
    supportedEfforts: ["low", "medium"],
    defaultEffort: "low",
    inputCapabilities: ["text", "image", "tools"],
    outputCapabilities: ["text", "structured_json", "streaming"],
    contextWindowTokens: 200_000,
    maxOutputTokens: 8_192,
    pricingUsdPerMillion: {
      input: 0.8,
      output: 4,
      cacheRead: 0.08,
      cacheCreation: 1,
      estimated: true,
    },
  },
};

export const DEFAULT_CLAUDE_CONFIG: { modelId: ClaudeModelId; effort: ReasoningEffort } = {
  modelId: "claude-opus-5-6",
  effort: "low",
};

export function listClaudeModels(): ClaudeModelSpec[] {
  return CLAUDE_MODEL_IDS.map((id) => CLAUDE_MODEL_REGISTRY[id]);
}

export function resolveClaudeModel(modelId: string): ClaudeModelSpec | null {
  const parsed = ClaudeModelId.safeParse(modelId);
  if (!parsed.success) return null;
  const spec = CLAUDE_MODEL_REGISTRY[parsed.data];
  return spec.available ? spec : null;
}

export function validateReasoningEffort(
  modelId: ClaudeModelId,
  effort: ReasoningEffort,
): { ok: true; spec: ClaudeModelSpec; effort: ReasoningEffort } | { ok: false; error: string } {
  const spec = resolveClaudeModel(modelId);
  if (!spec) {
    return { ok: false, error: `Model '${modelId}' is not available in Studio's Claude registry.` };
  }
  if (!spec.supportedEfforts.includes(effort)) {
    return {
      ok: false,
      error: `Reasoning effort '${effort}' is not supported by ${spec.displayName}. Supported: ${spec.supportedEfforts.join(", ")}.`,
    };
  }
  return { ok: true, spec, effort };
}

export function reconcileEffortOnModelSwitch(
  nextModelId: ClaudeModelId,
  currentEffort: ReasoningEffort,
): { effort: ReasoningEffort; adjusted: boolean; reason?: string } {
  const spec = CLAUDE_MODEL_REGISTRY[nextModelId];
  if (spec.supportedEfforts.includes(currentEffort)) {
    return { effort: currentEffort, adjusted: false };
  }
  return {
    effort: spec.defaultEffort,
    adjusted: true,
    reason: `${spec.displayName} does not support '${currentEffort}' effort; switched to '${spec.defaultEffort}'.`,
  };
}
