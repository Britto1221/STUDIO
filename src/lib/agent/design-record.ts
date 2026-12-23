import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { canonicalJson } from "@/lib/gemini/policy";
import type { InspectionReport } from "@/lib/architecture/inspect";
import { changedTargets, type ModelOperation } from "@/lib/model/operations";
import { preserveConfirmed } from "@/lib/model/canonical";
import { validateGeometry } from "@/lib/geometry/validate";
import { Geometry, SpecFact } from "@/lib/vision/schemas";
import { SpatialProgram } from "@/lib/vision/spatial-program";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { ArchitecturalDraft } from "@/lib/vision/tools";

export const DESIGN_RECORD_SCHEMA_VERSION = 1 as const;

export const CoordinatorStage = z.enum([
  "understand",
  "design",
  "construct",
  "inspect",
  "critique",
  "improve",
  "complete",
  "paused",
]);
export type CoordinatorStage = z.infer<typeof CoordinatorStage>;

export const ActorKind = z.enum(["ai", "deterministic", "user"]);
export type ActorKind = z.infer<typeof ActorKind>;

export const DecisionStatus = z.enum(["proposed", "accepted", "rejected", "superseded"]);
export type DecisionStatus = z.infer<typeof DecisionStatus>;

export const FindingKind = z.enum([
  "measured_defect",
  "violated_requirement",
  "design_weakness",
  "visual_preference",
  "unverified_assumption",
]);
export type FindingKind = z.infer<typeof FindingKind>;

export const RequirementItem = z.object({
  id: z.string().min(1).max(60),
  text: z.string().trim().min(1).max(500),
  category: z.enum(["program", "site", "circulation", "privacy", "orientation", "aesthetic", "performance", "constraint"]),
  status: z.enum(["open", "addressed", "violated", "deferred", "unverified"]).default("open"),
  source: z.enum(["user_brief", "confirmed_spec", "drawing"]).default("user_brief"),
  relatedElementIds: z.array(z.string().max(80)).max(60).default([]),
});
export type RequirementItem = z.infer<typeof RequirementItem>;

