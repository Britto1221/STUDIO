import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getCanonicalModelKey,
  resolveModelConfiguration,
  resolveOpenRouterModel,
  validateReasoningEffort,
  type ReasoningEffortLevel,
} from "@/lib/openrouter/registry";

export type ModelPreferenceScope = "global" | "workspace" | "conversation";

export interface ResolvedModelPreference {
  modelId: string;
  modelName: string;
  reasoningEffort: ReasoningEffortLevel;
  thinkingByModel: Record<string, ReasoningEffortLevel>;
  reconciled: boolean;
  reconciliationNotice: string | null;
  source: "conversation" | "workspace" | "global" | "default";
}

interface ModelPreferenceRow {
  id: string;
  scope: ModelPreferenceScope;
  project_id: string | null;
  conversation_id: string | null;
  model_name: string;
  reasoning_effort: ReasoningEffortLevel | null;
  thinking_by_model?: Record<string, ReasoningEffortLevel> | null;
  updated_at: string;
}

const DEFAULT_MODEL_NAME = "nvidia/nemotron-3-ultra-550b-a55b:free";

function mergeThinkingByModel(
  rows: ModelPreferenceRow[],
  target: { conversationId?: string | null; projectId?: string | null },
): Record<string, ReasoningEffortLevel> {
  const merged: Record<string, ReasoningEffortLevel> = {};
  const globalRow = rows.find((r) => r.scope === "global");
  const wsRow = target.projectId
    ? rows.find((r) => r.scope === "workspace" && r.project_id === target.projectId)
    : undefined;
  const convoRow = target.conversationId
    ? rows.find((r) => r.scope === "conversation" && r.conversation_id === target.conversationId)
    : undefined;

  for (const r of [globalRow, wsRow, convoRow]) {
    if (!r) continue;
    if (r.thinking_by_model && typeof r.thinking_by_model === "object") {
      for (const [k, v] of Object.entries(r.thinking_by_model)) {
        if (v === "low" || v === "medium" || v === "high" || v === "xhigh") {
          merged[k] = v;
        }
      }
    }
    const entry = resolveOpenRouterModel(r.model_name);
    if (entry && r.reasoning_effort) {
      const key = getCanonicalModelKey(entry);
      if (!merged[key]) {
        merged[key] = r.reasoning_effort;
      }
    }
  }
  return merged;
}

function validateRow(
  row: ModelPreferenceRow | null,
  mergedThinking: Record<string, ReasoningEffortLevel>,
): Omit<ResolvedModelPreference, "source"> | null {
  if (!row) return null;
  const resolution = resolveModelConfiguration(row.model_name, {
    thinkingByModel: mergedThinking,
    modelName: row.model_name,
    reasoningEffort: row.reasoning_effort,
  });
  if (!resolution.ok || !resolution.model) return null;
  return {
    modelId: resolution.modelId,
    modelName: resolution.displayName,
    reasoningEffort: resolution.reasoningEffort,
    thinkingByModel: mergedThinking,
    reconciled: resolution.reconciled,
    reconciliationNotice: resolution.reconciliationNotice,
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
    .select(
      "id, scope, project_id, conversation_id, model_name, reasoning_effort, thinking_by_model, updated_at",
    )
    .order("updated_at", { ascending: false });

  if (!error && Array.isArray(data)) {
    const rows = data as ModelPreferenceRow[];
    const mergedThinking = mergeThinkingByModel(rows, target);
    if (target.conversationId) {
      const convoRow = rows.find(
        (r) => r.scope === "conversation" && r.conversation_id === target.conversationId,
      );
      const valid = validateRow(convoRow ?? null, mergedThinking);
      if (valid) return { ...valid, source: "conversation" };
    }
    if (target.projectId) {
      const wsRow = rows.find(
        (r) => r.scope === "workspace" && r.project_id === target.projectId,
      );
      const valid = validateRow(wsRow ?? null, mergedThinking);
      if (valid) return { ...valid, source: "workspace" };
    }
    const globalRow = rows.find((r) => r.scope === "global");
    const valid = validateRow(globalRow ?? null, mergedThinking);
    if (valid) return { ...valid, source: "global" };
  }

  const fallbackEntry = resolveOpenRouterModel(DEFAULT_MODEL_NAME)!;
  return {
    modelId: getCanonicalModelKey(fallbackEntry),
    modelName: fallbackEntry.displayName,
    reasoningEffort: fallbackEntry.defaultEffort,
    thinkingByModel: {},
    reconciled: false,
    reconciliationNotice: null,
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
): Promise<
  | { ok: true; preference: ResolvedModelPreference }
  | { ok: false; error: string; requiresUserDecision?: boolean }
> {
  const entry = resolveOpenRouterModel(input.modelName);
  if (!entry || !entry.enabled) {
    return {
      ok: false,
      error: `Model "${input.modelName}" is unavailable or unsupported. Please select an available model explicitly.`,
      requiresUserDecision: true,
    };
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
    .select("id, thinking_by_model")
    .eq("scope", input.scope);

  if (projectId) existingQuery = existingQuery.eq("project_id", projectId);
  else existingQuery = existingQuery.is("project_id", null);

  if (conversationId) existingQuery = existingQuery.eq("conversation_id", conversationId);
  else existingQuery = existingQuery.is("conversation_id", null);

  const { data: existing } = await existingQuery.maybeSingle();
  const existingMap =
    ((existing as { thinking_by_model?: Record<string, ReasoningEffortLevel> } | null)
      ?.thinking_by_model ?? {}) as Record<string, ReasoningEffortLevel>;

  const canonicalKey = getCanonicalModelKey(entry);
  let resolvedEffort: ReasoningEffortLevel;
  let reconciled = false;
  let reconciliationNotice: string | null = null;

  if (input.reasoningEffort) {
    const effortCheck = validateReasoningEffort(entry, input.reasoningEffort);
    if (!effortCheck.ok) {
      resolvedEffort = entry.defaultEffort;
      reconciled = true;
      reconciliationNotice = `Adjusted reasoning effort from "${input.reasoningEffort}" to "${entry.defaultEffort}" for ${entry.displayName} (supported: ${entry.supportedEfforts.join(", ")}).`;
    } else {
      resolvedEffort = effortCheck.effort;
    }
  } else {
    const resolution = resolveModelConfiguration(entry.displayName, {
      thinkingByModel: existingMap,
    });
    resolvedEffort = resolution.reasoningEffort;
    reconciled = resolution.reconciled;
    reconciliationNotice = resolution.reconciliationNotice;
  }

  const nextThinkingByModel: Record<string, ReasoningEffortLevel> = {
    ...existingMap,
    [canonicalKey]: resolvedEffort,
  };

  const payload = {
    scope: input.scope,
    project_id: projectId,
    conversation_id: conversationId,
    model_name: entry.displayName,
    reasoning_effort: resolvedEffort,
    thinking_by_model: nextThinkingByModel,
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
      modelId: canonicalKey,
      modelName: entry.displayName,
      reasoningEffort: resolvedEffort,
      thinkingByModel: nextThinkingByModel,
      reconciled,
      reconciliationNotice,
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
