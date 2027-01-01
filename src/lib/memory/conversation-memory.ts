export type MemoryScope = "global" | "conversation";

export interface ScopedMemoryRecord {
  id: string;
  userId: string;
  scope: MemoryScope;
  conversationId: string | null;
  category: "profile" | "preference" | "fact" | "decision" | "summary" | "entity" | "task";
  content: string;
  source: string;
  updatedAt: string;
}

export interface ActiveRuntimeContext {
  userId: string;
  conversationId: string;
  cacheNamespace: string;
  retrievedCache: ScopedMemoryRecord[];
  transientSummary: string | null;
  restoredFromSession: boolean;
  openedAt: string;
}

export interface ScopedMemoryRetrievalResult {
  cacheNamespace: string;
  globalMemories: ScopedMemoryRecord[];
  conversationMemories: ScopedMemoryRecord[];
  excludedCount: number;
}

/** Cache keys always bind both userId and conversationId so caches can never cross boundaries. */
export function buildMemoryCacheKey(userId: string, conversationId: string): string {
  if (!userId.trim() || !conversationId.trim()) {
    throw new Error("Both userId and conversationId are required for a memory cache key.");
  }
  return `mem:${userId.trim()}:${conversationId.trim()}`;
}

/**
 * Strictly isolates memory retrieval across both user ownership AND conversation namespace.
 * - Global memories are shared ONLY across conversations belonging to the same userId.
 * - Conversation memories are returned ONLY when both userId AND conversationId match exactly.
 */
export function retrieveScopedMemories(input: {
  userId: string;
  conversationId: string;
  allRecords: readonly ScopedMemoryRecord[];
  deletedConversationIds?: ReadonlySet<string>;
}): ScopedMemoryRetrievalResult {
  const { userId, conversationId, allRecords, deletedConversationIds } = input;
  const cacheNamespace = buildMemoryCacheKey(userId, conversationId);
  const globalMemories: ScopedMemoryRecord[] = [];
  const conversationMemories: ScopedMemoryRecord[] = [];
  let excludedCount = 0;

  if (deletedConversationIds?.has(conversationId)) {
    return { cacheNamespace, globalMemories: [], conversationMemories: [], excludedCount: allRecords.length };
  }

  for (const record of allRecords) {
    if (record.userId !== userId) {
      excludedCount += 1;
      continue;
    }
    if (record.scope === "global") {
      globalMemories.push(record);
      continue;
    }
    if (
      record.scope === "conversation" &&
      record.conversationId === conversationId &&
      !deletedConversationIds?.has(record.conversationId)
    ) {
      conversationMemories.push(record);
      continue;
    }
    excludedCount += 1;
  }

  return { cacheNamespace, globalMemories, conversationMemories, excludedCount };
}

/** Formats strictly separated prompt blocks for the central prompt compiler. */
export function compileScopedMemoryBlocks(result: ScopedMemoryRetrievalResult): {
  globalMemoryBlock: string | null;
  conversationMemoryBlock: string | null;
} {
  const globalMemoryBlock =
    result.globalMemories.length > 0
      ? "GLOBAL MEMORY:\n" + result.globalMemories.map((m) => `- (${m.category}) ${m.content}`).join("\n")
      : null;

  const conversationMemoryBlock =
    result.conversationMemories.length > 0
      ? "CONVERSATION MEMORY:\n" +
        result.conversationMemories.map((m) => `- (${m.category}) ${m.content}`).join("\n")
      : null;

  return { globalMemoryBlock, conversationMemoryBlock };
}

/**
 * In-memory active runtime session manager backed by an isolated store interface.
 * Closing a conversation clears ONLY transient runtime cache, never persisted memories.
 * Deleting a conversation clears both runtime cache and persisted conversation records.
 */
export class ConversationMemoryRuntime {
  private readonly runtimeCache = new Map<string, ActiveRuntimeContext>();
  private readonly persisted: ScopedMemoryRecord[] = [];
  private readonly summaries = new Map<string, string>();
  private readonly deletedConversations = new Set<string>();

  saveMemory(record: ScopedMemoryRecord): void {
    if (record.scope === "conversation" && !record.conversationId) {
      throw new Error("Conversation-scoped memory requires an explicit conversationId.");
    }
    if (record.conversationId && this.deletedConversations.has(record.conversationId)) {
      throw new Error("Cannot write memory to a deleted conversation.");
    }
    this.persisted.push({ ...record });
    if (record.scope === "conversation" && record.conversationId) {
      this.runtimeCache.delete(buildMemoryCacheKey(record.userId, record.conversationId));
    } else {
      // Global change invalidates caches for that user only
      for (const [k, v] of this.runtimeCache.entries()) {
        if (v.userId === record.userId) this.runtimeCache.delete(k);
      }
    }
  }

  saveSummary(userId: string, conversationId: string, summary: string): void {
    const key = buildMemoryCacheKey(userId, conversationId);
    if (this.deletedConversations.has(conversationId)) {
      throw new Error("Cannot save summary for a deleted conversation.");
    }
    this.summaries.set(key, summary);
    const active = this.runtimeCache.get(key);
    if (active) active.transientSummary = summary;
  }

  getSummary(userId: string, conversationId: string): string | null {
    if (this.deletedConversations.has(conversationId)) return null;
    return this.summaries.get(buildMemoryCacheKey(userId, conversationId)) ?? null;
  }

  openOrRestoreConversation(userId: string, conversationId: string): ActiveRuntimeContext {
    const key = buildMemoryCacheKey(userId, conversationId);
    const existing = this.runtimeCache.get(key);
    if (existing) return existing;

    const retrieval = retrieveScopedMemories({
      userId,
      conversationId,
      allRecords: this.persisted,
      deletedConversationIds: this.deletedConversations,
    });
    const ctx: ActiveRuntimeContext = {
      userId,
      conversationId,
      cacheNamespace: key,
      retrievedCache: [...retrieval.globalMemories, ...retrieval.conversationMemories],
      transientSummary: this.getSummary(userId, conversationId),
      restoredFromSession: retrieval.conversationMemories.length > 0 || this.summaries.has(key),
      openedAt: new Date().toISOString(),
    };
    this.runtimeCache.set(key, ctx);
    return ctx;
  }

  hasActiveRuntimeCache(userId: string, conversationId: string): boolean {
    return this.runtimeCache.has(buildMemoryCacheKey(userId, conversationId));
  }

  /** Clears transient runtime cache ONLY; persisted memories & summaries remain intact. */
  closeConversation(userId: string, conversationId: string): void {
    this.runtimeCache.delete(buildMemoryCacheKey(userId, conversationId));
  }

  /** Removes both transient cache and persisted conversation-scoped memories (never global). */
  deleteConversation(userId: string, conversationId: string): void {
    const key = buildMemoryCacheKey(userId, conversationId);
    this.deletedConversations.add(conversationId);
    this.runtimeCache.delete(key);
    this.summaries.delete(key);
    for (let i = this.persisted.length - 1; i >= 0; i--) {
      const r = this.persisted[i];
      if (r.userId === userId && r.scope === "conversation" && r.conversationId === conversationId) {
        this.persisted.splice(i, 1);
      }
    }
  }

  retrieve(userId: string, conversationId: string): ScopedMemoryRetrievalResult {
    return retrieveScopedMemories({
      userId,
      conversationId,
      allRecords: this.persisted,
      deletedConversationIds: this.deletedConversations,
    });
  }
}