export const DrawingReference = z.object({
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(200),
  mime: z.string().min(1).max(80),
  sourceIndex: z.number().int().min(0).max(16),
  role: z.enum(["geometry", "detail", "appearance", "context"]).default("geometry"),
  view: z.string().max(60).optional(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
});
export type DrawingReference = z.infer<typeof DrawingReference>;

/** Observations read directly from drawings/inputs. Strictly separated from AI design decisions. */
export const DrawingObservation = z.object({
  id: z.string().min(1).max(80),
  sourceRefId: z.string().min(1).max(100),
  view: z.string().max(60).optional(),
  label: z.string().trim().min(1).max(240),
  value: z.string().max(240).optional(),
  unit: z.string().max(20).optional(),
  confidence: z.enum(["high", "medium", "low"]),
  status: z.enum(["observed", "confirmed", "conflicting", "superseded"]).default("observed"),
  competingReadings: z.array(z.string().max(240)).max(6).default([]),
  elementIds: z.array(z.string().max(80)).max(40).default([]),
  recordedAt: z.string().min(1).max(60),
});
export type DrawingObservation = z.infer<typeof DrawingObservation>;

export const UnresolvedQuestion = z.object({
  id: z.string().min(1).max(80),
  question: z.string().trim().min(1).max(400),
  reason: z.string().trim().min(1).max(300),
  blocksDesign: z.boolean().default(true),
  status: z.enum(["open", "answered", "waived"]).default("open"),
  answer: z.string().max(500).optional(),
  relatedRequirementIds: z.array(z.string().max(60)).max(20).default([]),
  recordedAt: z.string().min(1).max(60),
});
export type UnresolvedQuestion = z.infer<typeof UnresolvedQuestion>;

export const ExplicitAssumption = z.object({
  id: z.string().min(1).max(80),
  statement: z.string().trim().min(1).max(400),
  basis: z.enum(["typology_norm", "user_brief", "proportion_estimate", "unverified_claim"]),
  confidence: z.enum(["medium", "low"]).default("low"),
  status: z.enum(["active", "confirmed", "replaced", "invalidated"]).default("active"),
  impact: z.string().max(240).optional(),
  recordedAt: z.string().min(1).max(60),
});
export type ExplicitAssumption = z.infer<typeof ExplicitAssumption>;

export const DecisionEvidence = z.object({
  kind: z.enum(["requirement", "observation", "inspection_finding", "visual_view", "calculation", "confirmed_fact", "rationale"]),
  refId: z.string().min(1).max(120),
  summary: z.string().trim().min(1).max(300),
});
export type DecisionEvidence = z.infer<typeof DecisionEvidence>;

/** Every architectural decision records source/explanation, status, affected elements, revision, and evidence. */
export const ArchitecturalDecision = z.object({
  id: z.string().min(1).max(80),
  stage: CoordinatorStage,
  actor: ActorKind,
  title: z.string().trim().min(1).max(160),
  explanation: z.string().trim().min(1).max(800),
  source: z.string().trim().min(1).max(200),
  status: DecisionStatus,
  affectedElementIds: z.array(z.string().max(80)).max(200),
  sceneRevision: z.number().int().min(0),
  evidence: z.array(DecisionEvidence).min(1).max(20),
  supersedesId: z.string().max(80).optional(),
  recordedAt: z.string().min(1).max(60),
});
export type ArchitecturalDecision = z.infer<typeof ArchitecturalDecision>;

export const ExecutedOperationRecord = z.object({
  operationId: z.string().min(1).max(120),
  toolName: z.string().min(1).max(80),
  stage: CoordinatorStage,
  actor: ActorKind,
  status: z.enum(["accepted", "rejected", "failed", "duplicate_ignored"]),
  previousRevision: z.number().int().min(0),
  sceneRevision: z.number().int().min(0),
  affectedElementIds: z.array(z.string().max(80)).max(300).default([]),
  rationale: z.string().max(400).optional(),
  validationFindings: z.array(z.string().max(300)).max(40).default([]),
  error: z.string().max(600).optional(),
  operations: z.array(z.unknown()).max(20).optional(),
  executedAt: z.string().min(1).max(60),
});
export type ExecutedOperationRecord = z.infer<typeof ExecutedOperationRecord>;

export const RevisionCheckpoint = z.object({
  revision: z.number().int().min(0),
  stage: CoordinatorStage,
  actor: ActorKind,
  summary: z.string().trim().min(1).max(300),
  geometryDigest: z.string().regex(/^[a-f0-9]{64}$/),
  wallCount: z.number().int().min(0),
  openingCount: z.number().int().min(0),
  formCount: z.number().int().min(0),
  levelCount: z.number().int().min(0),
  snapshot: Geometry.optional(),
  savedAt: z.string().min(1).max(60),
});
export type RevisionCheckpoint = z.infer<typeof RevisionCheckpoint>;

export const CategorizedFinding = z.object({
  id: z.string().min(1).max(80),
  sceneRevision: z.number().int().min(0),
  kind: FindingKind,
  category: z.string().min(1).max(60),
  severity: z.enum(["error", "issue", "note"]),
  message: z.string().trim().min(1).max(500),
  elementIds: z.array(z.string().max(80)).max(120).default([]),
  evidenceRef: z.string().max(120).optional(),
  basis: z.enum(["confirmed", "observed", "inferred", "proposed", "visual_observation"]),
  signature: z.string().min(1).max(160),
  resolvedAtRevision: z.number().int().min(0).optional(),
});
export type CategorizedFinding = z.infer<typeof CategorizedFinding>;

export const VisualEvidenceRecord = z.object({
  id: z.string().min(1).max(80),
  view: z.string().min(1).max(40),
  label: z.string().min(1).max(120),
  sceneRevision: z.number().int().min(0),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]).default("image/png"),
  imageSha256: z.string().regex(/^[a-f0-9]{64}$/),
  focusElementIds: z.array(z.string().max(80)).max(60).default([]),
  samplingNotice: z.string().max(400).optional(),
  capturedAt: z.string().min(1).max(60),
});
export type VisualEvidenceRecord = z.infer<typeof VisualEvidenceRecord>;

