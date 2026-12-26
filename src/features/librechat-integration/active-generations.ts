import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

interface ActiveGenerationEntry {
  generationId: string;
  messageId?: string;
  controller: AbortController;
}

const activeGenerations = new Map<string, Map<string, ActiveGenerationEntry>>();

function makeKey(userId: string, conversationId: string): string {
  return `${userId}:${conversationId}`;
}

export interface RegisteredGeneration {
  generationId: string;
  signal: AbortSignal;
  release: () => void;
}

/**
 * Registers an AbortController for an active generation scoped strictly to
 * (userId, conversationId, generationId). Multiple or retried generations on
 * the same conversation are tracked independently so stale releases or aborts
 * cannot interfere with a newer generation.
 */
export function registerActiveGeneration(
  userId: string,
  conversationId: string,
  requestSignal?: AbortSignal,
  options?: { messageId?: string },
): RegisteredGeneration {
  const key = makeKey(userId, conversationId);
  const generationId = randomUUID();
  const controller = new AbortController();

  const onRequestAbort = () => {
    controller.abort(requestSignal?.reason ?? new Error("Client disconnected"));
  };

  if (requestSignal) {
    if (requestSignal.aborted) {
      controller.abort(requestSignal.reason ?? new Error("Client disconnected"));
    } else {
      requestSignal.addEventListener("abort", onRequestAbort, { once: true });
    }
  }

  let bucket = activeGenerations.get(key);
  if (!bucket) {
    bucket = new Map<string, ActiveGenerationEntry>();
    activeGenerations.set(key, bucket);
  }
  bucket.set(generationId, {
    generationId,
    messageId: options?.messageId,
    controller,
  });

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    if (requestSignal) {
      requestSignal.removeEventListener("abort", onRequestAbort);
    }
    const currentBucket = activeGenerations.get(key);
    if (!currentBucket) return;
    currentBucket.delete(generationId);
    if (currentBucket.size === 0) {
      activeGenerations.delete(key);
    }
  };

  return {
    generationId,
    signal: controller.signal,
    release,
  };
}

/**
 * Aborts an active generation scoped to (userId, conversationId).
 * When generationId is provided, only that exact generation is aborted (stale
 * IDs return false without affecting newer retries). When abortKey is provided,
 * matching messageId entries are preferred; otherwise active generations in the
 * user's conversation are aborted.
 */
export function abortActiveGeneration(
  userId: string,
  conversationId: string,
  options?: { generationId?: string; abortKey?: string },
): boolean {
  const key = makeKey(userId, conversationId);
  const bucket = activeGenerations.get(key);
  if (!bucket || bucket.size === 0) {
    return false;
  }

  if (options?.generationId) {
    const entry = bucket.get(options.generationId);
    if (!entry) return false;
    bucket.delete(options.generationId);
    if (bucket.size === 0) activeGenerations.delete(key);
    entry.controller.abort(new Error("Aborted by user"));
    return true;
  }

  const keyMsgId = options?.abortKey?.split(":")[1];
  if (keyMsgId) {
    for (const [genId, entry] of bucket.entries()) {
      if (entry.messageId === keyMsgId) {
        bucket.delete(genId);
        if (bucket.size === 0) activeGenerations.delete(key);
        entry.controller.abort(new Error("Aborted by user"));
        return true;
      }
    }
  }

  // Fallback: abort all active generations for this (userId, conversationId)
  const entries = Array.from(bucket.values());
  activeGenerations.delete(key);
  for (const entry of entries) {
    entry.controller.abort(new Error("Aborted by user"));
  }
  return entries.length > 0;
}

export function hasActiveGeneration(
  userId: string,
  conversationId: string,
  generationId?: string,
): boolean {
  const bucket = activeGenerations.get(makeKey(userId, conversationId));
  if (!bucket) return false;
  if (generationId) return bucket.has(generationId);
  return bucket.size > 0;
}

/**
 * Persists a cross-instance abort signal in Supabase so an /abort call handled by
 * another server instance can still terminate an in-flight stream.
 */
export async function recordCrossInstanceAbort(
  supabase: SupabaseClient | null,
  conversationId: string,
  generationId?: string,
): Promise<boolean> {
  if (!supabase || typeof supabase.rpc !== "function") return false;
  try {
    const { error } = await supabase.rpc("request_generation_abort", {
      p_conversation_id: conversationId,
      p_generation_id: generationId ?? null,
    });
    return !error;
  } catch {
    return false;
  }
}

export async function hasRemoteAbortSignal(
  supabase: SupabaseClient | null,
  userId: string,
  conversationId: string,
  sinceIso: string,
  generationId?: string,
): Promise<boolean> {
  if (!supabase || typeof supabase.from !== "function") return false;
  try {
    const { data, error } = await supabase
      .from("ai_generation_aborts")
      .select("generation_id")
      .eq("user_id", userId)
      .eq("conversation_id", conversationId)
      .gte("created_at", sinceIso)
      .limit(5);
    if (error || !Array.isArray(data) || data.length === 0) return false;
    return data.some(
      (row: { generation_id?: string | null }) =>
        !row.generation_id || !generationId || row.generation_id === generationId,
    );
  } catch {
    return false;
  }
}
