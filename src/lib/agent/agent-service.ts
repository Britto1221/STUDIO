import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BUCKET } from "@/lib/storage";
import { PROJECT_GEOMETRY_KEY } from "@/lib/vision/deliverables";
import { AnalysisImage } from "@/lib/vision/requests";
import { Geometry, SpecFact } from "@/lib/vision/schemas";
import { isCanonicalEdit, type ArchitecturalToolContext } from "@/lib/vision/tools";
import {
  createDesignRecord,
  recordDesignDecision,
  resolveProposalStatus,
  restoreDesignRevision,
  updateDesignRecord,
  type DesignRecord,
  type DrawingReference,
} from "./design-record";
import { loadDesignRecord, saveDesignRecord } from "./design-record-store";
import { authorizeAgentBudgetSession, createDatabaseBudgetLedger, loadDatabaseBudgetSummary } from "./budget-ledger";
import {
  authorizeAdditionalCycle,
  runArchitecturalCoordinator,
  type CoordinatorBudgetHooks,
  type CoordinatorModelAdapter,
  type CoordinatorRunResult,
} from "./coordinator";
import { dispatchCoordinatorTool, type AuthorizationContext } from "./tool-orchestrator";
import { classifyProposalImpact } from "./proposal-impact";
import { createClaudeCoordinatorAdapter } from "@/lib/claude/adapter";
import { buildAgentSummary, describeStop, emptyAgentSummary, type AgentSummary } from "./summary";

type Db = SupabaseClient;
type DrawingImage = { name: string; mimeType: "image/png" | "image/jpeg" | "image/webp"; data: string };

const SessionId = z.uuid();
const ExpectedVersion = z.number().int().min(1).max(1_000_000);

/** Server-side validated action payloads. No geometry, model output or override flag is trusted here. */
export const AgentActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), sessionId: SessionId, brief: z.string().trim().min(1).max(12_000), authorizeLive: z.boolean() }),
  z.object({ action: z.literal("resume"), sessionId: SessionId, expectedVersion: ExpectedVersion }),
  z.object({
    action: z.literal("answer"), sessionId: SessionId, expectedVersion: ExpectedVersion,
    answers: z.array(z.object({ questionId: z.string().min(1).max(80), answer: z.string().trim().min(1).max(500) })).min(1).max(20),
  }),
  z.object({ action: z.literal("approve"), sessionId: SessionId, proposalId: z.string().min(1).max(80), expectedVersion: ExpectedVersion, confirmOverride: z.boolean().optional() }),
  z.object({ action: z.literal("reject"), sessionId: SessionId, proposalId: z.string().min(1).max(80), expectedVersion: ExpectedVersion, reason: z.string().trim().max(400).optional() }),
  z.object({ action: z.literal("authorize_cycle"), sessionId: SessionId, expectedVersion: ExpectedVersion }),
  z.object({ action: z.literal("restore"), sessionId: SessionId, expectedVersion: ExpectedVersion, revision: z.number().int().min(0).max(100_000), confirmRemovals: z.array(z.string().max(80)).max(200).optional() }),
]);
export type AgentAction = z.infer<typeof AgentActionSchema>;

export type AgentActionResult = {
  ok: boolean;
  code?: string;
  message?: string;
  summary: AgentSummary;
  geometry?: Geometry;
  lost?: string[];
};

export type AgentServiceDeps = {
  adapter?: CoordinatorModelAdapter;
  budgetLedger?: ReturnType<typeof createDatabaseBudgetLedger>;
  authorizeSession?: typeof authorizeAgentBudgetSession;
  hasConsent?: (supabase: Db, userId: string) => Promise<boolean>;
  timeoutMs?: number;
};

class AgentError extends Error {
  constructor(public code: string, message: string, public lost?: string[]) {
    super(message);
  }
}

type SessionRow = {
  id: string;
  project_id: string | null;
  instruction: string | null;
  title: string | null;
  state: unknown;
};

type AssetRow = { id: string; role: string; storage_path: string; name: string; mime: string };

async function hasAiConsent(supabase: Db, userId: string): Promise<boolean> {
  const { data, error } = await supabase.from("profiles").select("ai_enabled,ai_consent_at").eq("id", userId).maybeSingle();
  return !error && Boolean(data && (data as { ai_enabled?: unknown }).ai_enabled && (data as { ai_consent_at?: unknown }).ai_consent_at);
}