export const ProposedCorrection = z.object({
  id: z.string().min(1).max(80),
  cycle: z.number().int().min(1).max(20),
  sceneRevision: z.number().int().min(0),
  findingIds: z.array(z.string().max(80)).max(20).default([]),
  toolName: z.enum(["apply_targeted_correction", "apply_architectural_operation", "configure_render_settings"]),
  args: z.record(z.string(), z.unknown()),
  rationale: z.string().trim().min(1).max(600),
  expectedOutcome: z.string().trim().min(1).max(400),
  status: z.enum(["pending", "accepted", "rejected", "applied", "failed"]).default("pending"),
  reason: z.string().max(400).optional(),
  resultingRevision: z.number().int().min(0).optional(),
  recordedAt: z.string().min(1).max(60),
});
export type ProposedCorrection = z.infer<typeof ProposedCorrection>;

export const ModificationOutcome = z.object({
  id: z.string().min(1).max(80),
  proposalId: z.string().max(80).optional(),
  operationId: z.string().max(120).optional(),
  status: z.enum(["accepted", "rejected"]),
  actor: ActorKind,
  summary: z.string().trim().min(1).max(300),
  reason: z.string().max(400).optional(),
  affectedElementIds: z.array(z.string().max(80)).max(200).default([]),
  previousRevision: z.number().int().min(0),
  sceneRevision: z.number().int().min(0),
  recordedAt: z.string().min(1).max(60),
});
export type ModificationOutcome = z.infer<typeof ModificationOutcome>;

export const StageUsageEntry = z.object({
  id: z.string().min(1).max(100),
  stage: CoordinatorStage,
  provider: z.enum(["gemini", "openai", "mock"]),
  model: z.string().min(1).max(100),
  tokensIn: z.number().int().nonnegative(),
  tokensOut: z.number().int().nonnegative(),
  reasoningTokens: z.number().int().nonnegative(),
  imageCount: z.number().int().nonnegative(),
  estimatedImageTokens: z.number().int().nonnegative(),
  estimatedCostUsd: z.number().nonnegative(),
  retries: z.number().int().nonnegative().default(0),
  elapsedMs: z.number().nonnegative().default(0),
  toolCalls: z.number().int().nonnegative().default(0),
  acceptedOperations: z.number().int().nonnegative().default(0),
  rejectedOperations: z.number().int().nonnegative().default(0),
  billable: z.boolean().default(true),
  status: z.enum(["completed", "failed", "reserved", "released"]),
  recordedAt: z.string().min(1).max(60),
});
export type StageUsageEntry = z.infer<typeof StageUsageEntry>;

export const UsageLedger = z.object({
  maxBudgetUsd: z.number().positive().max(3.0),
  spentUsd: z.number().nonnegative(),
  reservedUsd: z.number().nonnegative(),
  totalTokensIn: z.number().int().nonnegative(),
  totalTokensOut: z.number().int().nonnegative(),
  totalReasoningTokens: z.number().int().nonnegative(),
  totalImages: z.number().int().nonnegative(),
  entries: z.array(StageUsageEntry).max(500),
  liveExecutionAuthorized: z.boolean().default(false),
});
export type UsageLedger = z.infer<typeof UsageLedger>;

