import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rpcWithTransientRetry } from "@/lib/supabase/rpc";
import type { ArtifactKind, ArtifactRow, ChatMessageRow, ChatMessageRole, ConversationRow } from "@/types/db";
import { extractLogicalArtifactId } from "./revisions";

const CONVERSATION_COLS = "id, user_id, project_id, title, summary, model_id, archived, created_at, updated_at";
const MESSAGE_COLS = "id, user_id, conversation_id, role, content, attachments, blocks, tool_calls, error_code, created_at";
const ARTIFACT_COLS =
  "id, user_id, conversation_id, message_id, project_id, kind, title, summary, version, parent_id, payload, thumbnail_url, camera_state, created_at, updated_at";

export async function listConversations(supabase: SupabaseClient, limit = 30): Promise<ConversationRow[]> {
  const { data, error } = await supabase
    .from("conversations")
    .select(CONVERSATION_COLS)
    .eq("archived", false)
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return data as ConversationRow[];
}

export async function getConversation(supabase: SupabaseClient, conversationId: string): Promise<ConversationRow | null> {
  const { data, error } = await supabase.from("conversations").select(CONVERSATION_COLS).eq("id", conversationId).maybeSingle();
  if (error) throw new Error("Could not load the conversation.");
  return data as ConversationRow | null;
}

export async function getConversationWithMessages(
  supabase: SupabaseClient,
  conversationId: string,
): Promise<{ conversation: ConversationRow | null; messages: ChatMessageRow[] }> {
  const conversation = await getConversation(supabase, conversationId).catch(() => null);
  if (!conversation) return { conversation: null, messages: [] };

  const { data: messages, error: msgErr } = await supabase
    .from("chat_messages")
    .select(MESSAGE_COLS)
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });
  if (msgErr || !messages) return { conversation: conversation as ConversationRow, messages: [] };
  return { conversation: conversation as ConversationRow, messages: messages as ChatMessageRow[] };
}

export async function createConversation(
  supabase: SupabaseClient,
  input: { title?: string; projectId?: string | null; summary?: string | null } = {},
): Promise<ConversationRow | null> {
  const { data, error } = await supabase
    .from("conversations")
    .insert({
      title: input.title?.trim().slice(0, 160) || "New conversation",
      project_id: input.projectId ?? null,
      summary: input.summary ?? null,
    })
    .select(CONVERSATION_COLS)
    .single();
  if (error || !data) return null;
  return data as ConversationRow;
}

export async function updateConversation(
  supabase: SupabaseClient,
  conversationId: string,
  patch: { title?: string; project_id?: string | null; summary?: string | null; model_id?: string | null; archived?: boolean },
): Promise<ConversationRow | null> {
  const clean: Record<string, unknown> = {};
  if (patch.title !== undefined) clean.title = patch.title.trim().slice(0, 160) || "New conversation";
  if (patch.project_id !== undefined) clean.project_id = patch.project_id;
  if (patch.summary !== undefined) clean.summary = patch.summary;
  if (patch.model_id !== undefined) clean.model_id = patch.model_id;
  if (patch.archived !== undefined) clean.archived = patch.archived;
  if (Object.keys(clean).length === 0) return null;
  const { data, error } = await supabase
    .from("conversations")
    .update(clean)
    .eq("id", conversationId)
    .select(CONVERSATION_COLS)
    .single();
  if (error || !data) return null;
  return data as ConversationRow;
}

export async function deleteConversation(supabase: SupabaseClient, conversationId: string): Promise<boolean> {
  const { error } = await supabase.from("conversations").delete().eq("id", conversationId);
  return !error;
}

export async function appendChatMessage(
  supabase: SupabaseClient,
  input: {
    conversationId: string;
    role: ChatMessageRole;
    content: string;
    attachments?: unknown[];
    blocks?: unknown[];
    toolCalls?: unknown[];
    errorCode?: string | null;
  },
): Promise<ChatMessageRow | null> {
  const { data, error } = await supabase
    .from("chat_messages")
    .insert({
      conversation_id: input.conversationId,
      role: input.role,
      content: input.content.slice(0, 40000),
      attachments: input.attachments ?? [],
      blocks: input.blocks ?? [],
      tool_calls: input.toolCalls ?? [],
      error_code: input.errorCode ?? null,
    })
    .select(MESSAGE_COLS)
    .single();
  if (error || !data) return null;
  return data as ChatMessageRow;
}

