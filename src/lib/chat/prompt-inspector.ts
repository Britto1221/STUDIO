export interface PromptMemoryEntry {
  id: string;
  category: "profile" | "preference" | "conversational" | "project";
  source: string;
  content: string;
  relevanceScore: number;
}

export interface PromptInspectionMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
}

export interface PromptInspectionSnapshot {
  capturedAt: string;
  provider: string;
  modelId: string;
  conversationId?: string;
  cacheNamespace?: string;
  conversationSummary?: string | null;
  restoredFromSession?: boolean;
  systemPrompt: string;
  retrievedMemories: PromptMemoryEntry[];
  globalMemories?: PromptMemoryEntry[];
  conversationMemories?: PromptMemoryEntry[];
  excludedMemoryCount: number;
  conversationHistory: PromptInspectionMessage[];
  currentUserMessage: string;
  finalMessages: PromptInspectionMessage[];
  providerTransformedPayload?: Record<string, unknown>;
  usage: {
    promptTokens: number | null;
    completionTokens: number | null;
    totalTokens: number | null;
    cachedTokens: number | null;
    reasoningTokens: number | null;
  };
}

/**
 * Server-side developer authorization gate for prompt inspection.
 * Fails closed unless explicitly enabled via `STUDIO_ENABLE_PROMPT_INSPECTOR=1`.
 */
export function isPromptInspectionAuthorized(env: Record<string, string | undefined> = process.env): boolean {
  return env.STUDIO_ENABLE_PROMPT_INSPECTOR === "1";
}

/**
 * Builds an exact, secret-free pre-dispatch inspection snapshot reflecting the real
 * ordered messages array sent to the model provider. Never accepts headers or API keys.
 */
export function buildPromptInspectionSnapshot(input: {
  provider: string;
  modelId: string;
  conversationId?: string;
  cacheNamespace?: string;
  conversationSummary?: string | null;
  restoredFromSession?: boolean;
  systemPrompt: string;
  retrievedMemories: PromptMemoryEntry[];
  globalMemories?: PromptMemoryEntry[];
  conversationMemories?: PromptMemoryEntry[];
  excludedMemoryCount?: number;
  conversationHistory: PromptInspectionMessage[];
  currentUserMessage: string;
  finalMessages: PromptInspectionMessage[];
  providerTransformedPayload?: Record<string, unknown>;
  usage?: Partial<PromptInspectionSnapshot["usage"]>;
}): PromptInspectionSnapshot {
  return {
    capturedAt: new Date().toISOString(),
    provider: input.provider,
    modelId: input.modelId,
    ...(input.conversationId ? { conversationId: input.conversationId } : {}),
    ...(input.cacheNamespace ? { cacheNamespace: input.cacheNamespace } : {}),
    ...(input.conversationSummary !== undefined ? { conversationSummary: input.conversationSummary } : {}),
    ...(input.restoredFromSession !== undefined ? { restoredFromSession: input.restoredFromSession } : {}),
    systemPrompt: input.systemPrompt,
    retrievedMemories: input.retrievedMemories.map((m) => ({ ...m })),
    ...(input.globalMemories ? { globalMemories: input.globalMemories.map((m) => ({ ...m })) } : {}),
    ...(input.conversationMemories ? { conversationMemories: input.conversationMemories.map((m) => ({ ...m })) } : {}),
    excludedMemoryCount: input.excludedMemoryCount ?? 0,
    conversationHistory: input.conversationHistory.map((m) => ({ role: m.role, content: m.content })),
    currentUserMessage: input.currentUserMessage,
    finalMessages: input.finalMessages.map((m) => ({ role: m.role, content: m.content })),
    ...(input.providerTransformedPayload
      ? { providerTransformedPayload: input.providerTransformedPayload }
      : {}),
    usage: {
      promptTokens: input.usage?.promptTokens ?? null,
      completionTokens: input.usage?.completionTokens ?? null,
      totalTokens: input.usage?.totalTokens ?? null,
      cachedTokens: input.usage?.cachedTokens ?? null,
      reasoningTokens: input.usage?.reasoningTokens ?? null,
    },
  };
}