export const DesignRecordBody = z.object({
  schemaVersion: z.literal(DESIGN_RECORD_SCHEMA_VERSION),
  recordId: z.string().min(1).max(120),
  userId: z.string().min(1).max(120),
  projectId: z.string().max(120).nullable(),
  conversationId: z.string().min(1).max(120),
  createdAt: z.string().min(1).max(60),
  updatedAt: z.string().min(1).max(60),
  stage: CoordinatorStage,
  status: z.enum(["active", "paused", "complete", "failed"]).default("active"),
  stopReason: z.string().max(240).optional(),
  critiqueCyclesUsed: z.number().int().min(0).default(0),
  maxCritiqueCycles: z.number().int().min(1).max(10).default(2),
  brief: z.string().trim().min(1).max(20_000),
  requirements: z.array(RequirementItem).max(120).default([]),
  drawingReferences: z.array(DrawingReference).max(16).default([]),
  confirmedFacts: z.array(SpecFact).max(120).default([]),
  observations: z.array(DrawingObservation).max(200).default([]),
  unresolvedQuestions: z.array(UnresolvedQuestion).max(60).default([]),
  assumptions: z.array(ExplicitAssumption).max(120).default([]),
  decisions: z.array(ArchitecturalDecision).max(300).default([]),
  spatialProgram: SpatialProgram.optional(),
  constructionPlan: ConstructionPlan.optional(),
  operations: z.array(ExecutedOperationRecord).max(400).default([]),
  sceneRevision: z.number().int().min(0).default(0),
  revisions: z.array(RevisionCheckpoint).max(50).default([]),
  findings: z.array(CategorizedFinding).max(400).default([]),
  visualEvidence: z.array(VisualEvidenceRecord).max(100).default([]),
  proposals: z.array(ProposedCorrection).max(120).default([]),
  modifications: z.array(ModificationOutcome).max(300).default([]),
  usage: UsageLedger,
});
export type DesignRecordBody = z.infer<typeof DesignRecordBody>;

export const DesignRecord = DesignRecordBody.extend({
  integrityDigest: z.string().regex(/^[a-f0-9]{64}$/),
});
export type DesignRecord = z.infer<typeof DesignRecord>;

const nowIso = () => new Date().toISOString();
const hashHex = (value: string) => createHash("sha256").update(value).digest("hex");

export function computeGeometryDigest(geometry: Geometry): string {
  return hashHex(canonicalJson(geometry));
}

export function computeRecordDigest(body: DesignRecordBody): string {
  return hashHex(`studio-agent-design-record:v${DESIGN_RECORD_SCHEMA_VERSION}\n${canonicalJson(body)}`);
}

export function sealDesignRecord(body: DesignRecordBody): DesignRecord {
  const updated: DesignRecordBody = { ...body, updatedAt: nowIso() };
  return { ...updated, integrityDigest: computeRecordDigest(updated) };
}

export function stripDigest(record: DesignRecord): DesignRecordBody {
  const { integrityDigest: _digest, ...body } = record;
  void _digest;
  return body;
}

export function verifyRecordIntegrity(record: DesignRecord): boolean {
  const body = stripDigest(record);
  const parsed = DesignRecordBody.safeParse(body);
  if (!parsed.success) return false;
  return computeRecordDigest(parsed.data) === record.integrityDigest;
}

