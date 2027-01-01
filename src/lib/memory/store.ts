import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isExplicitMemoryCorrection,
  isPotentialMemoryConflict,
  isSafeMemoryContent,
  isProjectSpecificContent,
  findExactMemoryDuplicate,
  MemoryCandidateSchema,
  retrieveRelevantMemories,
  extractMemoryCandidate,
  type MemoryCandidate,
  type MemoryCategory,
  type MemoryForContext,
} from "./engine";

export type StoredMemory = MemoryForContext & {
  status: "active" | "review" | "superseded";
  expiresAt: string | null;
};

export type MemoryProcessingStatus = "written" | "updated" | "duplicate" | "review" | "rejected" | "no_candidate" | "failed" | "disabled";

export type MemoryProcessingEvent = {
  id: string;
  conversation_id: string;
  message_id: string;
  status: MemoryProcessingStatus;
  created_at: string;
};

type MemoryRow = {
  id: string;
  content: string;
  category: MemoryCategory;
  importance: number;
  confidence: number;
  source_conversation_id: string;
  source_message_ids: string[];
  created_at: string;
  updated_at: string;
  last_accessed_at: string | null;
  status: StoredMemory["status"];
  expires_at: string | null;
};

const COLUMNS = "id,content,category,importance,confidence,source_conversation_id,source_message_ids,created_at,updated_at,last_accessed_at,status,expires_at";

function fromRow(row: MemoryRow): StoredMemory {
  return {
    id: row.id,
    content: row.content,
    category: row.category,
    importance: row.importance,
    confidence: row.confidence,
    sourceConversationId: row.source_conversation_id,
    sourceMessageIds: row.source_message_ids ?? [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastAccessedAt: row.last_accessed_at,
    status: row.status,
    expiresAt: row.expires_at,
  };
}

export async function memoryEnabled(supabase: SupabaseClient): Promise<boolean> {
  const { data, error } = await supabase.from("profiles").select("memory_enabled").maybeSingle();
  return !error && data?.memory_enabled === true;
}

export async function listMemories(
  supabase: SupabaseClient,
  options: { status?: StoredMemory["status"]; search?: string; limit?: number } = {},
): Promise<StoredMemory[]> {
  const limit = Math.max(1, Math.min(options.limit ?? 100, 200));
  let query = supabase.from("conversational_memories").select(COLUMNS).order("updated_at", { ascending: false }).limit(limit);
  if (options.status) query = query.eq("status", options.status);
  if (options.search?.trim()) query = query.ilike("content", `%${options.search.trim().replace(/[%_]/g, "\\$&")}%`);
  const { data, error } = await query;
  if (error || !data) return [];
  return (data as unknown as MemoryRow[]).map(fromRow);
}

export async function retrieveMemories(
  supabase: SupabaseClient,
  query: string,
): Promise<ReturnType<typeof retrieveRelevantMemories>> {
  const { data, error } = await supabase
    .from("conversational_memories")
    .select(COLUMNS)
    .eq("status", "active")
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
    .order("importance", { ascending: false })
    .limit(100);
  if (error || !data) return [];
  const ranked = retrieveRelevantMemories({ query, memories: (data as unknown as MemoryRow[]).map(fromRow) });
  const ids = ranked.map((memory) => memory.id);
  if (ids.length) {
    void supabase.from("conversational_memories").update({ last_accessed_at: new Date().toISOString() }).in("id", ids).then(() => undefined, () => undefined);
  }
  return ranked;
}

export type MemoryWriteResult =
  | { status: "written"; memoryId: string }
  | { status: "updated"; memoryId: string }
  | { status: "duplicate"; memoryId: string }
  | { status: "review"; memoryId: string }
  | { status: "disabled" }
  | { status: "rejected" }
  | { status: "failed" };

export async function validateAndStoreCandidate(
  supabase: SupabaseClient,
  input: {
    candidate: MemoryCandidate;
    sourceConversationId: string;
    sourceMessageId: string;
    userId: string;
    memoryIsEnabled: boolean;
  },
): Promise<MemoryWriteResult> {
  if (!input.memoryIsEnabled) return { status: "disabled" };
  const parsed = MemoryCandidateSchema.safeParse(input.candidate);
  if (!parsed.success || !isSafeMemoryContent(input.candidate.content) || !input.sourceConversationId || !input.sourceMessageId || !input.userId) return { status: "rejected" };
  const candidate = parsed.data;

  const { data: conversation } = await supabase
    .from("conversations")
    .select("id,user_id,project_id")
    .eq("id", input.sourceConversationId)
    .maybeSingle();
  if (!conversation || conversation.user_id !== input.userId) return { status: "rejected" };
  const { data: sourceMessage } = await supabase
    .from("chat_messages")
    .select("id,conversation_id,user_id,role,is_active_branch")
    .eq("id", input.sourceMessageId)
    .eq("conversation_id", input.sourceConversationId)
    .maybeSingle();
  if (!sourceMessage || sourceMessage.user_id !== input.userId || sourceMessage.role !== "user" || sourceMessage.is_active_branch === false) {
    return { status: "rejected" };
  }

  // A Studio project is authoritative state. Do not persist project-specific content as user memory.
  if (conversation.project_id && /\b(project|building|footprint|floor plan|geometry|scene|roof|dimensions?)\b/i.test(candidate.content)) {
    return { status: "rejected" };
  }

  const { data: existingRows, error } = await supabase
    .from("conversational_memories")
    .select(COLUMNS)
    .in("status", ["active", "review"])
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) return { status: "failed" };
  const existing = (existingRows as unknown as MemoryRow[] | null)?.map(fromRow) ?? [];
  const exact = findExactMemoryDuplicate(candidate, existing);
  if (exact) return { status: "duplicate", memoryId: exact.id };

  const relatedMemory = existing.find((memory) => isPotentialMemoryConflict(candidate, memory));
  if (relatedMemory && (candidate.correction || isExplicitMemoryCorrection(candidate.content))) {
    const { error: revisionError } = await supabase.rpc("revise_conversational_memory", {
      p_memory_id: relatedMemory.id,
      p_content: candidate.content,
      p_category: candidate.category,
      p_importance: candidate.importance,
      p_confidence: candidate.confidence,
      p_source_conversation_id: input.sourceConversationId,
      p_source_message_id: input.sourceMessageId,
    });
    return revisionError ? { status: "failed" } : { status: "updated", memoryId: relatedMemory.id };
  }

  const status = relatedMemory ? "review" : "active";
  const { data, error: insertError } = await supabase
    .from("conversational_memories")
    .insert({
      content: candidate.content,
      category: candidate.category,
      importance: candidate.importance,
      confidence: candidate.confidence,
      source_conversation_id: input.sourceConversationId,
      source_message_ids: [input.sourceMessageId],
      status,
    })
    .select("id")
    .single();
  if (insertError || !data?.id) return { status: "failed" };
  return status === "review" ? { status, memoryId: data.id } : { status: "written", memoryId: data.id };
}