export async function listArtifacts(
  supabase: SupabaseClient,
  options: { kind?: ArtifactKind; projectId?: string | null; conversationId?: string; parentId?: string; limit?: number } = {},
): Promise<ArtifactRow[]> {
  let query = supabase.from("artifacts").select(ARTIFACT_COLS).order("updated_at", { ascending: false });
  if (options.kind) query = query.eq("kind", options.kind);
  if (options.projectId === null) query = query.is("project_id", null);
  else if (options.projectId) query = query.eq("project_id", options.projectId);
  if (options.conversationId) query = query.eq("conversation_id", options.conversationId);
  if (options.parentId) query = query.eq("parent_id", options.parentId);
  const { data, error } = await query.limit(options.limit ?? 60);
  if (error || !data) return [];
  return data as ArtifactRow[];
}

export type ArtifactWrite = {
  id?: string;
  conversationId?: string | null;
  messageId?: string | null;
  projectId?: string | null;
  kind: ArtifactKind;
  title: string;
  summary?: string;
  version?: number;
  parentId?: string | null;
  payload: Record<string, unknown>;
  thumbnailUrl?: string | null;
  cameraState?: Record<string, unknown> | null;
};

function artifactRow(input: ArtifactWrite) {
  return {
    ...(input.id ? { id: input.id } : {}),
    conversation_id: input.conversationId ?? null,
    message_id: input.messageId ?? null,
    project_id: input.projectId ?? null,
    kind: input.kind,
    title: input.title.trim().slice(0, 200) || "Untitled creation",
    summary: (input.summary ?? "").slice(0, 2000),
    version: input.version ?? 1,
    parent_id: input.parentId ?? null,
    payload: input.payload,
    thumbnail_url: input.thumbnailUrl ?? null,
    camera_state: input.cameraState ?? null,
  };
}

export async function saveArtifact(supabase: SupabaseClient, input: ArtifactWrite): Promise<ArtifactRow | null> {
  const { data, error } = await supabase
    .from("artifacts")
    .upsert(artifactRow(input), { onConflict: "id" })
    .select(ARTIFACT_COLS)
    .single();
  if (error || !data) return null;
  return data as ArtifactRow;
}

export async function saveChatArtifactReply(
  supabase: SupabaseClient,
  input: {
    conversationId: string;
    content: string;
    blocks: unknown[];
    toolCalls: unknown[];
    errorCode: string | null;
    artifact: ArtifactWrite & { id: string };
    targetArtifactId?: string;
  },
): Promise<ChatMessageRow | null> {
  let artifactToSave = input.artifact;
  if (
    artifactToSave.payload &&
    typeof artifactToSave.payload === "object" &&
    !("revisionMeta" in artifactToSave.payload)
  ) {
    const prev = input.targetArtifactId ? await getArtifact(supabase, input.targetArtifactId) : null;
    const prevMeta =
      prev?.payload && typeof prev.payload === "object" && "revisionMeta" in prev.payload
        ? (prev.payload as { revisionMeta?: { revisionNumber?: number } }).revisionMeta
        : undefined;
    const revisionMeta = prev
      ? {
          logicalArtifactId: extractLogicalArtifactId(prev.id, prev.payload),
          revisionNumber: (typeof prevMeta?.revisionNumber === "number" ? prevMeta.revisionNumber : 1) + 1,
          parentRevisionId: prev.id,
        }
      : {
          logicalArtifactId: artifactToSave.id,
          revisionNumber: 1,
          parentRevisionId: null,
        };
    artifactToSave = {
      ...artifactToSave,
      payload: { ...(artifactToSave.payload as Record<string, unknown>), revisionMeta },
    };
  }

  const { data, error } = await rpcWithTransientRetry(() => supabase.rpc("save_chat_artifact_reply", {
    p_conversation_id: input.conversationId,
    p_reply: { content: input.content.slice(0, 40000), blocks: input.blocks, tool_calls: input.toolCalls, error_code: input.errorCode },
    p_artifact: artifactRow(artifactToSave),
  }));
  return error ? null : data as ChatMessageRow | null;
}

export async function getArtifact(supabase: SupabaseClient, artifactId: string): Promise<ArtifactRow | null> {
  const { data, error } = await supabase
    .from("artifacts")
    .select(ARTIFACT_COLS)
    .eq("id", artifactId)
    .maybeSingle();
  if (error || !data) return null;
  return data as ArtifactRow;
}