export function createDesignRecord(input: {
  userId: string;
  projectId: string | null;
  conversationId: string;
  brief: string;
  requirements?: RequirementItem[];
  drawingReferences?: DrawingReference[];
  confirmedFacts?: SpecFact[];
  maxBudgetUsd?: number;
  maxCritiqueCycles?: number;
  liveExecutionAuthorized?: boolean;
  recordId?: string;
}): DesignRecord {
  const ts = nowIso();
  const cap = Math.min(3.0, Math.max(0.01, input.maxBudgetUsd ?? 3.0));
  const body: DesignRecordBody = {
    schemaVersion: DESIGN_RECORD_SCHEMA_VERSION,
    recordId: input.recordId ?? `dr-${randomUUID()}`,
    userId: input.userId,
    projectId: input.projectId,
    conversationId: input.conversationId,
    createdAt: ts,
    updatedAt: ts,
    stage: "understand",
    status: "active",
    critiqueCyclesUsed: 0,
    maxCritiqueCycles: Math.min(10, Math.max(1, input.maxCritiqueCycles ?? 2)),
    brief: input.brief.trim(),
    requirements: input.requirements ?? [{
      id: "req-brief-1",
      text: input.brief.trim().slice(0, 500),
      category: "program",
      status: "open",
      source: "user_brief",
      relatedElementIds: [],
    }],
    drawingReferences: input.drawingReferences ?? [],
    confirmedFacts: input.confirmedFacts ?? [],
    observations: [],
    unresolvedQuestions: [],
    assumptions: [],
    decisions: [],
    operations: [],
    sceneRevision: 0,
    revisions: [],
    findings: [],
    visualEvidence: [],
    proposals: [],
    modifications: [],
    usage: {
      maxBudgetUsd: cap,
      spentUsd: 0,
      reservedUsd: 0,
      totalTokensIn: 0,
      totalTokensOut: 0,
      totalReasoningTokens: 0,
      totalImages: 0,
      entries: [],
      liveExecutionAuthorized: Boolean(input.liveExecutionAuthorized),
    },
  };
  return { ...body, integrityDigest: computeRecordDigest(body) };
}

export function updateDesignRecord(record: DesignRecord, patch: (draft: DesignRecordBody) => DesignRecordBody): DesignRecord {
  const body = structuredClone(stripDigest(record));
  return sealDesignRecord(patch(body));
}

export function recordDrawingObservation(
  record: DesignRecord,
  obs: Omit<DrawingObservation, "id" | "recordedAt"> & { id?: string },
): DesignRecord {
  return updateDesignRecord(record, (draft) => {
    draft.observations.push({
      ...obs,
      id: obs.id ?? `obs-${randomUUID().slice(0, 8)}`,
      recordedAt: nowIso(),
    });
    return draft;
  });
}

export function recordDesignDecision(
  record: DesignRecord,
  decision: Omit<ArchitecturalDecision, "id" | "recordedAt" | "sceneRevision"> & { id?: string; sceneRevision?: number },
): DesignRecord {
  return updateDesignRecord(record, (draft) => {
    const id = decision.id ?? `dec-${randomUUID().slice(0, 8)}`;
    if (decision.supersedesId) {
      const prior = draft.decisions.find((d) => d.id === decision.supersedesId);
      if (prior) prior.status = "superseded";
    }
    draft.decisions.push({
      ...decision,
      id,
      sceneRevision: decision.sceneRevision ?? draft.sceneRevision,
      recordedAt: nowIso(),
    });
    return draft;
  });
}

export function recordQuestion(
  record: DesignRecord,
  question: Omit<UnresolvedQuestion, "id" | "recordedAt"> & { id?: string },
): DesignRecord {
  return updateDesignRecord(record, (draft) => {
    draft.unresolvedQuestions.push({
      ...question,
      id: question.id ?? `q-${randomUUID().slice(0, 8)}`,
      recordedAt: nowIso(),
    });
    return draft;
  });
}

export function recordAssumption(
  record: DesignRecord,
  assumption: Omit<ExplicitAssumption, "id" | "recordedAt"> & { id?: string },
): DesignRecord {
  return updateDesignRecord(record, (draft) => {
    draft.assumptions.push({
      ...assumption,
      id: assumption.id ?? `asm-${randomUUID().slice(0, 8)}`,
      recordedAt: nowIso(),
    });
    return draft;
  });
}

export function recordRevisionCheckpoint(
  record: DesignRecord,
  input: {
    geometry: Geometry;
    stage: CoordinatorStage;
    actor: ActorKind;
    summary: string;
    includeSnapshot?: boolean;
  },
): DesignRecord {
  const revision = input.geometry.revision ?? 0;
  const checkpoint: RevisionCheckpoint = {
    revision,
    stage: input.stage,
    actor: input.actor,
    summary: input.summary.slice(0, 300),
    geometryDigest: computeGeometryDigest(input.geometry),
    wallCount: input.geometry.walls.length,
    openingCount: input.geometry.openings.length,
    formCount: input.geometry.forms?.length ?? 0,
    levelCount: Math.max(1, input.geometry.levels?.length ?? 0),
    ...(input.includeSnapshot ? { snapshot: structuredClone(input.geometry) } : {}),
    savedAt: nowIso(),
  };
  return updateDesignRecord(record, (draft) => {
    draft.sceneRevision = revision;
    draft.revisions = [...draft.revisions.filter((r) => r.revision !== revision), checkpoint].slice(-50);
    return draft;
  });
}

