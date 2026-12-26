import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  resolveOpenRouterModel,
  validateReasoningEffort,
  type ReasoningEffortLevel,
} from "@/lib/openrouter/registry";

export type ModelPreferenceScope = "global" | "workspace" | "conversation";

export interface ResolvedModelPreference {
  modelName: string;
  reasoningEffort: ReasoningEffortLevel;
  source: "conversation" | "workspace" | "global" | "default";
}

interface ModelPreferenceRow {
  id: string;
  scope: ModelPreferenceScope;
  project_id: string | null;
  conversation_id: string | null;
  model_name: string;
  reasoning_effort: ReasoningEffortLevel | null;
  updated_at: string;
}

const DEFAULT_MODEL_NAME = "Sonnet 5.6";

function validateRow(row: ModelPreferenceRow | null): {
  modelName: string;
  reasoningEffort: ReasoningEffortLevel;
} | null {
  if (!row) return null;
  const entry = resolveOpenRouterModel(row.model_name);
  if (!entry || !entry.enabled) return null;
  const effortCheck = validateReasoningEffort(entry, row.reasoning_effort ?? undefined);
  return {
    modelName: entry.displayName,
    reasoningEffort: effortCheck.ok ? effortCheck.effort : entry.defaultEffort,
  };
}

/**
 * Resolves the effective AI model preference from Supabase PostgreSQL using
 * strict priority: Conversation override > Workspace (project) preference >
 * Global user preference > System default ("Sonnet 5.6").
 */
export async function resolveEffectiveModelPreference(
  supabase: SupabaseClient,
  target: { conversationId?: string | null; projectId?: string | null } = {},
): Promise<ResolvedModelPreference> {
  const { data, error } = await supabase
    .from("model_preferences")
    .select("id, scope, project_id, conversation_id, model_name, reasoning_effort, updated_at")
    .order("updated_at", { ascending: false });

  if (!error && Array.isArray(data)) {
    const rows = data as ModelPreferenceRow[];
    if (target.conversationId) {
      const convoRow = rows.find(
        (r) => r.scope === "conversation" && r.conversation_id === target.conversationId,
      );
      const valid = validateRow(convoRow ?? null);
      if (valid) return { ...valid, source: "conversation" };
    }
    if (target.projectId) {
      const wsRow = rows.find(
        (r) => r.scope === "workspace" && r.project_id === target.projectId,
      );
      const valid = validateRow(wsRow ?? null);
      if (valid) return { ...valid, source: "workspace" };
    }
    const globalRow = rows.find((r) => r.scope === "global");
    const valid = validateRow(globalRow ?? null);
    if (valid) return { ...valid, source: "global" };
  }

  const fallbackEntry = resolveOpenRouterModel(DEFAULT_MODEL_NAME)!;
  return {
    modelName: fallbackEntry.displayName,
    reasoningEffort: fallbackEntry.defaultEffort,
    source: "default",
  };
}

export async function saveModelPreference(
  supabase: SupabaseClient,
  input: {
    scope: ModelPreferenceScope;
    projectId?: string | null;
    conversationId?: string | null;
    modelName: string;
    reasoningEffort?: string | null;
  },
): Promise<{ ok: true; preference: ResolvedModelPreference } | { ok: false; error: string }> {
  const entry = resolveOpenRouterModel(input.modelName);
  if (!entry || !entry.enabled) {
    return { ok: false, error: `Unsupported model: ${input.modelName}` };
  }

  const effortCheck = validateReasoningEffort(entry, input.reasoningEffort ?? undefined);
  if (!effortCheck.ok) {
    return { ok: false, error: effortCheck.error };
  }

  if (input.scope === "workspace" && !input.projectId) {
    return { ok: false, error: "projectId is required for workspace preference scope." };
  }
  if (input.scope === "conversation" && !input.conversationId) {
    return { ok: false, error: "conversationId is required for conversation preference scope." };
  }

  const projectId = input.scope === "workspace" ? (input.projectId ?? null) : null;
  const conversationId = input.scope === "conversation" ? (input.conversationId ?? null) : null;

  let existingQuery = supabase
    .from("model_preferences")
    .select("id")
    .eq("scope", input.scope);

  if (projectId) existingQuery = existingQuery.eq("project_id", projectId);
  else existingQuery = existingQuery.is("project_id", null);

  if (conversationId) existingQuery = existingQuery.eq("conversation_id", conversationId);
  else existingQuery = existingQuery.is("conversation_id", null);

  const { data: existing } = await existingQuery.maybeSingle();
  const payload = {
    scope: input.scope,
    project_id: projectId,
    conversation_id: conversationId,
    model_name: entry.displayName,
    reasoning_effort: effortCheck.effort,
    updated_at: new Date().toISOString(),
  };

  if (existing && (existing as { id?: string }).id) {
    const { error } = await supabase
      .from("model_preferences")
      .update(payload)
      .eq("id", (existing as { id: string }).id);
    if (error) {
      return { ok: false, error: "Failed to update model preference." };
    }
  } else {
    const { error } = await supabase.from("model_preferences").insert(payload);
    if (error) {
      return { ok: false, error: "Failed to save model preference." };
    }
  }

  return {
    ok: true,
    preference: {
      modelName: entry.displayName,
      reasoningEffort: effortCheck.effort,
      source: input.scope,
    },
  };
}

export async function getConversationModelPreference(
  supabase: SupabaseClient,
  conversationId: string,
  projectId?: string | null,
): Promise<string> {
  const resolved = await resolveEffectiveModelPreference(supabase, {
    conversationId,
    projectId,
  });
  return resolved.modelName;
}

export async function setConversationModelPreference(
  supabase: SupabaseClient,
  conversationId: string,
  modelName: string,
  reasoningEffort?: string | null,
): Promise<{ ok: true; preference: ResolvedModelPreference } | { ok: false; error: string }> {
  return saveModelPreference(supabase, {
    scope: "conversation",
    conversationId,
    modelName,
    reasoningEffort,
  });
}
