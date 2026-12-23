import { buildCostReport, type CostReport } from "./budget";
import type { CoordinatorStage, DesignRecord } from "./design-record";

export type AgentStopSummary = {
  code: string;
  title: string;
  explanation: string;
};

export type AgentSummary = {
  sessionId: string;
  recordId: string;
  exists: boolean;
  stage: CoordinatorStage;
  status: "not_started" | "active" | "paused" | "complete" | "failed";
  stopReason?: string;
  stopSummary?: AgentStopSummary;
  version?: number;
  updatedAt?: string;
  liveAuthorized: boolean;
  critiqueCyclesUsed: number;
  maxCritiqueCycles: number;
  budget: {
    maxUsd: number;
    spentUsd: number;
    reservedUsd: number;
    remainingUsd: number;
    entries: number;
  };
  databaseBudget: {
    available: boolean;
    maxUsd?: number;
    spentUsd?: number;
    reservedUsd?: number;
    remainingUsd?: number;
    entries?: number;
    liveAuthorized?: boolean;
  };
  decisions: { id: string; stage: string; actor: string; title: string; explanation: string; status: string; recordedAt: string }[];
  assumptions: { id: string; statement: string; basis: string; confidence: string; status: string; impact?: string }[];
  observations: { id: string; label: string; value?: string; unit?: string; confidence: string; status: string; competingReadings: string[] }[];
  questions: { id: string; question: string; reason: string; blocksDesign: boolean; status: string; answer?: string }[];
  pendingApproval?: {
    proposalId: string;
    toolName: string;
    rationale: string;
    expectedOutcome: string;
    argsPreview: string;
    reasons: string[];
    targetsConfirmed: boolean;
  };
  findings: { id: string; kind: string; category: string; severity: string; message: string; elementIds: string[]; resolvedAtRevision?: number }[];
  revisions: { revision: number; stage: string; summary: string; savedAt: string; wallCount: number; openingCount: number }[];
  visualEvidence: { view: string; label: string; sceneRevision: number; capturedAt: string }[];
  operations: { accepted: number; rejected: number; failed: number };
  costReport?: CostReport;
  lastError?: string;
  canStart: boolean;
  canResume: boolean;
  canAnswer: boolean;
  canApprove: boolean;
  canAuthorizeCycle: boolean;
  canRestore: boolean;
};

/** Plain-language explanations for every stop condition. No stack traces or provider internals. */
export function describeStop(stopReason: string | undefined, lastError?: string): AgentStopSummary | undefined {
  if (!stopReason) return undefined;
  const table: Record<string, { title: string; explanation: string }> = {
    complete: { title: "Design complete", explanation: "The coordinator finished its inspection and critique cycles with the accepted geometry preserved." },
    missing_required_information: { title: "Clarification needed", explanation: "Critical architectural information is missing. Answer the questions below before design continues." },
    max_critique_cycles_reached: { title: "Review cycles complete", explanation: "The initial two critique-and-repair cycles are complete. Authorise another bounded cycle to continue improving the model." },
    defect_persisted_without_improvement: { title: "Improvement stalled", explanation: "The last correction did not resolve the reported defects. The last accepted revision was preserved." },
    repeated_tool_failures: { title: "Tool failures", explanation: "Repeated architectural tool failures stopped the run. The last accepted revision was preserved." },
    budget_exhausted: { title: "Budget limit reached", explanation: "The $3.00 session budget cannot cover another provider call. Generation stopped safely and the last valid revision is preserved." },
    live_not_authorized: { title: "Live run not authorised", explanation: "Live AI execution needs explicit authorisation and an available evaluation session. No provider call was made." },
    pricing_unknown: { title: "Pricing not verified", explanation: "The configured provider model has no verified price, so paid calls are blocked." },
    provider_mismatch: { title: "Provider mismatch", explanation: "The call was blocked because its provider did not match the authorised provider for the session." },
    invalid_model_response: { title: "Unreadable AI response", explanation: "The model response did not match the required schema. The last accepted revision was preserved." },
    provider_error: { title: "Provider error", explanation: "The AI provider call failed. The last accepted revision was preserved; you can resume when the provider is available." },
    construction_failed: { title: "Construction stopped", explanation: "Studio could not compile the construction plan into valid geometry. The previous valid revision is preserved." },
    approval_required: { title: "Approval needed", explanation: "The proposed improvement is significant or destructive and needs your explicit approval before it can be applied." },
    proposal_rejected: { title: "Proposal rejected", explanation: "You rejected the proposed improvement. The current accepted geometry is unchanged." },
    budget_ledger_error: { title: "Budget check unavailable", explanation: "The authoritative budget ledger could not confirm a reservation or settlement, so the run stopped before spending more." },
  };
  const hit = table[stopReason];
  if (!hit) return { code: stopReason, title: "Stopped", explanation: lastError?.slice(0, 400) ?? "The coordinator stopped safely." };
  return { code: stopReason, title: hit.title, explanation: lastError ? `${hit.explanation} ${lastError.slice(0, 300)}` : hit.explanation };
}

