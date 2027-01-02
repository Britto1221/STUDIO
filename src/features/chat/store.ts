import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rpcWithTransientRetry } from "@/lib/supabase/rpc";
import type {
  ArtifactKind,
  ArtifactRow,
  ChatMessageRow,
  ChatMessageRole,
  ChatMessageStatus,
  ConversationRow,
} from "@/types/db";
import { extractLogicalArtifactId } from "./revisions";

const CONVERSATION_COLS =
  "id, user_id, project_id, title, summary, model_id, active_leaf_message_id, archived, created_at, updated_at";
const MESSAGE_COLS =
  "id, user_id, conversation_id, parent_message_id, branch_id, is_active_branch, model_name, reasoning_effort, token_usage, status, role, content, attachments, blocks, tool_calls, error_code, created_at";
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

export async function listArchivedConversations(supabase: SupabaseClient, limit = 30): Promise<ConversationRow[]> {
  const { data, error } = await supabase
    .from("conversations")
    .select(CONVERSATION_COLS)
    .eq("archived", true)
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
  input: { title?: string; projectId?: string | null; summary?: string | null; modelId?: string | null } = {},
): Promise<ConversationRow | null> {
  const { data, error } = await supabase
    .from("conversations")
    .insert({
      title: input.title?.trim().slice(0, 160) || "New conversation",
      project_id: input.projectId ?? null,
      summary: input.summary ?? null,
      ...(input.modelId ? { model_id: input.modelId } : {}),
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
    parentMessageId?: string | null;
    branchId?: string | null;
    isActiveBranch?: boolean;
    modelName?: string | null;
    reasoningEffort?: "low" | "medium" | "high" | null;
    tokenUsage?: Record<string, unknown> | null;
    status?: ChatMessageStatus;
    attachments?: unknown[];
    blocks?: unknown[];
    toolCalls?: unknown[];
    errorCode?: string | null;
  },
): Promise<ChatMessageRow | null> {
  let resolvedParentId = input.parentMessageId;
  if (resolvedParentId === undefined) {
    const convo = await getConversation(supabase, input.conversationId).catch(() => null);
    resolvedParentId = convo?.active_leaf_message_id ?? null;
    if (!resolvedParentId) {
      const { data: latest } = await supabase
        .from("chat_messages")
        .select("id")
        .eq("conversation_id", input.conversationId)
        .eq("is_active_branch", true)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      resolvedParentId = (latest?.id as string | undefined) ?? null;
    }
  }

  const isActiveBranch = input.isActiveBranch ?? true;
  const { data, error } = await supabase
    .from("chat_messages")
    .insert({
      conversation_id: input.conversationId,
      parent_message_id: resolvedParentId,
      branch_id: input.branchId ?? null,
      is_active_branch: isActiveBranch,
      model_name: input.modelName ?? null,
      reasoning_effort: input.reasoningEffort ?? null,
      token_usage: input.tokenUsage ?? null,
      status: input.status ?? "completed",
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

  const row = data as ChatMessageRow;
  if (isActiveBranch) {
    await supabase
      .from("conversations")
      .update({ active_leaf_message_id: row.id })
      .eq("id", input.conversationId);
  }
  return row;
}

export async function listConversationMessagesPage(
  supabase: SupabaseClient,
  conversationId: string,
  options: { limit?: number; beforeCreatedAt?: string; activeBranchOnly?: boolean } = {},
): Promise<{ messages: ChatMessageRow[]; hasMore: boolean }> {
  const limit = Math.max(1, Math.min(200, options.limit ?? 50));
  let query = supabase
    .from("chat_messages")
    .select(MESSAGE_COLS)
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false });

  if (options.activeBranchOnly) {
    query = query.eq("is_active_branch", true);
  }
  if (options.beforeCreatedAt) {
    query = query.lt("created_at", options.beforeCreatedAt);
  }

  const { data, error } = await query.limit(limit + 1);
  if (error || !data) return { messages: [], hasMore: false };
  const rows = data as ChatMessageRow[];
  const hasMore = rows.length > limit;
  const page = (hasMore ? rows.slice(0, limit) : rows).reverse();
  return { messages: page, hasMore };
}

export async function getActiveBranchMessages(
  supabase: SupabaseClient,
  conversationId: string,
): Promise<ChatMessageRow[]> {
  const { data, error } = await supabase
    .from("chat_messages")
    .select(MESSAGE_COLS)
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });
  if (error || !data || data.length === 0) return [];
  const all = data as ChatMessageRow[];

  const convo = await getConversation(supabase, conversationId).catch(() => null);
  const byId = new Map(all.map((m) => [m.id, m]));
  const leafId =
    convo?.active_leaf_message_id && byId.has(convo.active_leaf_message_id)
      ? convo.active_leaf_message_id
      : [...all].reverse().find((m) => m.is_active_branch !== false)?.id;

  if (!leafId) return all;

  // Walk parent_message_id chain when tree links are present; include legacy unlinked roots in order.
  const chain: ChatMessageRow[] = [];
  const visited = new Set<string>();
  let cursor: ChatMessageRow | undefined = byId.get(leafId);
  while (cursor && !visited.has(cursor.id)) {
    visited.add(cursor.id);
    chain.push(cursor);
    cursor = cursor.parent_message_id ? byId.get(cursor.parent_message_id) : undefined;
  }
  chain.reverse();

  // If legacy rows had null parent_message_id across multiple messages, fall back to active rows sorted by created_at.
  if (chain.length === 1 && all.filter((m) => m.is_active_branch !== false).length > 1) {
    return all.filter((m) => m.is_active_branch !== false);
  }
  return chain;
}

