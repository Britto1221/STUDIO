import { inspectModel, type InspectionReport } from "@/lib/architecture/inspect";
import { retrieveContextualKnowledge } from "@/lib/architecture/knowledge";
import type { Form } from "@/lib/geometry/form-schema";
import { retrieveReferenceIntelligence } from "@/lib/architecture/reference-index";
import { describePrecedents, precedentsForText } from "@/lib/architecture/precedents";
import { describeMonuments, retrieveMonuments } from "@/lib/architecture/monuments";
import { applyOperations, type ModelOperation } from "@/lib/model/operations";
import { compileConstruction } from "./construction";
import type { ConstructionPlan } from "./construction-schema";
import type { Geometry, SketchModel, SpecFact } from "./schemas";
import type { SpatialProgram } from "./spatial-program";
import { executeArchitecturalTool, type ArchitecturalToolContext, type ToolCallResult } from "./tools";

export type ConstructionPipelineResult =
  | {
      ok: true;
      geometry: Geometry;
      inspection: InspectionReport;
      issues: string[];
      appliedFixes: string[];
    }
  | {
      ok: false;
      geometry: null;
      inspection: null;
      issues: string[];
      appliedFixes: string[];
    };

/**
 * Compile one ConstructionPlan into 3D geometry, run unified architectural self-inspection,
 * and apply bounded non-destructive targeted fixes to inferred/proposed elements only.
 */
export function compileAndInspectConstruction(
  plan: ConstructionPlan,
  sourceCount: number,
  facts: SpecFact[] = [],
  options: { reference?: SketchModel; aspect?: number; maxIterations?: number; spatialProgram?: SpatialProgram } = {},
): ConstructionPipelineResult {
  const compiled = compileConstruction(plan, sourceCount, facts, options.spatialProgram);
  if (!compiled.geometry) {
    return { ok: false, geometry: null, inspection: null, issues: compiled.issues, appliedFixes: [] };
  }

  const spatialProgram = options.spatialProgram;
  let geometry = compiled.geometry;
  let inspection = inspectModel(geometry, { reference: options.reference, aspect: options.aspect, spatialProgram });
  const appliedFixes: string[] = [];
  const maxPasses = Math.max(0, Math.min(options.maxIterations ?? 1, 2));
  const explicitFacade = new Set(Object.keys(plan.design?.facade ?? {}));

  for (let pass = 0; pass < maxPasses; pass++) {
    const safeOps: ModelOperation[] = [];
    for (const finding of inspection.findings) {
      // Sketch alignment can flag walls missing from a drawing. The verifier's removal proposals require consent.
      if (finding.category === "reference-deviation" || finding.basis === "confirmed" || finding.basis === "observed" || !finding.fix?.length) continue;
      for (const op of finding.fix) {
        if (op.kind === "set_facade" && (op.wallId ? false : explicitFacade.has(op.facadeField))) continue;
        if (op.kind === "set_facade" && geometry.facade?.provenance === "confirmed" && !op.wallId) continue;
        safeOps.push(op);
      }
    }
    if (!safeOps.length) break;
    const prevFacadeProvenance = geometry.facade?.provenance;
    const next = applyOperations(geometry, safeOps);
    if (!next.ok) break;
    geometry = prevFacadeProvenance && prevFacadeProvenance !== "confirmed" && next.model.facade
      ? { ...next.model, facade: { ...next.model.facade, provenance: prevFacadeProvenance } }
      : next.model;
    for (const step of next.applied) appliedFixes.push(step.summary);
    inspection = inspectModel(geometry, { reference: options.reference, aspect: options.aspect, spatialProgram });
  }

  return { ok: true, geometry, inspection, issues: compiled.issues, appliedFixes };
}

