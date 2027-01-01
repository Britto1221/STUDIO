export type ReasoningEffortLevel = "low" | "medium" | "high" | "xhigh";

export const REASONING_EFFORT_LABELS: Record<ReasoningEffortLevel, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra High",
};

export type ModelGroupCategory = "architectural" | "multimodal" | "general";

export interface OpenRouterModelCapabilities {
  imageInput: boolean;
  fileInput: boolean;
  videoInput: boolean;
  reasoning: boolean;
  jsonMode: boolean;
  structuredOutputs: boolean;
  tools: boolean;
  streaming: boolean;
}

export interface OpenRouterModelPricing {
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
  pricingSource?: "openrouter-catalog" | "free-tier";
}

export interface OpenRouterReasoningConfig {
  parameter: "effort" | "max_tokens";
  supportsEffort: boolean;
  supportsMaxTokens: boolean;
}

export interface OpenRouterModelEntry {
  internalId?: string;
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
    | "Particle-1"
    | "Gemini Helium"
    | "MiniMax M4"
    | "Kimi K3.1 Pro"
    | "Muse Spark 1.3"
    | "Qwen4 Max"
    | "GLM 5.4";
  openrouterModelId: string | null;
  provider: "OpenRouter";
  category?: ModelGroupCategory;
  studioRole?: string;
  description?: string;
  enabled: boolean;
  availability?: "available" | "preview";
  supportedEfforts: readonly ReasoningEffortLevel[];
  defaultEffort: ReasoningEffortLevel;
  supportsTools: boolean;
  contextWindow?: number;
  maxOutputTokens?: number;
  pricing?: OpenRouterModelPricing;
  capabilities?: OpenRouterModelCapabilities;
  reasoningConfig?: OpenRouterReasoningConfig;
}

