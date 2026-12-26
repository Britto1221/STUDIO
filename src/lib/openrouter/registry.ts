export type ReasoningEffortLevel = "low" | "medium" | "high";

export interface OpenRouterModelEntry {
  displayName:
    | "Luna 6"
    | "Sol 6.2"
    | "Sonnet 5.6"
    | "Opus 5.6"
    | "Haiku 5.6"
    | "Nemotron 3 Ultra"
    | "GLM 5.3"
    | "INTELLECT-4"
    | "Nemotron 3.5 Super VL"
    | "Particle-1";
  openrouterModelId: string | null;
  provider: "OpenRouter";
  studioRole?: string;
  enabled: boolean;
  supportedEfforts: readonly ReasoningEffortLevel[];
  defaultEffort: ReasoningEffortLevel;
  supportsTools: boolean;
}

export const OPENROUTER_MODEL_REGISTRY: readonly OpenRouterModelEntry[] = [
  {
    displayName: "Luna 6",
    openrouterModelId: null, // Unresolved: requires live OpenRouter /api/v1/models verification
    provider: "OpenRouter",
    enabled: true,
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
  },
  {
    displayName: "Sol 6.2",
    openrouterModelId: null, // Unresolved: requires live OpenRouter /api/v1/models verification
    provider: "OpenRouter",
    enabled: true,
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
  },
  {
    displayName: "Sonnet 5.6",
    openrouterModelId: null, // Unresolved: requires live OpenRouter /api/v1/models verification
    provider: "OpenRouter",
    enabled: true,
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
  },
  {
    displayName: "Opus 5.6",
    openrouterModelId: null, // Unresolved: requires live OpenRouter /api/v1/models verification
    provider: "OpenRouter",
    enabled: true,
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "high",
    supportsTools: true,
  },
  {
    displayName: "Haiku 5.6",
    openrouterModelId: null, // Unresolved: requires live OpenRouter /api/v1/models verification
    provider: "OpenRouter",
    enabled: true,
    supportedEfforts: ["low", "medium"],
    defaultEffort: "low",
    supportsTools: true,
  },
  {
    displayName: "Nemotron 3 Ultra",
    openrouterModelId: "nvidia/nemotron-3-ultra-550b-a55b:free",
    provider: "OpenRouter",
    studioRole: "Deep reasoning and orchestration",
    enabled: true,
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "high",
    supportsTools: true,
  },
  {
    displayName: "GLM 5.3",
    openrouterModelId: "z-ai/glm-5.3:free",
    provider: "OpenRouter",
    studioRole: "Coding and engineering",
    enabled: true,
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
  },
  {
    displayName: "INTELLECT-4",
    openrouterModelId: "prime-intellect/intellect-4:free",
    provider: "OpenRouter",
    studioRole: "Autonomous agents",
    enabled: true,
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
  },
  {
    displayName: "Nemotron 3.5 Super VL",
    openrouterModelId: "nvidia/nemotron-3.5-super-vl:free",
    provider: "OpenRouter",
    studioRole: "Visual and multimodal intelligence",
    enabled: true,
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
  },
  {
    displayName: "Particle-1",
    openrouterModelId: "particle-ai/particle-1:free",
    provider: "OpenRouter",
    studioRole: "Codebase modifications and execution",
    enabled: true,
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
  },
] as const;

export function resolveOpenRouterModel(nameOrId: string): OpenRouterModelEntry | null {
  return (
    OPENROUTER_MODEL_REGISTRY.find(
      (m) => m.displayName === nameOrId || (m.openrouterModelId !== null && m.openrouterModelId === nameOrId),
    ) ?? null
  );
}

export function validateReasoningEffort(
  model: OpenRouterModelEntry,
  effort?: string,
): { ok: true; effort: ReasoningEffortLevel } | { ok: false; error: string } {
  if (!effort) return { ok: true, effort: model.defaultEffort };
  if ((model.supportedEfforts as readonly string[]).includes(effort)) {
    return { ok: true, effort: effort as ReasoningEffortLevel };
  }
  return {
    ok: false,
    error: `Reasoning effort "${effort}" is not supported by ${model.displayName}. Supported: ${model.supportedEfforts.join(", ")}.`,
  };
}
