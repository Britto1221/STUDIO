import { randomUUID } from "node:crypto";
import { damagedText } from "@/lib/chat/utf8";
import { changedTargets } from "@/lib/model/operations";
import type { Geometry } from "@/lib/vision/schemas";
import {
  chatToolDeclarations,
  executeArchitecturalToolAsync,
  inspectToolModel,
  type ArchitecturalToolContext,
} from "@/lib/vision/tools";
import {
  recordInspection,
  recordOperationOutcome,
  recordRevisionCheckpoint,
  recordVisualEvidence,
  type ActorKind,
  type CoordinatorStage,
  type DesignRecord,
} from "./design-record";

/**
 * Explicit server-side stage allow-list mapping each coordinator stage
 * strictly to Studio's existing architectural tools (no duplicate engine).
 */
export const STAGE_ALLOWED_TOOLS: Record<CoordinatorStage, readonly string[]> = {
  understand: [
    "inspect_reference",
    "retrieve_architectural_knowledge",
    "retrieve_reference_intelligence",
    "retrieve_precedents",
    "list_available_components",
    "discover_architectural_capabilities",
  ],
  design: [
    "retrieve_architectural_knowledge",
    "retrieve_reference_intelligence",
    "retrieve_precedents",
    "list_available_components",
    "discover_architectural_capabilities",
    "create_spatial_program",
    "inspect_spatial_program",
    "create_architectural_program",
    "stage_construction_storey",
    "stage_construction_assemblies",
    "stage_construction_envelope",
    "inspect_reusable_assemblies",
    "explore_architectural_concepts",
  ],
  construct: [
    "create_architectural_program",
    "stage_construction_storey",
    "execute_construction_program",
    "validate_geometry",
    "inspect_geometry",
    "inspect_spatial_program",
  ],
  inspect: [
    "inspect_geometry",
    "inspect_spatial_program",
    "inspect_spatial_relationships",
    "inspect_model_dimensions",
    "inspect_component_relationships",
    "inspect_selections",
    "validate_geometry",
    "capture_model_viewpoints",
    "compare_model_against_reference",
  ],
  critique: [
    "inspect_geometry",
    "inspect_spatial_program",
    "inspect_spatial_relationships",
    "inspect_model_dimensions",
    "inspect_component_relationships",
    "validate_geometry",
    "capture_model_viewpoints",
    "compare_model_against_reference",
  ],
  improve: [
    "apply_targeted_correction",
    "apply_architectural_operation",
    "configure_render_settings",
    "validate_geometry",
    "inspect_geometry",
    "inspect_spatial_relationships",
    "inspect_model_dimensions",
    "capture_model_viewpoints",
  ],
  complete: [
    "inspect_geometry",
    "inspect_model_dimensions",
    "validate_geometry",
    "capture_model_viewpoints",
  ],
  paused: [],
};

const MUTATING_TOOLS = new Set([
  "execute_construction_program",
  "apply_targeted_correction",
  "apply_architectural_operation",
  "configure_render_settings",
  "build_reference_model",
  "start_reference_drawing",
  "repair_reference_flight",
]);

const FORBIDDEN_TOOL_PATTERNS = /(?:^|[_-])(?:eval|exec|shell|code|script|sql|fetch|http|fs|delete_project|bypass)(?:$|[_-])/i;

export type AuthorizationContext = {
  userId: string;
  projectId: string | null;
  conversationId: string;
  canEdit: boolean;
  isSourceMonument?: boolean;
  /** Only set to true by an explicit server-verified user confirmation action, NEVER by AI output. */
  userConfirmedOverride?: boolean;
};

export type OrchestratedToolResult = {
  ok: boolean;
  status: "accepted" | "rejected" | "failed" | "duplicate_ignored";
  operationId: string;
  toolName: string;
  stage: CoordinatorStage;
  actor: ActorKind;
  previousRevision: number;
  sceneRevision: number;
  affectedElementIds: string[];
  measuredResults: Record<string, unknown>;
  validationFindings: string[];
  images?: { name: string; mimeType: "image/png"; data: string }[];
  error?: string;
  record: DesignRecord;
};

/**
 * Recursively strips `acknowledge` flags from untrusted model-generated tool payloads so an AI
 * (or prompt injection inside a drawing) cannot silently overwrite confirmed architectural elements.
 */
export function sanitiseToolArgs(
  rawArgs: unknown,
  options: { allowConfirmedOverride?: boolean } = {},
): Record<string, unknown> {
  const strip = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(strip);
    if (!value || typeof value !== "object") return value;
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (key === "acknowledge" && !options.allowConfirmedOverride) continue;
      if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
      out[key] = strip(val);
    }
    return out;
  };
  if (!rawArgs || typeof rawArgs !== "object" || Array.isArray(rawArgs)) return {};
  return strip(rawArgs) as Record<string, unknown>;
}