async function loadFacts(supabase: Db, projectId: string | null): Promise<SpecFact[] | null> {
  if (!projectId) return [];
  const { data, error } = await supabase.from("project_specs")
    .select("key,label,category,value,unit,source,provenance")
    .eq("project_id", projectId).eq("provenance", "confirmed").order("key").limit(120);
  if (error || !data) return null;
  const facts: SpecFact[] = [];
  for (const row of data as Record<string, unknown>[]) {
    if (String(row.key) === PROJECT_GEOMETRY_KEY) continue;
    const value = typeof row.value === "string" ? row.value : JSON.stringify(row.value ?? "");
    const parsed = SpecFact.safeParse({
      key: String(row.key).slice(0, 80),
      label: String(row.label ?? row.key).slice(0, 120),
      category: String(row.category ?? "General").slice(0, 40),
      value: value.slice(0, 2000),
      unit: typeof row.unit === "string" ? row.unit.slice(0, 20) : null,
      source: typeof row.source === "string" && row.source ? row.source.slice(0, 200) : "Project specifications",
      provenance: "confirmed",
    });
    if (parsed.success) facts.push(parsed.data);
  }
  return facts;
}

async function loadSourceAssets(supabase: Db, userId: string, sessionId: string): Promise<AssetRow[]> {
  const { data, error } = await supabase.from("vision_assets")
    .select("id,role,storage_path,name,mime")
    .eq("session_id", sessionId).eq("role", "source").order("created_at");
  if (error || !data) return [];
  return (data as AssetRow[]).filter((asset) => asset.storage_path.startsWith(`${userId}/vision/${sessionId}/`));
}

const DRAWING_MIME = z.enum(["image/png", "image/jpeg", "image/webp"]);

/** Loads owned source drawings as validated base64 images plus immutable drawing references. */
async function loadDrawingImages(
  supabase: Db,
  userId: string,
  sessionId: string,
  assets: AssetRow[],
): Promise<{ images: DrawingImage[]; references: DrawingReference[] }> {
  const images: DrawingImage[] = [];
  const references: DrawingReference[] = [];
  for (const asset of assets.slice(0, 4)) {
    const mime = DRAWING_MIME.safeParse(asset.mime);
    if (!mime.success) throw new AgentError("bad_request", "Unsupported drawing image type. Use PNG, JPEG or WebP.");
    const { data, error } = await supabase.storage.from(BUCKET).download(asset.storage_path);
    if (error || !data) throw new AgentError("bad_request", "The uploaded drawing could not be read from private storage.");
    const bytes = Buffer.from(await data.arrayBuffer());
    const parsed = AnalysisImage.safeParse({ mime: mime.data, data: bytes.toString("base64") });
    if (!parsed.success) {
      throw new AgentError("bad_request", `Drawing "${asset.name.slice(0, 80)}" is too large or not a valid image for AI drawing interpretation (about 1.5 MB limit). Reduce its size and retry.`);
    }
    const index = images.length;
    images.push({ name: asset.name.slice(0, 120), mimeType: mime.data, data: parsed.data.data });
    references.push({
      id: `ref-${index + 1}`, name: asset.name.slice(0, 200), mime: mime.data, sourceIndex: index, role: "geometry",
      sha256: createHash("sha256").update(bytes).digest("hex"),
    });
  }
  return { images, references };
}

function snapshotGeometry(record: DesignRecord): Geometry | undefined {
  for (let i = record.revisions.length - 1; i >= 0; i -= 1) {
    const snapshot = record.revisions[i].snapshot;
    if (snapshot) return structuredClone(snapshot);
  }
  return undefined;
}

function buildContext(record: DesignRecord, geometry: Geometry | undefined, facts: SpecFact[]): ArchitecturalToolContext {
  return {
    sourceCount: record.drawingReferences.length,
    facts,
    ...(record.spatialProgram ? { spatialProgram: structuredClone(record.spatialProgram) } : {}),
    ...(record.constructionPlan ? { plan: structuredClone(record.constructionPlan) } : {}),
    ...(geometry ? { model: structuredClone(geometry) } : {}),
  };
}

