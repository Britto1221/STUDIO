import type { SupabaseClient } from "@supabase/supabase-js";
import type { CompletionsHandlerDeps } from "./completions-handler";
import { sanitiseToolArgs } from "@/lib/agent/tool-orchestrator";
import type { TurnToolCall, TurnToolInvocationResult } from "@/lib/chat/turn-tools";
import type { Geometry } from "@/lib/vision/schemas";
import { AiArchitecturalSpec } from "@/lib/3d-engine/ai-architect";
import { canonicalGeometryFromArchSpec } from "@/lib/universal-architecture/to-canonical-geometry";
import {
  chatToolDeclarations,
  executeArchitecturalToolAsync,
  type ArchitecturalToolContext,
} from "@/lib/vision/tools";

export const ALLOWED_DIRECT_TOOLS = new Set([
  "inspect_geometry",
  "validate_geometry",
  "inspect_model_dimensions",
  "inspect_spatial_relationships",
  "execute_construction_program",
  "apply_targeted_correction",
  "apply_architectural_operation",
]);

const MUTATING_DIRECT_TOOLS = new Set([
  "execute_construction_program",
  "apply_targeted_correction",
  "apply_architectural_operation",
]);

export interface OpenRouterToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

/**
 * Exposes OpenRouter-compatible tool schemas derived directly from Studio's canonical
 * `chatToolDeclarations()` registry, filtered to the authenticated direct-execution allow-list.
 */
export function buildCanonicalDirectToolDefinitions(
  options: { canEdit?: boolean; model?: Geometry } = {},
): OpenRouterToolDefinition[] {
  const canEdit = options.canEdit !== false;
  const ctx: ArchitecturalToolContext = {
    sourceCount: 0,
    ...(options.model ? { model: options.model } : {}),
  };
  const decls = chatToolDeclarations(ctx, canEdit);
  const out: OpenRouterToolDefinition[] = [];

  for (const decl of decls) {
    const name = decl.name;
    if (!name || !ALLOWED_DIRECT_TOOLS.has(name)) continue;
    if (!canEdit && MUTATING_DIRECT_TOOLS.has(name)) continue;
    out.push({
      type: "function",
      function: {
        name,
        description: decl.description ?? "",
        parameters: ((decl as { parameters?: Record<string, unknown>; parametersJsonSchema?: Record<string, unknown> }).parametersJsonSchema
          ?? (decl as { parameters?: Record<string, unknown> }).parameters) ?? {
          type: "object",
          properties: {},
        },
      },
    });
  }

  return out;
}

export interface ProductionToolDepsInput {
  supabase: SupabaseClient;
  userId: string;
  projectId?: string;
  targetArtifactId?: string;
  conversationId?: string;
  canEdit?: boolean;
}

export interface AuthorizedArtifactState {
  artifactId: string;
  version: number;
  title?: string;
  kind?: string;
  payload: Record<string, unknown>;
  model: Geometry;
}

/**
 * Loads an artifact's canonical `payload` and extracts its compiled `geometry` through
 * the authenticated Supabase client (enforcing user ownership / RLS).
 */
async function loadAuthorizedArtifactModel(
  supabase: SupabaseClient,
  userId: string,
  artifactId: string,
): Promise<{ ok: true; state: AuthorizedArtifactState } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from("artifacts")
    .select("id, user_id, version, title, kind, payload")
    .eq("id", artifactId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    return { ok: false, error: `Failed to load artifact "${artifactId}": ${error.message}` };
  }
  if (!data) {
    return { ok: false, error: `Artifact "${artifactId}" was not found or access is denied.` };
  }
  if (typeof data.user_id !== "string" || !data.user_id.trim() || data.user_id !== userId) {
    return { ok: false, error: `Access denied for artifact "${artifactId}".` };
  }

  const rawPayload = data.payload;
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
    return { ok: false, error: `Artifact "${artifactId}" has a malformed or missing payload.` };
  }
  const payload = rawPayload as Record<string, unknown>;
  let model: Geometry | null = null;
  if (payload.geometry && typeof payload.geometry === "object" && !Array.isArray(payload.geometry)) {
    model = payload.geometry as Geometry;
  } else {
    // Universal-3D artifacts written before canonical geometry was embedded still carry
    // their deterministic `archSpec`; compile the same Geometry schema from it so tools
    // can inspect/validate/edit them without a migration.
    const parsedArchSpec = AiArchitecturalSpec.safeParse(payload.archSpec);
    if (parsedArchSpec.success) {
      model = canonicalGeometryFromArchSpec(parsedArchSpec.data);
    }
  }
  if (!model) {
    return {
      ok: false,
      error: `Artifact "${artifactId}" payload does not contain compiled 3D geometry.`,
    };
  }

  const version = typeof data.version === "number" && Number.isInteger(data.version) && data.version >= 1
    ? data.version
    : 1;

  return {
    ok: true,
    state: {
      artifactId: String(data.id),
      version,
      title: typeof data.title === "string" ? data.title : undefined,
      kind: typeof data.kind === "string" ? data.kind : undefined,
      payload,
      model,
    },
  };
}

/**
 * Persists mutated geometry inside the canonical `artifacts.payload` JSONB object,
 * preserving unrelated metadata keys and guarding against concurrent updates via `version`.
 */