export async function editMemory(
  supabase: SupabaseClient,
  memoryId: string,
  input: { content: string; category: MemoryCategory; importance: number; confidence: number },
): Promise<boolean> {
  const checked = MemoryCandidateSchema.safeParse({ ...input, explicit: true, correction: false });
  if (!checked.success || !isSafeMemoryContent(checked.data.content)) return false;
  const { data: existing } = await supabase.from("conversational_memories").select("source_conversation_id").eq("id", memoryId).maybeSingle();
  if (!existing) return false;
  const { data: conversation } = await supabase.from("conversations").select("project_id").eq("id", existing.source_conversation_id).maybeSingle();
  if (conversation?.project_id && /\b(project|building|footprint|floor plan|geometry|scene|roof|dimensions?)\b/i.test(checked.data.content)) return false;
  if (isProjectSpecificContent(checked.data.content)) return false;
  const { error } = await supabase.rpc("revise_conversational_memory", {
    p_memory_id: memoryId,
    p_content: checked.data.content,
    p_category: checked.data.category,
    p_importance: checked.data.importance,
    p_confidence: checked.data.confidence,
    p_source_conversation_id: null,
    p_source_message_id: null,
  });
  return !error;
}

export async function deleteMemory(supabase: SupabaseClient, memoryId: string): Promise<boolean> {
  const { error } = await supabase.from("conversational_memories").delete().eq("id", memoryId);
  return !error;
}

export async function recordMemoryProcessingStatus(
  supabase: SupabaseClient,
  input: { conversationId: string; messageId: string; status: MemoryProcessingStatus },
): Promise<void> {
  try {
    await supabase.from("conversational_memory_events").insert({
      conversation_id: input.conversationId,
      message_id: input.messageId,
      status: input.status,
    });
  } catch {
    // Status persistence is diagnostic only.
  }
}

/** Persist deterministic memory extraction before the chat request finishes. */
export async function processMemoryMessage(
  supabase: SupabaseClient,
  input: {
    text: string;
    conversationId: string;
    messageId: string;
    userId: string;
    memoryIsEnabled: boolean;
  },
): Promise<MemoryProcessingStatus> {
  let status: MemoryProcessingStatus;
  try {
    if (!input.memoryIsEnabled) {
      status = "disabled";
    } else {
      const candidate = extractMemoryCandidate(input.text);
      if (!candidate) {
        status = "no_candidate";
      } else {
        const result = await validateAndStoreCandidate(supabase, {
          candidate,
          sourceConversationId: input.conversationId,
          sourceMessageId: input.messageId,
          userId: input.userId,
          memoryIsEnabled: input.memoryIsEnabled,
        });
        status = result.status;
      }
    }
  } catch {
    status = "failed";
  }
  await recordMemoryProcessingStatus(supabase, {
    conversationId: input.conversationId,
    messageId: input.messageId,
    status,
  });
  return status;
}

export async function listMemoryProcessingEvents(supabase: SupabaseClient): Promise<MemoryProcessingEvent[]> {
  const { data, error } = await supabase
    .from("conversational_memory_events")
    .select("id,conversation_id,message_id,status,created_at")
    .order("created_at", { ascending: false })
    .limit(20);
  return error || !data ? [] : data as unknown as MemoryProcessingEvent[];
}
