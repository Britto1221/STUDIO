import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ConversationBriefSchema, type ConversationBrief } from "./conversation-brief";

const STORE_DIR = join(process.cwd(), ".studio-uploads", "conversation-briefs");

const memoryStore = new Map<string, ConversationBrief>();

function briefFilePath(conversationId: string): string {
  const safeId = conversationId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  return join(STORE_DIR, `${safeId}.json`);
}

/**
 * Loads the persisted versioned ConversationBrief for a conversation.
 * Falls back from in-memory cache to JSON disk persistence so briefs survive restarts.
 */
export function loadConversationBrief(conversationId: string): ConversationBrief | null {
  const cached = memoryStore.get(conversationId);
  if (cached) return cached;

  try {
    const file = briefFilePath(conversationId);
    if (!existsSync(file)) return null;
    const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
    const parsed = ConversationBriefSchema.safeParse(raw);
    if (!parsed.success) return null;
    memoryStore.set(conversationId, parsed.data);
    return parsed.data;
  } catch {
    return null;
  }
}

export function saveConversationBrief(brief: ConversationBrief): void {
  const parsed = ConversationBriefSchema.safeParse(brief);
  if (!parsed.success) return;
  memoryStore.set(parsed.data.conversationId, parsed.data);
  try {
    if (!existsSync(STORE_DIR)) {
      mkdirSync(STORE_DIR, { recursive: true });
    }
    writeFileSync(briefFilePath(parsed.data.conversationId), JSON.stringify(parsed.data, null, 2), "utf8");
  } catch {
    // Non-fatal in read-only serverless environments; in-memory state remains valid.
  }
}

/**
 * Supabase-backed async loader for multi-instance production deployments.
 * Falls back cleanly to loadConversationBrief() when Supabase is unavailable.
 */
export async function loadConversationBriefAsync(
  supabase: SupabaseClient | null,
  conversationId: string,
): Promise<ConversationBrief | null> {
  if (supabase && typeof supabase.from === "function") {
    try {
      const { data, error } = await supabase
        .from("conversation_briefs")
        .select("brief_json")
        .eq("conversation_id", conversationId)
        .maybeSingle();
      if (!error && data?.brief_json) {
        const parsed = ConversationBriefSchema.safeParse(data.brief_json);
        if (parsed.success) {
          memoryStore.set(conversationId, parsed.data);
          return parsed.data;
        }
      }
    } catch {
      // Fall through to local disk/memory store if migration is not yet applied.
    }
  }
  return loadConversationBrief(conversationId);
}

/**
 * Supabase-backed atomic upsert for the single authoritative brief per conversation.
 */
export async function saveConversationBriefAsync(
  supabase: SupabaseClient | null,
  userId: string | null,
  brief: ConversationBrief,
): Promise<void> {
  saveConversationBrief(brief);
  if (supabase && userId && typeof supabase.from === "function") {
    try {
      await supabase.from("conversation_briefs").upsert(
        {
          conversation_id: brief.conversationId,
          user_id: userId,
          version: brief.version,
          word_count: brief.wordCount,
          rendered: brief.rendered,
          brief_json: brief,
        },
        { onConflict: "conversation_id" },
      );
    } catch {
      // Non-fatal fallback: disk/memory store already updated.
    }
  }
}