export async function persistAuthorizedArtifactModel(
  supabase: SupabaseClient,
  userId: string,
  state: AuthorizedArtifactState,
  geometry: Geometry,
): Promise<{ ok: true; nextVersion: number; nextPayload: Record<string, unknown> } | { ok: false; error: string }> {
  const nextVersion = state.version + 1;
  const nextPayload: Record<string, unknown> = {
    ...state.payload,
    geometry,
  };

  const { data, error } = await supabase
    .from("artifacts")
    .update({
      payload: nextPayload,
      version: nextVersion,
      updated_at: new Date().toISOString(),
    })
    .eq("id", state.artifactId)
    .eq("user_id", userId)
    .eq("version", state.version)
    .select("id, version");

  if (error) {
    return { ok: false, error: `Failed to persist artifact "${state.artifactId}": ${error.message}` };
  }
  if (!Array.isArray(data)) {
    return {
      ok: false,
      error: `Ambiguous persistence response for artifact "${state.artifactId}". State was not advanced.`,
    };
  }
  if (data.length === 0) {
    return {
      ok: false,
      error: `Optimistic concurrency conflict or missing artifact "${state.artifactId}" at version ${state.version}. Reload and retry.`,
    };
  }
  if (data.length > 1) {
    return {
      ok: false,
      error: `Integrity failure: expected 1 updated row for artifact "${state.artifactId}", got ${data.length}.`,
    };
  }
  const updatedRow = data[0] as { id?: unknown; version?: unknown } | null | undefined;
  if (!updatedRow || updatedRow.version !== nextVersion) {
    return {
      ok: false,
      error: `Integrity failure: expected updated version ${nextVersion} for artifact "${state.artifactId}", got ${String(updatedRow?.version)}.`,
    };
  }
  return { ok: true, nextVersion, nextPayload };
}

/**
 * Shared production dependency adapter connecting Studio's existing architectural tool
 * registry (`src/lib/vision/tools.ts`) and authenticated Supabase client to
 * `handleLibreChatCompletions()`.
 */
export function buildProductionLibreChatDeps(input: ProductionToolDepsInput): CompletionsHandlerDeps {
  const canEdit = input.canEdit !== false;
  const ctx: ArchitecturalToolContext = {
    sourceCount: 0,
  };
  let activeArtifactId = input.targetArtifactId;
  let activeState: AuthorizedArtifactState | null = null;

  const executeTool = async (
    call: TurnToolCall,
    signal?: AbortSignal,
  ): Promise<TurnToolInvocationResult> => {
    if (!ALLOWED_DIRECT_TOOLS.has(call.name)) {
      return {
        ok: false,
        error: `Tool "${call.name}" is not allowed for direct execution.`,
      };
    }

    const isMutating = MUTATING_DIRECT_TOOLS.has(call.name);
    if (isMutating && !canEdit) {
      return {
        ok: false,
        error: `Tool "${call.name}" requires edit permission.`,
      };
    }

    const safeArgs = sanitiseToolArgs(call.arguments, { allowConfirmedOverride: false });
    const requestedArtifactId =
      typeof safeArgs.artifactId === "string" && safeArgs.artifactId.trim()
        ? safeArgs.artifactId.trim()
        : activeArtifactId;

    if (requestedArtifactId && (!activeState || requestedArtifactId !== activeArtifactId)) {
      const loaded = await loadAuthorizedArtifactModel(
        input.supabase,
        input.userId,
        requestedArtifactId,
      );
      if (!loaded.ok) {
        return { ok: false, error: loaded.error };
      }
      activeState = loaded.state;
      ctx.model = loaded.state.model;
      activeArtifactId = loaded.state.artifactId;
    }

    const previousModel = isMutating && ctx.model ? structuredClone(ctx.model) : undefined;
    // Strip bridge-only keys before forwarding to the canonical tool schema
    const toolArgs = { ...safeArgs };
    delete toolArgs.artifactId;
    delete toolArgs.includeHidden;
    ctx.signal = signal;

    const result = await executeArchitecturalToolAsync(call.name, toolArgs, ctx);
    if (!result.ok) {
      if (isMutating) {
        ctx.model = previousModel;
      }
      return { ok: false, error: result.error };
    }

    if (isMutating && activeState && ctx.model) {
      const saved = await persistAuthorizedArtifactModel(
        input.supabase,
        input.userId,
        activeState,
        ctx.model,
      );
      if (!saved.ok) {
        ctx.model = previousModel;
        return { ok: false, error: saved.error };
      }
      activeState = {
        ...activeState,
        version: saved.nextVersion,
        payload: saved.nextPayload,
        model: ctx.model,
      };
    }

    return {
      ok: true,
      data: result.data,
      nonIdempotent: isMutating,
    };
  };

  const resolveTools = async () => {
    if (!activeState && activeArtifactId) {
      const loaded = await loadAuthorizedArtifactModel(
        input.supabase,
        input.userId,
        activeArtifactId,
      );
      if (!loaded.ok) {
        return [];
      }
      activeState = loaded.state;
      ctx.model = loaded.state.model;
      activeArtifactId = loaded.state.artifactId;
    }
    if (!activeState?.model) {
      return [];
    }
    return buildCanonicalDirectToolDefinitions({
      canEdit,
      model: activeState.model,
    });
  };

  return {
    supabase: input.supabase,
    executeTool,
    resolveTools,
  };
}