export const OPENROUTER_MODEL_REGISTRY: readonly OpenRouterModelEntry[] = [
  {
    internalId: "luna-6",
    displayName: "Luna 6",
    openrouterModelId: null,
    provider: "OpenRouter",
    category: "architectural",
    description: "Architectural design and reasoning",
    enabled: true,
    availability: "preview",
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
  },
  {
    internalId: "sol-6.2",
    displayName: "Sol 6.2",
    openrouterModelId: null,
    provider: "OpenRouter",
    category: "architectural",
    description: "Balanced engineering and synthesis",
    enabled: true,
    availability: "preview",
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
  },
  {
    internalId: "sonnet-5.6",
    displayName: "Sonnet 5.6",
    openrouterModelId: null,
    provider: "OpenRouter",
    category: "architectural",
    description: "Efficient for simpler and general tasks",
    enabled: true,
    availability: "preview",
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
  },
  {
    internalId: "opus-5.6",
    displayName: "Opus 5.6",
    openrouterModelId: null,
    provider: "OpenRouter",
    category: "architectural",
    description: "Complex work and everyday tasks",
    enabled: true,
    availability: "preview",
    supportedEfforts: ["low"],
    defaultEffort: "low",
    supportsTools: true,
  },
  {
    internalId: "haiku-5.6",
    displayName: "Haiku 5.6",
    openrouterModelId: null,
    provider: "OpenRouter",
    category: "general",
    description: "Fast responses",
    enabled: true,
    availability: "preview",
    supportedEfforts: ["low", "medium"],
    defaultEffort: "low",
    supportsTools: true,
  },
  {
    internalId: "nemotron-3-ultra",
    displayName: "Nemotron 3 Ultra",
    openrouterModelId: "nvidia/nemotron-3-ultra-550b-a55b:free",
    provider: "OpenRouter",
    category: "general",
    studioRole: "Deep reasoning and orchestration",
    enabled: true,
    availability: "available",
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "high",
    supportsTools: true,
    pricing: { inputPerMillionUsd: 0, outputPerMillionUsd: 0, pricingSource: "free-tier" },
    capabilities: {
      imageInput: false,
      fileInput: false,
      videoInput: false,
      reasoning: true,
      jsonMode: true,
      structuredOutputs: true,
      tools: true,
      streaming: true,
    },
  },
  {
    internalId: "glm-5.3",
    displayName: "GLM 5.3",
    openrouterModelId: "z-ai/glm-5.3:free",
    provider: "OpenRouter",
    category: "general",
    studioRole: "Coding and engineering",
    enabled: true,
    availability: "available",
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
    pricing: { inputPerMillionUsd: 0, outputPerMillionUsd: 0, pricingSource: "free-tier" },
    capabilities: {
      imageInput: false,
      fileInput: false,
      videoInput: false,
      reasoning: true,
      jsonMode: true,
      structuredOutputs: true,
      tools: true,
      streaming: true,
    },
  },
  {
    internalId: "intellect-4",
    displayName: "INTELLECT-4",
    openrouterModelId: "prime-intellect/intellect-4:free",
    provider: "OpenRouter",
    category: "general",
    studioRole: "Autonomous agents",
    enabled: true,
    availability: "available",
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
    pricing: { inputPerMillionUsd: 0, outputPerMillionUsd: 0, pricingSource: "free-tier" },
    capabilities: {
      imageInput: false,
      fileInput: false,
      videoInput: false,
      reasoning: true,
      jsonMode: true,
      structuredOutputs: true,
      tools: true,
      streaming: true,
    },
  },
  {
    internalId: "nemotron-3.5-super-vl",
    displayName: "Nemotron 3.5 Super VL",
    openrouterModelId: "nvidia/nemotron-3.5-super-vl:free",
    provider: "OpenRouter",
    category: "multimodal",
    studioRole: "Visual and multimodal intelligence",
    enabled: true,
    availability: "available",
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
    pricing: { inputPerMillionUsd: 0, outputPerMillionUsd: 0, pricingSource: "free-tier" },
    capabilities: {
      imageInput: true,
      fileInput: false,
      videoInput: false,
      reasoning: true,
      jsonMode: true,
      structuredOutputs: true,
      tools: true,
      streaming: true,
    },
  },
  {
    internalId: "particle-1",
    displayName: "Particle-1",
    openrouterModelId: "particle-ai/particle-1:free",
    provider: "OpenRouter",
    category: "general",
    studioRole: "Codebase modifications and execution",
    enabled: true,
    availability: "available",
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
    pricing: { inputPerMillionUsd: 0, outputPerMillionUsd: 0, pricingSource: "free-tier" },
    capabilities: {
      imageInput: true,
      fileInput: false,
      videoInput: false,
      reasoning: true,
      jsonMode: true,
      structuredOutputs: true,
      tools: true,
      streaming: true,
    },
  },
  {
    internalId: "gemini-helium",
    displayName: "Gemini Helium",
    openrouterModelId: "google/gemini-helium",
    provider: "OpenRouter",
    category: "multimodal",
    studioRole: "Multimodal architectural understanding & 3D scene planning",
    description: "Multimodal vision, document & architectural reasoning",
    enabled: true,
    availability: "available",
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
    contextWindow: 1048576,
    maxOutputTokens: 65536,
    pricing: { inputPerMillionUsd: 1.5, outputPerMillionUsd: 7.5 },
    capabilities: {
      imageInput: true,
      fileInput: true,
      videoInput: true,
      reasoning: true,
      jsonMode: true,
      structuredOutputs: true,
      tools: true,
      streaming: true,
    },
  },
  {
    internalId: "minimax-m4",
    displayName: "MiniMax M4",
    openrouterModelId: "minimax/minimax-m4",
    provider: "OpenRouter",
    category: "multimodal",
    studioRole: "High-context multimodal synthesis & 3D specification",
    description: "Long-context multimodal reasoning and structured output",
    enabled: true,
    availability: "available",
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
    contextWindow: 1048576,
    maxOutputTokens: 524288,
    pricing: { inputPerMillionUsd: 0.8, outputPerMillionUsd: 3.1 },
    capabilities: {
      imageInput: true,
      fileInput: false,
      videoInput: true,
      reasoning: true,
      jsonMode: true,
      structuredOutputs: true,
      tools: true,
      streaming: true,
    },
  },
  {
    internalId: "kimi-k3.1-pro",
    displayName: "Kimi K3.1 Pro",
    openrouterModelId: "moonshotai/kimi-k3.1-pro",
    provider: "OpenRouter",
    category: "architectural",
    studioRole: "Spatial planning, geometry specification & tool calling",
    description: "Deep spatial reasoning and structured geometry planning",
    enabled: true,
    availability: "available",
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
    contextWindow: 1048576,
    maxOutputTokens: 943718,
    pricing: { inputPerMillionUsd: 0.3, outputPerMillionUsd: 8.0 },
    capabilities: {
      imageInput: true,
      fileInput: false,
      videoInput: true,
      reasoning: true,
      jsonMode: true,
      structuredOutputs: true,
      tools: true,
      streaming: true,
    },
  },
  {
    internalId: "muse-spark-1.3",
    displayName: "Muse Spark 1.3",
    openrouterModelId: "meta/muse-spark-1.3",
    provider: "OpenRouter",
    category: "multimodal",
    studioRole: "Multimodal visual critique & document analysis",
    description: "Multimodal image, video & document understanding",
    enabled: true,
    availability: "available",
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
    contextWindow: 1048576,
    maxOutputTokens: 943718,
    pricing: { inputPerMillionUsd: 1.25, outputPerMillionUsd: 4.25 },
    capabilities: {
      imageInput: true,
      fileInput: true,
      videoInput: true,
      reasoning: true,
      jsonMode: true,
      structuredOutputs: true,
      tools: true,
      streaming: true,
    },
  },
  {
    internalId: "qwen4-max",
    displayName: "Qwen4 Max",
    openrouterModelId: "qwen/qwen4-max",
    provider: "OpenRouter",
    category: "architectural",
    studioRole: "Architectural engineering & structured JSON generation",
    description: "Precision engineering, vision & JSON schema output",
    enabled: true,
    availability: "available",
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
    contextWindow: 1000000,
    maxOutputTokens: 131072,
    pricing: { inputPerMillionUsd: 1.425, outputPerMillionUsd: 4.275 },
    capabilities: {
      imageInput: true,
      fileInput: false,
      videoInput: true,
      reasoning: true,
      jsonMode: true,
      structuredOutputs: true,
      tools: true,
      streaming: true,
    },
  },
  {
    internalId: "glm-5.4",
    displayName: "GLM 5.4",
    openrouterModelId: "z-ai/glm-5.4",
    provider: "OpenRouter",
    category: "general",
    studioRole: "Structured reasoning, tool orchestration & refinement",
    description: "Advanced reasoning, strict tool schemas & vision",
    enabled: true,
    availability: "available",
    supportedEfforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsTools: true,
    contextWindow: 1048576,
    maxOutputTokens: 943718,
    pricing: { inputPerMillionUsd: 1.4, outputPerMillionUsd: 4.4 },
    capabilities: {
      imageInput: true,
      fileInput: false,
      videoInput: true,
      reasoning: true,
      jsonMode: true,
      structuredOutputs: true,
      tools: true,
      streaming: true,
    },
  },
] as const;