/** Retrieve bounded architectural knowledge, reference blueprints, BIM principles, and precedents. */
export function deriveKnowledgeContext(input: {
  text: string;
  include?: string[];
  styles?: string[];
  typology?: string;
  requirements?: string[];
  selectedForms?: Form[];
  missing?: string[];
  findings?: string[];
  knowledgeChars?: number;
  precedentChars?: number;
  referenceChars?: number;
}) {
  const knowledge = retrieveContextualKnowledge({ query: input.text, include: input.include, typology: input.typology, styles: input.styles,
    requirements: input.requirements, selectedForms: input.selectedForms, missing: input.missing,
    findings: input.findings, maxChars: input.knowledgeChars ?? 2400 });
  const references = retrieveReferenceIntelligence(input.text, {
    styles: input.styles,
    maxChars: input.referenceChars ?? 1600,
  });
  const precedents = precedentsForText(input.text, input.styles ?? [], 2);
  const precedentDigest = describePrecedents(precedents, input.precedentChars ?? 1200);
  const monuments = retrieveMonuments(input.text);
  const combinedKnowledge = [knowledge.digest, references.digest, describeMonuments(monuments)].filter(Boolean).join("\n\n");
  return {
    knowledge,
    references,
    precedents,
    monuments,
    knowledgeDigest: combinedKnowledge || undefined,
    referenceDigest: references.digest || undefined,
    precedentDigest: precedentDigest || undefined,
  };
}

export type ToolRunnerCall = { name: string; args: Record<string, unknown> };
export type ToolLoopRunner = (
  prompt: string,
  dispatch: (call: ToolRunnerCall) => ToolCallResult,
  maxTurns: number,
) => Promise<{ summary?: string; tokensIn: number | null; tokensOut: number | null }>;

export type ToolPipelineResult = {
  plan: ConstructionPlan | null;
  geometry: Geometry | null;
  inspection: InspectionReport | null;
  issues: string[];
  appliedFixes: string[];
  toolLog: { name: string; ok: boolean }[];
  summary: string;
  tokensIn: number | null;
  tokensOut: number | null;
};

/**
 * Bounded agentic reasoning loop: lets an AI caller inspect references, query architectural
 * knowledge & precedents, compose reusable assemblies, execute construction programs, inspect
 * resulting 3D geometry, and apply targeted repairs inside deterministic schema guardrails.
 */
export async function runArchitecturalPipeline(input: {
  prompt: string;
  context: ArchitecturalToolContext;
  runner: ToolRunnerCall[] | ToolLoopRunner;
  maxTurns?: number;
}): Promise<ToolPipelineResult> {
  const maxTurns = Math.max(1, Math.min(input.maxTurns ?? 4, 6));
  const toolLog: { name: string; ok: boolean }[] = [];
  const ctx: ArchitecturalToolContext = { ...input.context };

  const dispatch = (call: ToolRunnerCall): ToolCallResult => {
    const res = executeArchitecturalTool(call.name, call.args, ctx);
    toolLog.push({ name: call.name, ok: res.ok });
    return res;
  };

  let summary = "";
  let tokensIn: number | null = null;
  let tokensOut: number | null = null;

  if (Array.isArray(input.runner)) {
    for (const call of input.runner.slice(0, maxTurns * 4)) dispatch(call);
  } else {
    const res = await input.runner(input.prompt, dispatch, maxTurns);
    summary = res.summary ?? "";
    tokensIn = res.tokensIn;
    tokensOut = res.tokensOut;
  }

  if (ctx.model) {
    const inspection = inspectModel(ctx.model, {
      reference: ctx.reference,
      aspect: ctx.aspect,
      spatialProgram: ctx.spatialProgram,
    });
    return {
      plan: ctx.compiledPlan ?? null,
      geometry: ctx.model,
      inspection,
      issues: [],
      appliedFixes: [],
      toolLog,
      summary,
      tokensIn,
      tokensOut,
    };
  }

  if (ctx.plan) {
    const compiled = compileAndInspectConstruction(ctx.plan, ctx.sourceCount, ctx.facts ?? [], {
      reference: ctx.reference,
      aspect: ctx.aspect,
      spatialProgram: ctx.spatialProgram,
    });
    return {
      plan: ctx.plan,
      geometry: compiled.geometry,
      inspection: compiled.inspection,
      issues: compiled.issues,
      appliedFixes: compiled.appliedFixes,
      toolLog,
      summary,
      tokensIn,
      tokensOut,
    };
  }

  return {
    plan: null,
    geometry: null,
    inspection: null,
    issues: ["No construction program or compiled geometry was produced during the tool session."],
    appliedFixes: [],
    toolLog,
    summary,
    tokensIn,
    tokensOut,
  };
}