export function recordOperationOutcome(
  record: DesignRecord,
  entry: Omit<ExecutedOperationRecord, "executedAt">,
): DesignRecord {
  return updateDesignRecord(record, (draft) => {
    draft.operations.push({ ...entry, executedAt: nowIso() });
    if (entry.status === "accepted") {
      draft.sceneRevision = entry.sceneRevision;
      draft.modifications.push({
        id: `mod-${randomUUID().slice(0, 8)}`,
        operationId: entry.operationId,
        status: "accepted",
        actor: entry.actor,
        summary: entry.rationale ?? `${entry.toolName} accepted`,
        affectedElementIds: entry.affectedElementIds,
        previousRevision: entry.previousRevision,
        sceneRevision: entry.sceneRevision,
        recordedAt: nowIso(),
      });
    } else if (entry.status === "rejected" || entry.status === "failed") {
      draft.modifications.push({
        id: `mod-${randomUUID().slice(0, 8)}`,
        operationId: entry.operationId,
        status: "rejected",
        actor: entry.actor,
        summary: `${entry.toolName} ${entry.status}`,
        reason: entry.error?.slice(0, 400),
        affectedElementIds: entry.affectedElementIds,
        previousRevision: entry.previousRevision,
        sceneRevision: draft.sceneRevision,
        recordedAt: nowIso(),
      });
    }
    return draft;
  });
}

export function findingSignature(category: string, elementIds: readonly string[], message: string): string {
  const normMsg = message.toLowerCase().replace(/\d+(?:\.\d+)?/g, "#").replace(/\s+/g, " ").trim().slice(0, 80);
  return `${category}:${[...elementIds].sort().slice(0, 4).join(",")}:${normMsg}`;
}

export function recordInspection(
  record: DesignRecord,
  report: InspectionReport,
  sceneRevision: number,
  options: { extraFindings?: Omit<CategorizedFinding, "id" | "sceneRevision" | "signature">[] } = {},
): DesignRecord {
  const mapped: CategorizedFinding[] = report.findings.map((f) => {
    const kind: FindingKind =
      f.category === "invalid-geometry" || f.category === "wall-junction" || f.category === "opening-host" ||
      f.category === "blocked-circulation" || f.category === "inconsistent-levels" || f.category === "unintended-intersection" ||
      f.category === "disconnected-assembly"
        ? "measured_defect"
        : f.category === "missing-functional-space" || f.category === "reference-deviation"
          ? "violated_requirement"
          : f.category === "spatial-proportion" || f.category === "missing-surfaces" || f.category === "missing-detail" || f.category === "roof-relationship"
            ? "design_weakness"
            : "unverified_assumption";
    return {
      id: `fnd-${randomUUID().slice(0, 8)}`,
      sceneRevision,
      kind,
      category: f.category,
      severity: f.severity,
      message: f.message.slice(0, 500),
      elementIds: [...f.elementIds],
      basis: f.basis,
      signature: findingSignature(f.category, f.elementIds, f.message),
    };
  });
  for (const extra of options.extraFindings ?? []) {
    mapped.push({
      ...extra,
      id: `fnd-${randomUUID().slice(0, 8)}`,
      sceneRevision,
      signature: findingSignature(extra.category, extra.elementIds, extra.message),
    });
  }
  const activeSigs = new Set(mapped.map((f) => f.signature));
  return updateDesignRecord(record, (draft) => {
    // Mark prior unresolved findings whose signature disappeared at this revision as resolved.
    for (const prior of draft.findings) {
      if (prior.resolvedAtRevision === undefined && prior.sceneRevision < sceneRevision && !activeSigs.has(prior.signature)) {
        prior.resolvedAtRevision = sceneRevision;
      }
    }
    const existingKeys = new Set(draft.findings.map((f) => `${f.sceneRevision}::${f.signature}`));
    const fresh = mapped.filter((f) => {
      const key = `${f.sceneRevision}::${f.signature}`;
      if (existingKeys.has(key)) return false;
      existingKeys.add(key);
      return true;
    });
    draft.findings = [...draft.findings, ...fresh].slice(-400);
    return draft;
  });
}