export async function switchConversationBranch(
  supabase: SupabaseClient,
  conversationId: string,
  targetMessageId: string,
): Promise<ChatMessageRow[]> {
  const { data: leafId, error: rpcErr } = await rpcWithTransientRetry(() =>
    supabase.rpc("switch_conversation_branch", {
      p_conversation_id: conversationId,
      p_target_message_id: targetMessageId,
    }),
  );

  if (!rpcErr && leafId) {
    return getActiveBranchMessages(supabase, conversationId);
  }
  return [];
}

export async function editMessageAndBranch(
  supabase: SupabaseClient,
  input: {
    conversationId: string;
    originalMessageId: string;
    newContent: string;
    modelName?: string | null;
    reasoningEffort?: "low" | "medium" | "high" | null;
  },
): Promise<ChatMessageRow | null> {
  const { data: orig } = await supabase
    .from("chat_messages")
    .select(MESSAGE_COLS)
    .eq("id", input.originalMessageId)
    .eq("conversation_id", input.conversationId)
    .maybeSingle();
  if (!orig) return null;
  const original = orig as ChatMessageRow;
  if (original.role !== "user") return null;

  const branchId = randomUUID();
  const created = await appendChatMessage(supabase, {
    conversationId: input.conversationId,
    role: original.role,
    content: input.newContent,
    parentMessageId: original.parent_message_id ?? null,
    branchId,
    isActiveBranch: true,
    modelName: input.modelName ?? original.model_name ?? null,
    reasoningEffort: input.reasoningEffort ?? original.reasoning_effort ?? null,
    attachments: original.attachments,
  });
  if (!created) return null;

  await switchConversationBranch(supabase, input.conversationId, created.id);
  return created;
}

export async function regenerateFromMessage(
  supabase: SupabaseClient,
  input: {
    conversationId: string;
    assistantMessageId: string;
    newContent: string;
    modelName?: string | null;
    reasoningEffort?: "low" | "medium" | "high" | null;
    blocks?: unknown[];
    toolCalls?: unknown[];
  },
): Promise<ChatMessageRow | null> {
  const { data: orig } = await supabase
    .from("chat_messages")
    .select(MESSAGE_COLS)
    .eq("id", input.assistantMessageId)
    .eq("conversation_id", input.conversationId)
    .maybeSingle();
  if (!orig) return null;
  const original = orig as ChatMessageRow;

  const branchId = randomUUID();
  const created = await appendChatMessage(supabase, {
    conversationId: input.conversationId,
    role: "assistant",
    content: input.newContent,
    parentMessageId: original.parent_message_id ?? null,
    branchId,
    isActiveBranch: true,
    modelName: input.modelName ?? original.model_name ?? null,
    reasoningEffort: input.reasoningEffort ?? original.reasoning_effort ?? null,
    blocks: input.blocks ?? [],
    toolCalls: input.toolCalls ?? [],
  });
  if (!created) return null;

  await switchConversationBranch(supabase, input.conversationId, created.id);
  return created;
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