function inferResumeStage(record: DesignRecord, ctx: ArchitecturalToolContext): DesignRecord["stage"] {
  if (record.stage !== "paused") return record.stage === "complete" ? "inspect" : record.stage;
  if (ctx.model) return "inspect";
  if (record.constructionPlan) return "construct";
  if (record.spatialProgram) return "design";
  return "understand";
}

function pendingApprovalFor(record: DesignRecord, geometry: Geometry | undefined) {
  const proposal = record.proposals.find((p) => p.status === "pending");
  if (!proposal) return undefined;
  const impact = classifyProposalImpact({ toolName: proposal.toolName, args: proposal.args }, geometry, record);
  return {
    proposalId: proposal.id,
    toolName: proposal.toolName,
    rationale: proposal.rationale,
    expectedOutcome: proposal.expectedOutcome,
    argsPreview: JSON.stringify(proposal.args).slice(0, 800),
    reasons: impact.reasons,
    targetsConfirmed: impact.reasons.some((reason) => /confirmed/i.test(reason)),
  };
}

type RunOutcome = {
  record: DesignRecord;
  version: number;
  geometry?: Geometry;
  error?: string;
  errorCode?: string;
  result?: CoordinatorRunResult;
};

async function executeCoordinatorRun(params: {
  supabase: Db;
  adapter: CoordinatorModelAdapter;
  ledger: ReturnType<typeof createDatabaseBudgetLedger>;
  record: DesignRecord;
  version: number;
  ctx: ArchitecturalToolContext;
  auth: AuthorizationContext;
  drawingImages: DrawingImage[];
  timeoutMs: number;
}): Promise<RunOutcome> {
  const recordId = params.record.recordId;
  let version = params.version;
  let latestGeometry: Geometry | undefined = params.ctx.model;
  const budgetLedger: CoordinatorBudgetHooks = {
    reserve: ({ reservation, idempotencyKey }) => params.ledger.reserve({ recordId, reservation, idempotencyKey }),
    settle: ({ reservation, settledCostUsd, actual, outcome }) => params.ledger.settle({ recordId, reservation, settledCostUsd, actual, outcome }),
  };
  const persist = async (rec: DesignRecord, geometry?: Geometry) => {
    if (geometry) latestGeometry = geometry;
    const saved = await saveDesignRecord(params.supabase, rec, { expectedVersion: version });
    if (!saved.ok) throw new AgentError(saved.code, saved.reason);
    version = saved.version;
  };
  try {
    const result = await runArchitecturalCoordinator({
      record: params.record,
      ctx: params.ctx,
      auth: params.auth,
      adapter: params.adapter,
      persist,
      budgetLedger,
      drawingImages: params.drawingImages,
      signal: AbortSignal.timeout(params.timeoutMs),
    });
    return {
      record: result.record,
      version,
      geometry: result.geometry ?? latestGeometry,
      ...(result.lastError ? { error: result.lastError, errorCode: result.stopReason } : {}),
      result,
    };
  } catch (cause) {
    // Reload the last verified persisted version so accepted geometry and history are preserved.
    const reloaded = await loadDesignRecord(params.supabase, recordId, {
      userId: params.auth.userId, projectId: params.auth.projectId, conversationId: params.auth.conversationId,
    });
    if (reloaded.ok) {
      const error = cause instanceof AgentError ? cause : new AgentError("agent_error", "The architectural agent stopped unexpectedly.");
      return { record: reloaded.record, version: reloaded.version, geometry: snapshotGeometry(reloaded.record) ?? latestGeometry, error: error.message, errorCode: error.code };
    }
    const error = cause instanceof AgentError ? cause : new AgentError("agent_error", "The architectural agent stopped unexpectedly.");
    return { record: params.record, version, geometry: latestGeometry, error: error.message, errorCode: error.code };
  }
}

/** Loads the verified summary for the UI on first render or refresh. */
export async function getAgentSummary(
  supabase: Db,
  userId: string,
  sessionId: string,
): Promise<AgentSummary> {
  if (!SessionId.safeParse(sessionId).success) return emptyAgentSummary(sessionId);
  const { data: session, error: sessionError } = await supabase.from("vision_sessions")
    .select("id,project_id,state").eq("id", sessionId).eq("user_id", userId).maybeSingle();
  if (sessionError || !session) return emptyAgentSummary(sessionId);
  const row = session as { project_id: string | null };
  const recordId = `vision-${sessionId}`;
  const loaded = await loadDesignRecord(supabase, recordId, {
    userId, projectId: row.project_id ?? null, conversationId: sessionId,
  });
  if (!loaded.ok) return emptyAgentSummary(sessionId);
  const dbBudget = await loadDatabaseBudgetSummary(supabase, recordId, userId);
  const pending = pendingApprovalFor(loaded.record, snapshotGeometry(loaded.record));
  return buildAgentSummary({
    sessionId, record: loaded.record, version: loaded.version, updatedAt: loaded.updatedAt,
    databaseBudget: dbBudget, ...(pending ? { pendingApproval: pending } : {}),
  });
}