export function recordVisualEvidence(
  record: DesignRecord,
  view: Omit<VisualEvidenceRecord, "id" | "capturedAt" | "imageSha256"> & { base64Data: string; id?: string },
): DesignRecord {
  const imageSha256 = hashHex(view.base64Data);
  const { base64Data: _ignored, ...rest } = view;
  void _ignored;
  return updateDesignRecord(record, (draft) => {
    draft.visualEvidence.push({
      ...rest,
      id: rest.id ?? `view-${randomUUID().slice(0, 8)}`,
      imageSha256,
      capturedAt: nowIso(),
    });
    return draft;
  });
}

export function addProposal(
  record: DesignRecord,
  proposal: Omit<ProposedCorrection, "id" | "recordedAt" | "status"> & { id?: string },
): DesignRecord {
  return updateDesignRecord(record, (draft) => {
    draft.proposals.push({
      ...proposal,
      id: proposal.id ?? `prop-${randomUUID().slice(0, 8)}`,
      status: "pending",
      recordedAt: nowIso(),
    });
    return draft;
  });
}

export function resolveProposalStatus(
  record: DesignRecord,
  proposalId: string,
  status: Exclude<ProposedCorrection["status"], "pending">,
  detail?: { reason?: string; resultingRevision?: number },
): DesignRecord {
  return updateDesignRecord(record, (draft) => {
    const target = draft.proposals.find((p) => p.id === proposalId);
    if (target) {
      target.status = status;
      if (detail?.reason) target.reason = detail.reason.slice(0, 400);
      if (detail?.resultingRevision !== undefined) target.resultingRevision = detail.resultingRevision;
    }
    return draft;
  });
}

/**
 * Restore an earlier snapshot revision safely: validates geometry, preserves confirmed/observed
 * architecture, and writes a new monotonically increasing revision so history is never overwritten.
 */
export function restoreDesignRevision(
  record: DesignRecord,
  currentGeometry: Geometry,
  targetRevision: number,
  options: { removals?: string[]; actor?: ActorKind } = {},
): { ok: true; record: DesignRecord; geometry: Geometry; changed: string[] } | { ok: false; error: string; lost?: string[] } {
  const checkpoint = record.revisions.find((r) => r.revision === targetRevision);
  if (!checkpoint?.snapshot) {
    return { ok: false, error: `Revision ${targetRevision} does not have a restorable snapshot.` };
  }
  const validation = validateGeometry(checkpoint.snapshot);
  if (!validation.ok) {
    return { ok: false, error: `Revision ${targetRevision} fails geometry validation: ${validation.errors[0]?.message ?? "invalid"}.` };
  }
  const preserved = preserveConfirmed(currentGeometry, checkpoint.snapshot, options.removals ?? []);
  if (!preserved.ok) {
    return {
      ok: false,
      lost: preserved.lost,
      error: `Restoring revision ${targetRevision} would remove confirmed elements (${preserved.lost.join(", ")}).`,
    };
  }
  const changed = changedTargets(currentGeometry, checkpoint.snapshot);
  const nextRevision = (currentGeometry.revision ?? record.sceneRevision) + 1;
  const restoredGeometry: Geometry = { ...structuredClone(checkpoint.snapshot), revision: nextRevision };
  let updated = recordRevisionCheckpoint(record, {
    geometry: restoredGeometry,
    stage: record.stage,
    actor: options.actor ?? "user",
    summary: `Restored revision ${targetRevision} as revision ${nextRevision}`,
    includeSnapshot: true,
  });
  updated = recordDesignDecision(updated, {
    stage: record.stage,
    actor: options.actor ?? "user",
    title: `Restore revision ${targetRevision}`,
    explanation: `Restored accepted geometry snapshot from revision ${targetRevision} while keeping confirmed architecture intact.`,
    source: `revision_checkpoint:${targetRevision}`,
    status: "accepted",
    affectedElementIds: changed.slice(0, 200),
    sceneRevision: nextRevision,
    evidence: [{ kind: "rationale", refId: `rev-${targetRevision}`, summary: checkpoint.summary }],
  });
  return { ok: true, record: updated, geometry: restoredGeometry, changed };
}