export function emptyAgentSummary(sessionId: string): AgentSummary {
  return {
    sessionId,
    recordId: `vision-${sessionId}`,
    exists: false,
    stage: "understand",
    status: "not_started",
    liveAuthorized: false,
    critiqueCyclesUsed: 0,
    maxCritiqueCycles: 2,
    budget: { maxUsd: 3, spentUsd: 0, reservedUsd: 0, remainingUsd: 3, entries: 0 },
    databaseBudget: { available: false },
    decisions: [],
    assumptions: [],
    observations: [],
    questions: [],
    findings: [],
    revisions: [],
    visualEvidence: [],
    operations: { accepted: 0, rejected: 0, failed: 0 },
    canStart: true,
    canResume: false,
    canAnswer: false,
    canApprove: false,
    canAuthorizeCycle: false,
    canRestore: false,
  };
}

/**
 * Builds the serialisable progress/budget/history view sent to the Studio UI.
 * It never includes provider keys, raw hidden prompts, HMAC tags or full geometry snapshots.
 */
export function buildAgentSummary(input: {
  sessionId: string;
  record: DesignRecord;
  version?: number;
  updatedAt?: string;
  databaseBudget?: {
    maxBudgetUsd: number;
    spentUsd: number;
    reservedUsd: number;
    remainingUsd: number;
    entries: number;
    liveAuthorized: boolean;
  } | null;
  pendingApproval?: AgentSummary["pendingApproval"];
  lastError?: string;
}): AgentSummary {
  const { record, sessionId } = input;
  const db = input.databaseBudget;
  const blockedByQuestion = record.stopReason === "missing_required_information"
    && record.unresolvedQuestions.some((q) => q.status === "open" && q.blocksDesign);
  const pending = record.proposals.find((p) => p.status === "pending");
  const canResume = record.status !== "complete"
    && record.stopReason !== "approval_required"
    && record.stopReason !== "missing_required_information"
    && record.stopReason !== "max_critique_cycles_reached"
    && record.stopReason !== "live_not_authorized"
    && record.stopReason !== "pricing_unknown";
  return {
    sessionId,
    recordId: record.recordId,
    exists: true,
    stage: record.stage,
    status: record.status,
    ...(record.stopReason ? { stopReason: record.stopReason } : {}),
    ...(describeStop(record.stopReason, input.lastError) ? { stopSummary: describeStop(record.stopReason, input.lastError) } : {}),
    ...(input.version !== undefined ? { version: input.version } : {}),
    ...(input.updatedAt ? { updatedAt: input.updatedAt } : {}),
    liveAuthorized: record.usage.liveExecutionAuthorized,
    critiqueCyclesUsed: record.critiqueCyclesUsed,
    maxCritiqueCycles: record.maxCritiqueCycles,
    budget: {
      maxUsd: record.usage.maxBudgetUsd,
      spentUsd: record.usage.spentUsd,
      reservedUsd: record.usage.reservedUsd,
      remainingUsd: Number(Math.max(0, record.usage.maxBudgetUsd - record.usage.spentUsd - record.usage.reservedUsd).toFixed(6)),
      entries: record.usage.entries.length,
    },
    databaseBudget: db
      ? {
          available: true,
          maxUsd: db.maxBudgetUsd,
          spentUsd: db.spentUsd,
          reservedUsd: db.reservedUsd,
          remainingUsd: db.remainingUsd,
          entries: db.entries,
          liveAuthorized: db.liveAuthorized,
        }
      : { available: false },
    decisions: record.decisions.map((d) => ({
      id: d.id, stage: d.stage, actor: d.actor, title: d.title, explanation: d.explanation,
      status: d.status, recordedAt: d.recordedAt,
    })),
    assumptions: record.assumptions.map((a) => ({
      id: a.id, statement: a.statement, basis: a.basis, confidence: a.confidence, status: a.status,
      ...(a.impact ? { impact: a.impact } : {}),
    })),
    observations: record.observations.map((o) => ({
      id: o.id, label: o.label, ...(o.value ? { value: o.value } : {}), ...(o.unit ? { unit: o.unit } : {}),
      confidence: o.confidence, status: o.status, competingReadings: o.competingReadings,
    })),
    questions: record.unresolvedQuestions.map((q) => ({
      id: q.id, question: q.question, reason: q.reason, blocksDesign: q.blocksDesign, status: q.status,
      ...(q.answer ? { answer: q.answer } : {}),
    })),
    ...(pending && record.stopReason === "approval_required"
      ? {
          pendingApproval: input.pendingApproval ?? {
            proposalId: pending.id, toolName: pending.toolName, rationale: pending.rationale,
            expectedOutcome: pending.expectedOutcome,
            argsPreview: JSON.stringify(pending.args).slice(0, 800),
            reasons: [], targetsConfirmed: false,
          },
        }
      : {}),
    findings: record.findings.filter((f) => f.resolvedAtRevision === undefined).slice(-40).map((f) => ({
      id: f.id, kind: f.kind, category: f.category, severity: f.severity, message: f.message,
      elementIds: f.elementIds, ...(f.resolvedAtRevision !== undefined ? { resolvedAtRevision: f.resolvedAtRevision } : {}),
    })),
    revisions: record.revisions.slice(-20).map((r) => ({
      revision: r.revision, stage: r.stage, summary: r.summary, savedAt: r.savedAt,
      wallCount: r.wallCount, openingCount: r.openingCount,
    })),
    visualEvidence: record.visualEvidence.filter((v) => v.sceneRevision === record.sceneRevision).slice(-8).map((v) => ({
      view: v.view, label: v.label, sceneRevision: v.sceneRevision, capturedAt: v.capturedAt,
    })),
    operations: {
      accepted: record.operations.filter((o) => o.status === "accepted").length,
      rejected: record.operations.filter((o) => o.status === "rejected" || o.status === "duplicate_ignored").length,
      failed: record.operations.filter((o) => o.status === "failed").length,
    },
    costReport: record.usage.entries.length ? safeCostReport(record) : undefined,
    ...(input.lastError ? { lastError: input.lastError.slice(0, 400) } : {}),
    canStart: false,
    canResume: canResume && record.usage.liveExecutionAuthorized,
    canAnswer: blockedByQuestion,
    canApprove: Boolean(pending && record.stopReason === "approval_required"),
    canAuthorizeCycle: record.stopReason === "max_critique_cycles_reached",
    canRestore: record.revisions.some((r) => Boolean(r.snapshot)),
  };
}

function safeCostReport(record: DesignRecord): CostReport | undefined {
  try {
    return buildCostReport(record);
  } catch {
    return undefined;
  }
}