/**
 * Executes one authenticated, server-validated architectural agent action for the signed-in owner.
 * Ownership, CSRF/origin, schema validation and input limits are enforced by the caller (API route)
 * and here (owner-scoped queries, RLS, integrity-verified record load, optimistic version check).
 */
export async function executeAgentAction(
  supabase: Db,
  userId: string,
  input: AgentAction,
  deps: AgentServiceDeps = {},
): Promise<AgentActionResult> {
  const sessionId = input.sessionId;
  const recordId = `vision-${sessionId}`;
  const adapter = deps.adapter ?? createClaudeCoordinatorAdapter();
  const ledger = deps.budgetLedger ?? createDatabaseBudgetLedger(supabase);
  const readConsent = deps.hasConsent ?? hasAiConsent;
  const authorizeSession = deps.authorizeSession ?? authorizeAgentBudgetSession;
  const timeoutMs = deps.timeoutMs ?? 240_000;

  const { data: sessionData, error: sessionError } = await supabase.from("vision_sessions")
    .select("id,project_id,instruction,title,state").eq("id", sessionId).eq("user_id", userId).maybeSingle();
  if (sessionError) {
    return { ok: false, code: "storage_unavailable", message: "The Vision session could not be loaded. No AI action was taken.", summary: emptyAgentSummary(sessionId) };
  }
  if (!sessionData) {
    return { ok: false, code: "not_found", message: "Vision session not found.", summary: emptyAgentSummary(sessionId) };
  }
  const session = sessionData as SessionRow;
  const projectId = session.project_id ?? null;

  const loaded = await loadDesignRecord(supabase, recordId, { userId, projectId, conversationId: sessionId });
  let stored: { record: DesignRecord; version: number; updatedAt: string } | null = null;
  if (loaded.ok) stored = loaded;
  else if (loaded.code !== "not_found") {
    return {
      ok: false, code: loaded.code, message: loaded.reason,
      summary: emptyAgentSummary(sessionId),
    };
  }

  const summarise = async (
    record: DesignRecord | null,
    extra: { version?: number; updatedAt?: string; lastError?: string; pendingApproval?: AgentSummary["pendingApproval"] } = {},
  ): Promise<AgentSummary> => {
    if (!record) return emptyAgentSummary(sessionId);
    const dbBudget = await loadDatabaseBudgetSummary(supabase, recordId, userId);
    const pending = extra.pendingApproval ?? (record.stopReason === "approval_required" ? pendingApprovalFor(record, snapshotGeometry(record)) : undefined);
    return buildAgentSummary({
      sessionId, record, version: extra.version, updatedAt: extra.updatedAt,
      databaseBudget: dbBudget, ...(pending ? { pendingApproval: pending } : {}),
      ...(extra.lastError ? { lastError: extra.lastError } : {}),
    });
  };

  const fail = async (
    record: DesignRecord | null,
    code: string,
    message: string,
    extra: { version?: number; updatedAt?: string; lost?: string[] } = {},
  ): Promise<AgentActionResult> => ({
    ok: false, code, message, summary: await summarise(record, extra),
    ...(extra.lost ? { lost: extra.lost } : {}),
  });

  const finishRun = async (outcome: RunOutcome): Promise<AgentActionResult> => {
    const summary = await summarise(outcome.record, { version: outcome.version, lastError: outcome.error });
    const stop = describeStop(outcome.result?.stopReason ?? outcome.errorCode, outcome.error);
    if (outcome.error) {
      return {
        ok: false, code: outcome.errorCode ?? "agent_error", message: outcome.error,
        summary, ...(outcome.geometry ? { geometry: outcome.geometry } : {}),
      };
    }
    return {
      ok: true,
      ...(stop?.explanation ? { message: `${stop.title}. ${stop.explanation}` } : {}),
      summary, ...(outcome.geometry ? { geometry: outcome.geometry } : {}),
    };
  };

  const authFor = (record: DesignRecord, confirmedOverride = false): AuthorizationContext => ({
    userId, projectId: record.projectId, conversationId: record.conversationId, canEdit: true,
    ...(confirmedOverride ? { userConfirmedOverride: true } : {}),
  });

  try {
    if (input.action === "start") {
      if (!input.authorizeLive) {
        return fail(stored?.record ?? null, "authorization_required",
          "Explicit authorisation is required before the live AI architectural session can start. No provider call was made.",
          stored ? { version: stored.version, updatedAt: stored.updatedAt } : {});
      }
      if (stored) {
        return fail(stored.record, "already_started", "This session already has a design record. Resume it instead.",
          { version: stored.version, updatedAt: stored.updatedAt });
      }
      if (!await readConsent(supabase, userId)) {
        return fail(null, "consent_required", "Enable AI and record AI consent in your account before starting the live architectural agent.");
      }
      const assets = await loadSourceAssets(supabase, userId, sessionId);
      if (!assets.length) return fail(null, "drawing_required", "Upload an architectural drawing before starting the architectural agent.");
      const facts = await loadFacts(supabase, projectId);
      if (facts === null) return fail(null, "storage_unavailable", "The confirmed project specifications could not be loaded.");
      const drawing = await loadDrawingImages(supabase, userId, sessionId, assets);
      let record = createDesignRecord({
        userId, projectId, conversationId: sessionId, brief: input.brief,
        confirmedFacts: facts, drawingReferences: drawing.references,
        maxBudgetUsd: 3.0, maxCritiqueCycles: 2, liveExecutionAuthorized: false, recordId,
      });
      const created = await saveDesignRecord(supabase, record);
      if (!created.ok) return fail(null, created.code, created.reason);
      let version = created.version;
      record = created.record;

      const authorised = await authorizeSession(supabase, recordId, 3.0);
      if (!authorised.ok) {
        record = updateDesignRecord(record, (draft) => {
          draft.status = "paused"; draft.stopReason = "live_not_authorized"; draft.stage = "paused";
          return draft;
        });
        const paused = await saveDesignRecord(supabase, record, { expectedVersion: version });
        if (paused.ok) { record = paused.record; version = paused.version; }
        return fail(record, authorised.code ?? "live_not_authorized",
          authorised.reason ?? "Live AI budget session could not be authorised. No provider call was made.", { version, updatedAt: paused.ok ? paused.updatedAt : undefined });
      }

      record = updateDesignRecord(record, (draft) => { draft.usage.liveExecutionAuthorized = true; return draft; });
      const liveSaved = await saveDesignRecord(supabase, record, { expectedVersion: version });
      if (!liveSaved.ok) return fail(record, liveSaved.code, liveSaved.reason, { version });
      version = liveSaved.version;
      record = liveSaved.record;

      const ctx = buildContext(record, undefined, facts);
      const outcome = await executeCoordinatorRun({
        supabase, adapter, ledger, record, version, ctx, auth: authFor(record), drawingImages: drawing.images, timeoutMs,
      });
      return finishRun(outcome);
    }

    if (!stored) return fail(null, "not_started", "No architectural agent run exists for this session yet.");
    if (stored.version !== input.expectedVersion) {
      return fail(stored.record, "version_conflict", "This architectural design changed in another tab. Reload before continuing.",
        { version: stored.version, updatedAt: stored.updatedAt });
    }
    let record = stored.record;
    let version = stored.version;

    if (input.action === "resume") {
      if (record.status === "complete" && !record.stopReason) {
        return { ok: true, message: "The architectural design is already complete.", summary: await summarise(record, { version, updatedAt: stored.updatedAt }) };
      }
      if (record.stopReason === "approval_required") return fail(record, "approval_required", "Approve or reject the pending proposal before resuming.", { version });
      if (record.unresolvedQuestions.some((q) => q.status === "open" && q.blocksDesign)) {
        return fail(record, "clarification_required", "Answer the open clarification questions before resuming.", { version });
      }
      if (record.stopReason === "max_critique_cycles_reached") {
        return fail(record, "cycle_authorization_required", "Authorise an additional bounded review cycle before resuming.", { version });
      }
      if (!record.usage.liveExecutionAuthorized) {
        return fail(record, "authorization_required", "Live AI execution was not authorised for this session. No provider call was made.", { version });
      }
      if (!await readConsent(supabase, userId)) return fail(record, "consent_required", "AI consent is not enabled for your account.", { version });
      const facts = await loadFacts(supabase, projectId);
      if (facts === null) return fail(record, "storage_unavailable", "The confirmed project specifications could not be loaded.", { version });
      const geometry = snapshotGeometry(record);
      const ctx = buildContext(record, geometry, facts);
      const stage = inferResumeStage(record, ctx);
      const next = updateDesignRecord(record, (draft) => {
        draft.status = "active"; draft.stopReason = undefined; draft.stage = stage;
        return draft;
      });
      const saved = await saveDesignRecord(supabase, next, { expectedVersion: version });
      if (!saved.ok) return fail(record, saved.code, saved.reason, { version });
      record = saved.record; version = saved.version;
      let drawingImages: DrawingImage[] = [];
      if (stage === "understand") {
        const assets = await loadSourceAssets(supabase, userId, sessionId);
        drawingImages = (await loadDrawingImages(supabase, userId, sessionId, assets)).images;
      }
      const outcome = await executeCoordinatorRun({
        supabase, adapter, ledger, record, version, ctx, auth: authFor(record), drawingImages, timeoutMs,
      });
      return finishRun(outcome);
    }

    if (input.action === "answer") {
      const open = new Map(record.unresolvedQuestions.filter((q) => q.status === "open").map((q) => [q.id, q]));
      if (input.answers.some((answer) => !open.has(answer.questionId))) {
        return fail(record, "bad_request", "One or more clarification questions are no longer open. Reload the current state.", { version });
      }
      let next = updateDesignRecord(record, (draft) => {
        for (const answer of input.answers) {
          const question = draft.unresolvedQuestions.find((q) => q.id === answer.questionId);
          if (question) { question.status = "answered"; question.answer = answer.answer; }
        }
        return draft;
      });
      for (const answer of input.answers) {
        const question = open.get(answer.questionId)!;
        next = recordDesignDecision(next, {
          stage: "understand", actor: "user",
          title: `Clarification: ${question.question.slice(0, 100)}`,
          explanation: `User answered: ${answer.answer}`,
          source: "user:clarification", status: "accepted", affectedElementIds: [],
          sceneRevision: next.sceneRevision,
          evidence: [{ kind: "requirement", refId: question.id, summary: question.reason.slice(0, 300) }],
        });
      }
      const stillBlocked = next.unresolvedQuestions.some((q) => q.status === "open" && q.blocksDesign);
      if (record.stopReason === "missing_required_information" && !stillBlocked) {
        if (!await readConsent(supabase, userId)) return fail(record, "consent_required", "AI consent is not enabled for your account.", { version });
        const facts = await loadFacts(supabase, projectId);
        if (facts === null) return fail(record, "storage_unavailable", "The confirmed project specifications could not be loaded.", { version });
        next = updateDesignRecord(next, (draft) => {
          draft.status = "active"; draft.stopReason = undefined; draft.stage = "design";
          return draft;
        });
        const saved = await saveDesignRecord(supabase, next, { expectedVersion: version });
        if (!saved.ok) return fail(record, saved.code, saved.reason, { version });
        const ctx = buildContext(saved.record, snapshotGeometry(saved.record), facts);
        const outcome = await executeCoordinatorRun({
          supabase, adapter, ledger, record: saved.record, version: saved.version,
          ctx, auth: authFor(saved.record), drawingImages: [], timeoutMs,
        });
        return finishRun(outcome);
      }
      if (stillBlocked && record.stopReason === "missing_required_information") {
        next = updateDesignRecord(next, (draft) => { draft.status = "paused"; draft.stopReason = "missing_required_information"; draft.stage = "paused"; return draft; });
      }
      const saved = await saveDesignRecord(supabase, next, { expectedVersion: version });
      if (!saved.ok) return fail(record, saved.code, saved.reason, { version });
      return {
        ok: true,
        message: stillBlocked ? "Answer recorded. More clarification questions remain." : "Answer recorded.",
        summary: await summarise(saved.record, { version: saved.version, updatedAt: saved.updatedAt }),
      };
    }

    if (input.action === "reject") {
      const proposal = record.proposals.find((p) => p.id === input.proposalId);
      if (!proposal || proposal.status !== "pending" || record.stopReason !== "approval_required") {
        return fail(record, "bad_request", "There is no pending proposal to reject. Reload the current state.", { version });
      }
      let next = resolveProposalStatus(record, proposal.id, "rejected", { reason: input.reason ?? "Rejected by the user." });
      next = recordDesignDecision(next, {
        stage: "improve", actor: "user", title: `Rejected proposal (cycle ${proposal.cycle})`,
        explanation: input.reason || "User rejected the proposed architectural change; current geometry preserved.",
        source: `proposal:${proposal.id}`, status: "rejected", affectedElementIds: [],
        sceneRevision: next.sceneRevision,
        evidence: [{ kind: "rationale", refId: proposal.id, summary: proposal.rationale.slice(0, 300) }],
      });
      next = updateDesignRecord(next, (draft) => { draft.status = "paused"; draft.stopReason = "proposal_rejected"; draft.stage = "paused"; return draft; });
      const saved = await saveDesignRecord(supabase, next, { expectedVersion: version });
      if (!saved.ok) return fail(record, saved.code, saved.reason, { version });
      return {
        ok: true, message: "Proposal rejected. The current accepted geometry is unchanged.",
        summary: await summarise(saved.record, { version: saved.version, updatedAt: saved.updatedAt }),
      };
    }

    if (input.action === "authorize_cycle") {
      if (record.stopReason !== "max_critique_cycles_reached") {
        return fail(record, "bad_request", "No additional review cycle is required in the current state.", { version });
      }
      if (!record.usage.liveExecutionAuthorized) {
        return fail(record, "authorization_required", "Live AI execution was not authorised for this session. No provider call was made.", { version });
      }
      if (!await readConsent(supabase, userId)) return fail(record, "consent_required", "AI consent is not enabled for your account.", { version });
      const facts = await loadFacts(supabase, projectId);
      if (facts === null) return fail(record, "storage_unavailable", "The confirmed project specifications could not be loaded.", { version });
      let next = authorizeAdditionalCycle(record, 1);
      const saved = await saveDesignRecord(supabase, next, { expectedVersion: version });
      if (!saved.ok) return fail(record, saved.code, saved.reason, { version });
      next = saved.record; version = saved.version;
      const geometry = snapshotGeometry(next);
      const ctx = buildContext(next, geometry, facts);
      const stage = inferResumeStage(next, ctx);
      next = updateDesignRecord(next, (draft) => { draft.status = "active"; draft.stopReason = undefined; draft.stage = stage; return draft; });
      const activeSaved = await saveDesignRecord(supabase, next, { expectedVersion: version });
      if (!activeSaved.ok) return fail(record, activeSaved.code, activeSaved.reason, { version });
      const outcome = await executeCoordinatorRun({
        supabase, adapter, ledger, record: activeSaved.record, version: activeSaved.version,
        ctx, auth: authFor(activeSaved.record), drawingImages: [], timeoutMs,
      });
      return finishRun(outcome);
    }

    if (input.action === "approve") {
      const proposal = record.proposals.find((p) => p.id === input.proposalId);
      if (!proposal || proposal.status !== "pending" || record.stopReason !== "approval_required") {
        return fail(record, "bad_request", "There is no pending proposal to approve. Reload the current state.", { version });
      }
      if (!record.usage.liveExecutionAuthorized) {
        return fail(record, "authorization_required", "Live AI execution was not authorised for this session.", { version });
      }
      if (!await readConsent(supabase, userId)) return fail(record, "consent_required", "AI consent is not enabled for your account.", { version });
      const facts = await loadFacts(supabase, projectId);
      if (facts === null) return fail(record, "storage_unavailable", "The confirmed project specifications could not be loaded.", { version });
      const geometry = snapshotGeometry(record);
      const ctx = buildContext(record, geometry, facts);
      // The critique proposes a canonical operation directly without a discovery call. The user's
      // explicit approval authorises this one edit kind for the apply_architectural_operation tool.
      if (proposal.toolName === "apply_architectural_operation") {
        const operation = (proposal.args as { operation?: unknown } | null)?.operation;
        const kind = operation && typeof operation === "object" && "kind" in operation
          ? (operation as { kind?: unknown }).kind : undefined;
        if (typeof kind === "string" && isCanonicalEdit(kind)) ctx.requestedEditKind = kind;
      }
      let next = updateDesignRecord(record, (draft) => {
        draft.stage = "improve"; draft.status = "active"; draft.stopReason = undefined;
        return draft;
      });
      // The override flag is set only here from an explicit user approval action, never from AI output.
      const applied = await dispatchCoordinatorTool({
        record: next, ctx, auth: authFor(next, Boolean(input.confirmOverride)), stage: "improve",
        toolName: proposal.toolName, rawArgs: proposal.args, actor: "user",
        rationale: `User approved proposal: ${proposal.rationale}`, operationId: `approve-${proposal.id}`,
        autoInspectAfterMutation: true, includeSnapshotOnMutation: true,
      });
      next = applied.record;
      if (!applied.ok) {
        next = resolveProposalStatus(next, proposal.id, "failed", { reason: applied.error });
        next = updateDesignRecord(next, (draft) => { draft.status = "paused"; draft.stopReason = "construction_failed"; draft.stage = "paused"; return draft; });
        const saved = await saveDesignRecord(supabase, next, { expectedVersion: version });
        return fail(saved.ok ? saved.record : next, "construction_failed",
          applied.error ?? "The approved change could not be applied. The previous geometry is preserved.",
          { version: saved.ok ? saved.version : version });
      }
      next = resolveProposalStatus(next, proposal.id, "applied", { resultingRevision: applied.sceneRevision });
      next = recordDesignDecision(next, {
        stage: "improve", actor: "user", title: `Approved proposal (cycle ${proposal.cycle})`,
        explanation: proposal.rationale, source: `proposal:${proposal.id}`, status: "accepted",
        affectedElementIds: applied.affectedElementIds.slice(0, 200), sceneRevision: applied.sceneRevision,
        evidence: [{ kind: "rationale", refId: proposal.id, summary: proposal.expectedOutcome.slice(0, 300) }],
      });
      next = updateDesignRecord(next, (draft) => { draft.stage = "inspect"; draft.status = "active"; draft.stopReason = undefined; return draft; });
      const saved = await saveDesignRecord(supabase, next, { expectedVersion: version });
      if (!saved.ok) return fail(record, saved.code, saved.reason, { version });
      version = saved.version;
      const outcome = await executeCoordinatorRun({
        supabase, adapter, ledger, record: saved.record, version, ctx, auth: authFor(saved.record), drawingImages: [], timeoutMs,
      });
      return finishRun(outcome);
    }

    if (input.action === "restore") {
      const currentGeometry = snapshotGeometry(record) ?? record.revisions.find((r) => r.revision === input.revision)?.snapshot;
      if (!currentGeometry) return fail(record, "bad_request", "No geometry snapshot is available to restore.", { version });
      const restored = restoreDesignRevision(record, currentGeometry, input.revision, {
        removals: input.confirmRemovals ?? [], actor: "user",
      });
      if (!restored.ok) {
        return fail(record, restored.lost?.length ? "confirmed_removal" : "bad_request", restored.error,
          { version, ...(restored.lost?.length ? { lost: restored.lost } : {}) });
      }
      let next = updateDesignRecord(restored.record, (draft) => {
        draft.status = "paused"; draft.stopReason = undefined; draft.stage = "inspect";
        return draft;
      });
      const saved = await saveDesignRecord(supabase, next, { expectedVersion: version });
      if (!saved.ok) return fail(record, saved.code, saved.reason, { version });
      next = saved.record;
      return {
        ok: true,
        message: `Revision ${input.revision} restored as a new revision. Confirmed architecture was preserved.`,
        summary: await summarise(next, { version: saved.version, updatedAt: saved.updatedAt }),
        geometry: restored.geometry,
      };
    }

    return fail(record, "bad_request", "Unsupported action.", { version });
  } catch (cause) {
    if (cause instanceof AgentError) {
      return fail(stored?.record ?? null, cause.code, cause.message, stored ? { version: stored.version } : { lost: cause.lost });
    }
    return fail(stored?.record ?? null, "agent_error", "The architectural agent stopped unexpectedly. Saved revisions were not changed.", stored ? { version: stored.version } : {});
  }
}