export function serializeDesignRecord(record: DesignRecord): string {
  const verified = DesignRecord.parse(record);
  if (!verifyRecordIntegrity(verified)) {
    throw new Error("Refusing to serialize a design record that failed integrity verification.");
  }
  return JSON.stringify(verified);
}

export function parseDesignRecord(
  raw: unknown,
  expectedOwner?: { userId: string; projectId?: string | null; conversationId?: string },
): { ok: true; record: DesignRecord } | { ok: false; error: string } {
  let obj: unknown = raw;
  if (typeof raw === "string") {
    try { obj = JSON.parse(raw); } catch { return { ok: false, error: "Design record is not valid JSON." }; }
  }
  const parsed = DesignRecord.safeParse(obj);
  if (!parsed.success) {
    return { ok: false, error: `Invalid design record schema: ${parsed.error.issues[0]?.message ?? "unknown"}.` };
  }
  if (!verifyRecordIntegrity(parsed.data)) {
    return { ok: false, error: "Design record integrity digest mismatch." };
  }
  if (expectedOwner) {
    if (parsed.data.userId !== expectedOwner.userId) {
      return { ok: false, error: "Design record does not belong to the requesting user." };
    }
    if (expectedOwner.projectId !== undefined && parsed.data.projectId !== expectedOwner.projectId) {
      return { ok: false, error: "Design record does not belong to the requesting project." };
    }
    if (expectedOwner.conversationId !== undefined && parsed.data.conversationId !== expectedOwner.conversationId) {
      return { ok: false, error: "Design record does not belong to the requesting conversation." };
    }
  }
  return { ok: true, record: parsed.data };
}

/** Interoperability bridge into Studio's existing ArchitecturalDraft persistence shape. */
export function designRecordToDraftPatch(record: DesignRecord): z.infer<typeof ArchitecturalDraft> {
  const unresolved = [
    ...record.unresolvedQuestions.filter((q) => q.status === "open").map((q) => q.question),
    ...record.findings.filter((f) => f.resolvedAtRevision === undefined && f.severity !== "note").map((f) => f.message),
  ].slice(0, 60);
  return ArchitecturalDraft.parse({
    ...(record.spatialProgram ? { spatialProgram: record.spatialProgram } : {}),
    ...(record.constructionPlan ? { plan: record.constructionPlan } : {}),
    ...(record.drawingReferences.length
      ? {
          imageReferences: record.drawingReferences.slice(0, 4).map((d) => ({
            id: d.id,
            name: d.name,
            mime: d.mime,
          })),
        }
      : {}),
    workflow: {
      completed: [...new Set(record.decisions.filter((d) => d.status === "accepted").map((d) => d.title))].slice(0, 14),
      next: record.stage,
      unresolved,
    },
  });
}

export function activeOperationsAsModelOps(record: DesignRecord): ModelOperation[] {
  return record.operations
    .filter((o) => o.status === "accepted" && Array.isArray(o.operations))
    .flatMap((o) => o.operations as ModelOperation[]);
}