export function getCanonicalModelKey(entry: OpenRouterModelEntry): string {
  return entry.openrouterModelId ?? entry.internalId ?? entry.displayName;
}

export interface ModelConfigurationResolution {
  ok: boolean;
  model: OpenRouterModelEntry | null;
  modelId: string;
  displayName: string;
  reasoningEffort: ReasoningEffortLevel;
  reconciled: boolean;
  reconciliationNotice: string | null;
  unavailableReason: string | null;
  requiresUserDecision: boolean;
}

/**
 * Resolves a model and its saved per-model reasoning configuration against the
 * verified OpenRouter registry. Never silently switches to a paid fallback.
 */
export function resolveModelConfiguration(
  modelIdOrName: string,
  preferences: {
    thinkingByModel?: Record<string, string> | null;
    modelName?: string | null;
    reasoningEffort?: string | null;
  } = {},
  registry: readonly OpenRouterModelEntry[] = OPENROUTER_MODEL_REGISTRY,
): ModelConfigurationResolution {
  const entry =
    registry.find(
      (m) =>
        m.displayName === modelIdOrName ||
        m.internalId === modelIdOrName ||
        (m.openrouterModelId !== null && m.openrouterModelId === modelIdOrName),
    ) ?? null;

  if (!entry) {
    return {
      ok: false,
      model: null,
      modelId: modelIdOrName,
      displayName: modelIdOrName,
      reasoningEffort: "medium",
      reconciled: false,
      reconciliationNotice: null,
      unavailableReason: `Model "${modelIdOrName}" is not in Studio's verified registry. Please select an available model.`,
      requiresUserDecision: true,
    };
  }

  if (!entry.enabled) {
    return {
      ok: false,
      model: entry,
      modelId: getCanonicalModelKey(entry),
      displayName: entry.displayName,
      reasoningEffort: entry.defaultEffort,
      reconciled: false,
      reconciliationNotice: null,
      unavailableReason: `Model "${entry.displayName}" is currently unavailable. Please choose an alternative model explicitly.`,
      requiresUserDecision: true,
    };
  }

  const canonicalKey = getCanonicalModelKey(entry);
  const map = preferences.thinkingByModel ?? {};
  const legacySaved =
    preferences.modelName === entry.displayName ||
    preferences.modelName === entry.internalId ||
    (entry.openrouterModelId !== null && preferences.modelName === entry.openrouterModelId)
      ? preferences.reasoningEffort
      : undefined;

  const candidateEffort =
    map[canonicalKey] ??
    (entry.internalId ? map[entry.internalId] : undefined) ??
    map[entry.displayName] ??
    legacySaved;

  if (!candidateEffort) {
    return {
      ok: true,
      model: entry,
      modelId: canonicalKey,
      displayName: entry.displayName,
      reasoningEffort: entry.defaultEffort,
      reconciled: false,
      reconciliationNotice: null,
      unavailableReason: null,
      requiresUserDecision: false,
    };
  }

  const check = validateReasoningEffort(entry, candidateEffort);
  if (check.ok) {
    return {
      ok: true,
      model: entry,
      modelId: canonicalKey,
      displayName: entry.displayName,
      reasoningEffort: check.effort,
      reconciled: false,
      reconciliationNotice: null,
      unavailableReason: null,
      requiresUserDecision: false,
    };
  }

  return {
    ok: true,
    model: entry,
    modelId: canonicalKey,
    displayName: entry.displayName,
    reasoningEffort: entry.defaultEffort,
    reconciled: true,
    reconciliationNotice: `Adjusted reasoning effort from "${candidateEffort}" to "${entry.defaultEffort}" for ${entry.displayName} (supported: ${entry.supportedEfforts.join(", ")}).`,
    unavailableReason: null,
    requiresUserDecision: false,
  };
}