/** Returns only tools allowed by BOTH the coordinator stage AND Studio's existing stage-dependent registry. */
export function declarationsForCoordinatorStage(
  stage: CoordinatorStage,
  ctx: ArchitecturalToolContext,
  auth: AuthorizationContext,
) {
  if (!auth.canEdit && (stage === "construct" || stage === "improve")) return [];
  const allow = new Set(STAGE_ALLOWED_TOOLS[stage]);
  return chatToolDeclarations(ctx, auth.canEdit && !auth.isSourceMonument).filter((decl) => allow.has(decl.name ?? ""));
}

/**
 * Authorizes, sanitises, deduplicates, executes, and records one architectural tool call
 * against Studio's existing tool registry (`src/lib/vision/tools.ts`).
 */
export async function dispatchCoordinatorTool(input: {
  record: DesignRecord;
  ctx: ArchitecturalToolContext;
  auth: AuthorizationContext;
  stage: CoordinatorStage;
  toolName: string;
  rawArgs: unknown;
  operationId?: string;
  actor?: ActorKind;
  rationale?: string;
  autoInspectAfterMutation?: boolean;
  includeSnapshotOnMutation?: boolean;
}): Promise<OrchestratedToolResult> {
  const { auth, stage, toolName, ctx } = input;
  const actor: ActorKind = input.actor ?? "ai";
  const operationId = input.operationId ?? `op-${randomUUID().slice(0, 12)}`;
  let record = input.record;
  const previousModel: Geometry | undefined = ctx.model ? structuredClone(ctx.model) : undefined;
  const previousRevision = previousModel?.revision ?? record.sceneRevision;

  const fail = (
    status: "rejected" | "failed" | "duplicate_ignored",
    error: string,
    affectedElementIds: string[] = [],
    validationFindings: string[] = [],
  ): OrchestratedToolResult => {
    // Guarantee previous accepted geometry is untouched on any failure or rejection.
    if (previousModel && status !== "duplicate_ignored") ctx.model = previousModel;
    if (status !== "duplicate_ignored") {
      record = recordOperationOutcome(record, {
        operationId,
        toolName,
        stage,
        actor,
        status,
        previousRevision,
        sceneRevision: previousRevision,
        affectedElementIds,
        rationale: input.rationale,
        validationFindings,
        error,
      });
    }
    return {
      ok: false,
      status,
      operationId,
      toolName,
      stage,
      actor,
      previousRevision,
      sceneRevision: previousRevision,
      affectedElementIds,
      measuredResults: {},
      validationFindings,
      error,
      record,
    };
  };

  // 1. Server-side ownership & project isolation enforcement.
  if (
    auth.userId !== record.userId ||
    auth.projectId !== record.projectId ||
    auth.conversationId !== record.conversationId
  ) {
    return fail("rejected", "Authorization denied: user, project, or conversation does not match this design record.");
  }

  // 2. Reject unrestricted code execution or unknown tools.
  if (FORBIDDEN_TOOL_PATTERNS.test(toolName)) {
    return fail("rejected", `Tool "${toolName}" is prohibited by the coordinator security policy.`);
  }

  // 3. Replay / duplicate operation protection across the persistent design record.
  if (record.operations.some((op) => op.operationId === operationId && op.status === "accepted")) {
    return fail("duplicate_ignored", `Duplicate operation ID "${operationId}" was ignored; last accepted revision preserved.`);
  }

  // 4. Stage allow-list & edit permissions.
  if (!STAGE_ALLOWED_TOOLS[stage].includes(toolName)) {
    return fail("rejected", `Tool "${toolName}" is not permitted during stage "${stage}".`);
  }
  const isMutation = MUTATING_TOOLS.has(toolName);
  if (isMutation && (!auth.canEdit || auth.isSourceMonument)) {
    return fail("rejected", "Mutations are prohibited on read-only or pinned source monument models.");
  }

  // 5. Reject replacing an already-active model with initial build tools.
  if (toolName === "execute_construction_program" && previousModel) {
    return fail("rejected", "An active model already exists; use apply_targeted_correction for scoped edits.");
  }

  // 6. Sanitise untrusted model arguments (strip `acknowledge` unless server-verified user confirmation).
  const allowOverride = actor === "user" && Boolean(auth.userConfirmedOverride);
  const safeArgs = sanitiseToolArgs(input.rawArgs, { allowConfirmedOverride: allowOverride });
  if (damagedText(JSON.stringify(safeArgs))) {
    return fail("rejected", "Tool arguments contain damaged text encoding. Resend valid UTF-8.");
  }

  // 7. Execute through Studio's existing deterministic tool dispatcher.
  const prevAllowOverride = ctx.allowConfirmedOverride;
  let result;
  try {
    ctx.allowConfirmedOverride = allowOverride;
    result = await executeArchitecturalToolAsync(toolName, safeArgs, ctx);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Tool execution failed unexpectedly.";
    return fail("failed", message);
  } finally {
    ctx.allowConfirmedOverride = prevAllowOverride;
  }

  if (!result.ok) {
    return fail("rejected", result.error);
  }

  const nextModel = ctx.model;
  const nextRevision = nextModel?.revision ?? previousRevision;
  const affectedElementIds =
    previousModel && nextModel && nextModel !== previousModel
      ? changedTargets(previousModel, nextModel)
      : Array.isArray(result.data.targets)
        ? result.data.targets.filter((id): id is string => typeof id === "string")
        : nextModel && !previousModel
          ? [...nextModel.walls.map((w) => w.id), ...nextModel.openings.map((o) => o.id), ...(nextModel.forms ?? []).map((f) => f.id)].slice(0, 200)
          : [];

  // Sync spatial program / construction plan snapshots into the design record when created.
  if (ctx.spatialProgram && !record.spatialProgram) {
    record = { ...record, spatialProgram: structuredClone(ctx.spatialProgram) };
    // Re-seal digest via recordOperationOutcome below.
  }
  if (ctx.compiledPlan || ctx.plan) {
    record = { ...record, constructionPlan: structuredClone(ctx.compiledPlan ?? ctx.plan!) };
  }

  const validationFindings: string[] = [];
  const measuredResults: Record<string, unknown> = { ...result.data };

  // Record accepted visual evidence tied to exact scene revision.
  if (toolName === "capture_model_viewpoints" && result._images?.length) {
    const viewsMeta = Array.isArray(result.data.capturedViews)
      ? (result.data.capturedViews as { view: string; label: string; width: number; height: number }[])
      : [];
    const samplingNotice = typeof result.data.samplingNotice === "string" ? result.data.samplingNotice : undefined;
    for (const [idx, img] of result._images.entries()) {
      const meta = viewsMeta[idx];
      record = recordVisualEvidence(record, {
        view: meta?.view ?? "perspective",
        label: meta?.label ?? img.name,
        sceneRevision: nextRevision,
        width: meta?.width ?? 480,
        height: meta?.height ?? 320,
        mimeType: img.mimeType,
        base64Data: img.data,
        focusElementIds: Array.isArray(safeArgs.focusElementIds)
          ? safeArgs.focusElementIds.filter((id): id is string => typeof id === "string")
          : [],
        ...(samplingNotice ? { samplingNotice } : {}),
      });
    }
  }

  // Record revision checkpoint and optional auto-inspection when geometry changed.
  const geometryChanged = Boolean(nextModel && nextModel !== previousModel);
  if (geometryChanged && nextModel) {
    record = recordRevisionCheckpoint(record, {
      geometry: nextModel,
      stage,
      actor,
      summary: input.rationale ?? `${toolName} produced revision ${nextRevision}`,
      includeSnapshot: input.includeSnapshotOnMutation ?? true,
    });
    if (input.autoInspectAfterMutation !== false) {
      const report = inspectToolModel(ctx, nextModel);
      record = recordInspection(record, report, nextRevision);
      measuredResults.inspectionCounts = report.counts;
      measuredResults.technicalDefectCount = report.technicalDefectCount;
      for (const finding of report.findings.slice(0, 12)) {
        validationFindings.push(`[${finding.severity}] ${finding.category}: ${finding.message}`);
      }
    }
  } else if (toolName === "inspect_geometry" || toolName === "validate_geometry") {
    if (nextModel) {
      const report = inspectToolModel(ctx, nextModel);
      record = recordInspection(record, report, nextRevision);
      for (const finding of report.findings.slice(0, 12)) {
        validationFindings.push(`[${finding.severity}] ${finding.category}: ${finding.message}`);
      }
    }
  }

  record = recordOperationOutcome(record, {
    operationId,
    toolName,
    stage,
    actor,
    status: "accepted",
    previousRevision,
    sceneRevision: nextRevision,
    affectedElementIds: affectedElementIds.slice(0, 300),
    rationale: input.rationale,
    validationFindings,
    ...(isMutation && Array.isArray(safeArgs.operations) ? { operations: safeArgs.operations.slice(0, 20) } : {}),
  });

  return {
    ok: true,
    status: "accepted",
    operationId,
    toolName,
    stage,
    actor,
    previousRevision,
    sceneRevision: nextRevision,
    affectedElementIds,
    measuredResults,
    validationFindings,
    ...(result._images ? { images: result._images } : {}),
    record,
  };
}