export function resolveOpenRouterModel(nameOrId: string): OpenRouterModelEntry | null {
  return (
    OPENROUTER_MODEL_REGISTRY.find(
      (m) =>
        m.displayName === nameOrId ||
        m.internalId === nameOrId ||
        (m.openrouterModelId !== null && m.openrouterModelId === nameOrId),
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

export const OPENROUTER_FEE_MULTIPLIER = 1.16;
export const STUDIO_GST_MULTIPLIER = 1.18;

/**
 * Computes Studio billing from actual provider cost `C` when reported, or from
 * verified per-million token pricing without double-counting reasoning tokens.
 * Final user amount = C * 1.16 * 1.18.
 */
export function calculateStudioOpenRouterBilling(input: {
  providerCostUsd?: number | null;
  inputTokens?: number;
  outputTokens?: number;
  model?: OpenRouterModelEntry | null;
}): {
  providerCostUsd: number;
  openrouterFeeUsd: number;
  subtotalUsd: number;
  gstUsd: number;
  finalUserUsd: number;
} | null {
  let c = typeof input.providerCostUsd === "number" && Number.isFinite(input.providerCostUsd)
    ? input.providerCostUsd
    : null;

  if (c === null && input.model?.pricing && (input.inputTokens ?? 0) >= 0 && (input.outputTokens ?? 0) >= 0) {
    const inCost = ((input.inputTokens ?? 0) / 1_000_000) * input.model.pricing.inputPerMillionUsd;
    const outCost = ((input.outputTokens ?? 0) / 1_000_000) * input.model.pricing.outputPerMillionUsd;
    c = inCost + outCost;
  }

  if (c === null) return null;

  const openrouterFeeUsd = c * 0.16;
  const subtotalUsd = c * OPENROUTER_FEE_MULTIPLIER;
  const gstUsd = subtotalUsd * 0.18;
  const finalUserUsd = subtotalUsd * STUDIO_GST_MULTIPLIER;
  return {
    providerCostUsd: c,
    openrouterFeeUsd,
    subtotalUsd,
    gstUsd,
    finalUserUsd,
  };
}
