import "server-only";
import { createHmac, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import type { Part } from "@google/genai";
import { z } from "zod";
import { aiConfig, isSupabaseConfigured, type AiConfig } from "@/lib/env";
import { isAllowedSameOrigin } from "@/lib/security/origin";
import { sniffMime } from "@/lib/security/file-signature";
import { rpcWithTransientRetry } from "@/lib/supabase/rpc";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { checkPromptConstraints, compileCorrection, compilePrompt } from "@/lib/vision/compiler";
import { DELIVERABLES, PROJECT_GEOMETRY_KEY, deliveryDirections, intendedDeliverables, unseenGeometryNote } from "@/lib/vision/deliverables";
import { loadConfirmedDesignFacts } from "@/features/projects/specs";
import {
  AnalyzeRequest, MAX_ANALYSIS_IMAGE_BYTES, MAX_VISION_REQUEST_BYTES, RefineRequest, ResolveRequest, VerifyRequest,
  type AnalysisImage, type VisionResponse,
} from "@/lib/vision/requests";
import { callsFor, FULL_RECOGNITION_CALLS, planRecognition, recognitionSources } from "@/lib/vision/allocation";
import { applyJointReading } from "@/lib/vision/joint";
import { attachRecognisedElements } from "@/lib/vision/recognition";
import { reconcileAnalysis } from "@/lib/vision/reconcile";
import { resolveDesignSpec } from "@/lib/vision/resolution";
import { buildVisionPlan } from "@/lib/vision/plan";
import { Analysis, AnalysisProviderSchema, CompiledPrompt, Depth, DesignSpec, Element, Geometry, SpecFact, VerificationReport } from "@/lib/vision/schemas";
import { describeModel, INTERPRETER_SYSTEM, OperationPlan, sanitisePlan } from "@/lib/model/operations";
import { AI_ERROR_CODES, AiError, canonicalJson, HTTP_STATUS, requestHash, sha256, type AiKind } from "./policy";
import { ANALYZE_SYSTEM, FLOOR_PLAN_SYSTEM, REFINE_SYSTEM, RESOLVE_SYSTEM, VERIFY_SYSTEM } from "./prompts";
import { ProviderAttemptError, ProviderOutputError } from "./provider";
import { analyzeDrawingWithClaude } from "@/lib/claude/vision-analysis";
import { estimateGeminiCostUsd } from "./pricing";
import { readJointly } from "./joint";
import { elementsFromLayout } from "@/lib/vision/layout-elements";
import type { PlanLayout } from "@/lib/vision/layout-schema";
import { snapLayoutToEvidence, type SupportingWallCandidate } from "@/lib/vision/pixel-snap";
import { applyReview, readLayout, reviewCall } from "./layout";
import { elementsFromRecognition, RECOGNITION_BUDGET, recogniseDrawing, sourceFromBase64, type ModelCall } from "./recognition";
import { inspectModel } from "@/lib/architecture/inspect";
import { deriveKnowledgeContext } from "@/lib/vision/pipeline";
import { estimateVisionCost, visionAnalysisConfig, type VisionAnalysisConfig } from "@/lib/vision/analysis-provider";
import { generateOpenAiAnalysis } from "@/lib/vision/openai-analysis";

type DbClient = Awaited<ReturnType<typeof supabaseServer>>;
type Config = Extract<AiConfig, { enabled: true }> & {
  provider?: "openai" | "gemini";
  pricing?: VisionAnalysisConfig["pricing"];
};
type LabeledImage = { name: string; image: AnalysisImage };
type ModelInput<TModel, TResult> = {
  text: unknown;
  images?: LabeledImage[];
  profile?: "floor-plan";
  /** Recognition model calls with budget, cache and seal; null when recognition is off. */
  finish: (data: TModel, passes: Passes | null) => TResult | Promise<TResult>;
};
/** `pass` runs one recognition call; `layout`, when the walls-first reading is on, one layout call on its own model. */
type Passes = { pass: ModelCall; layout: ModelCall | null };

const reservation = z.discriminatedUnion("action", [
  z.object({ action: z.literal("call"), requestId: z.uuid(), today: z.number(), session: z.number() }),
  z.object({ action: z.literal("cached"), response: z.unknown(), today: z.number(), session: z.number() }),
  z.object({ action: z.enum(AI_ERROR_CODES), retryAfter: z.number().positive().optional() }),
]);
const sealedResponse = z.object({ data: z.unknown(), seal: z.string() });
const dbError = () => new AiError("provider_error", "The AI request could not be recorded. Try again or continue manually.");
const badRequest = () => new AiError("bad_request", "Check that your Vision session has valid inputs and images.");
const invalidResult = () => new AiError("invalid_output", "The AI result failed validation. Try again or keep the original result.");

async function readBoundedJson(request: Request): Promise<unknown> {
  const declaredSize = Number(request.headers.get("content-length") ?? 0);
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")
    || declaredSize > MAX_VISION_REQUEST_BYTES || !isAllowedSameOrigin(request) || !request.body) throw badRequest();
  const reader = request.body.getReader();
  const pieces: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_VISION_REQUEST_BYTES) {
        await reader.cancel();
        throw badRequest();
      }
      pieces.push(value);
    }
    return JSON.parse(Buffer.concat(pieces, size).toString("utf8"));
  } catch {
    throw badRequest();
  } finally {
    reader.releaseLock();
  }
}

function checkedImage(image: AnalysisImage) {
  const bytes = Buffer.from(image.data, "base64");
  if (bytes.length > MAX_ANALYSIS_IMAGE_BYTES || bytes.toString("base64") !== image.data || sniffMime(bytes) !== image.mime) {
    throw new AiError("bad_request", "Use valid JPEG, PNG or WebP analysis copies up to 1.5 MB each.");
  }
  return bytes;
}

async function loadContext(sb: DbClient, userId: string, sessionId: string) {
  const [profile, session] = await Promise.all([
    sb.from("profiles").select("ai_enabled, ai_consent_at").eq("id", userId).maybeSingle(),
    sb.from("vision_sessions").select("project_id,instruction,depth").eq("id", sessionId).eq("user_id", userId).maybeSingle(),
  ]);
  if (profile.error || session.error) throw dbError();
  if (!profile.data?.ai_enabled) throw new AiError("ai_disabled", "Enable AI in Settings to use Vision.");
  if (!profile.data.ai_consent_at) throw new AiError("consent_required", "Review and accept AI data use before sending images.");
  if (!session.data) throw badRequest();
  const context = { instruction: String(session.data.instruction ?? ""), depth: Depth.catch("guided").parse(session.data.depth) };
  if (!session.data.project_id) return { ...context, facts: [] as SpecFact[], hasModel: false };
  const [facts, model] = await Promise.all([
    loadConfirmedDesignFacts(sb, session.data.project_id, userId).catch(() => { throw dbError(); }),
    sb.from("project_specs").select("key").eq("project_id", session.data.project_id).eq("user_id", userId)
      .eq("key", PROJECT_GEOMETRY_KEY).maybeSingle(),
  ]);
  if (model.error) throw dbError();
  return { ...context, facts, hasModel: model.data !== null };
}

function seal(apiKey: string, namespace: string, input: string) {
  return createHmac("sha256", apiKey).update(`studio-k/vision/${namespace}\n${input}`).digest("hex");
}

async function finishRequest(
  sb: DbClient, id: string, token: string, model: string,
  options: { data?: { data: unknown; seal: string }; error?: string; tokensIn?: number | null; tokensOut?: number | null; thinkingTokens?: number | null; pricing?: VisionAnalysisConfig["pricing"] },
) {
  const finishArgs = {
    p_id: id,
    p_token: token,
    p_response: options.data ?? null,
    p_error: options.error ?? null,
    p_tokens_in: options.tokensIn ?? null,
    p_tokens_out: options.tokensOut ?? null,
    p_thinking_tokens: options.thinkingTokens ?? null,
    p_cost_usd: options.pricing
      ? estimateVisionCost(options.pricing, options)
      : estimateGeminiCostUsd(model, { tokensIn: options.tokensIn ?? null, tokensOut: options.tokensOut ?? null, thinkingTokens: options.thinkingTokens ?? null }),
  };
  const completed = await rpcWithTransientRetry((retrying) => sb.rpc("finish_vision_request", retrying ? { ...finishArgs, p_idempotent: true } : finishArgs));
  if (completed.error || completed.data !== true) throw dbError();
}

type Claim = Extract<z.infer<typeof reservation>, { action: "call" | "cached" }>;
type AnalysisData = z.infer<typeof Analysis>;
const PASS_MAX_OUTPUT_TOKENS = 8_000;
// A single plan needs traced elements and evidence, not a separate conceptual construction plan.
const FloorPlanPromptSchema = AnalysisProviderSchema.omit({
  construction: true, intent: true, planRegistrations: true, nonArchitecturalMarks: true,
});
/** A dense plan's walls, labels and stairs, plus the thinking a stronger model spends before answering. */
const LAYOUT_MAX_OUTPUT_TOKENS = 32_000;

/** Reserves one model call for metering and duplicate suppression. */
async function reserve(sb: DbClient, config: Config, sessionId: string, kind: AiKind, hash: string, token: string, timeoutMs: number): Promise<Claim> {
  const attemptId = randomUUID();
  const reserveArgs = {
    p_session_id: sessionId,
    p_kind: kind,
    p_hash: hash,
    p_model: config.model,
    p_pending_seconds: Math.min(600, Math.max(60, Math.ceil(timeoutMs / 1000) + 5)),
    p_completion_hash: sha256(token),
    p_attempt_id: attemptId,
  };
  const { data, error } = await rpcWithTransientRetry(() => sb.rpc("reserve_vision_request", reserveArgs));
  const parsed = reservation.safeParse(data);
  if (error || !parsed.success) throw dbError();
  const claim = parsed.data;
  if (claim.action !== "call" && claim.action !== "cached") {
    const messages: Partial<Record<typeof claim.action, string>> = {
      rate_limited: "This AI request is already running. Give it a moment before retrying.",
      ai_disabled: "Enable AI in Settings to use Gemini.",
      consent_required: "Review and accept Gemini data use before sending images.",
      unauthenticated: "Sign in to use Studio Vision.",
    };
    throw new AiError(claim.action, messages[claim.action] ?? badRequest().message, claim.retryAfter);
  }
  return claim;
}

/**
 * One recognition pass as its own reserved, cached and sealed request. Each pass is a model call, so each
 * one has its own informational usage entry.
 */
function passModelCall(args: {
  sb: DbClient; userId: string; sessionId: string; config: Config; requestSignal: AbortSignal;
  /** The layout call's own limits: a longer wait and answer, ended in time for the route to finish. */
  limits?: { timeoutMs: number; maxOutputTokens: number; deadline: number };
}): ModelCall {
  const { sb, userId, sessionId, config, limits } = args;
  return async ({ system, prompt, schema, images }) => {
    const timeoutMs = limits ? Math.min(limits.timeoutMs, limits.deadline - Date.now()) : Math.min(config.timeoutMs, 50_000);
    if (timeoutMs < 20_000) throw new ProviderAttemptError({ code: "timeout", retryable: false });
    const hash = seal(config.apiKey, "pass", `${userId}\n${requestHash("analyze", config.model, {
      system, schemaVersion: 2, prompt, images: images.map((image) => image.label),
    }, images.map((image) => image.bytes))}`);
    const responseSeal = (data: unknown) => seal(config.apiKey, "pass-result", `${userId}\n${hash}\n${canonicalJson(data)}`);
    const token = randomUUID();
    const claim = await reserve(sb, config, sessionId, "analyze", hash, token, timeoutMs);
    if (claim.action === "cached") {
      const saved = sealedResponse.safeParse(claim.response);
      if (!saved.success || saved.data.seal !== responseSeal(saved.data.data)) throw invalidResult();
      const valid = schema.safeParse(saved.data.data);
      if (!valid.success) throw invalidResult();
      return valid.data;
    }
    const signal = AbortSignal.any([args.requestSignal, AbortSignal.timeout(timeoutMs)]);
    const parts: Part[] = [{ text: prompt }, ...images.flatMap((image) => [
      { text: image.label }, { inlineData: { mimeType: "image/jpeg", data: image.bytes.toString("base64") } },
    ])];
    try {
      const claudeRes = await analyzeDrawingWithClaude({
        system,
        promptText: prompt,
        images: images.map((image) => ({ mimeType: "image/jpeg" as const, data: image.bytes.toString("base64") })),
        schema,
        signal,
      });
      await finishRequest(sb, claim.requestId, token, claudeRes.config.modelId, {
        data: { data: claudeRes.data, seal: responseSeal(claudeRes.data) },
        tokensIn: claudeRes.usage.inputTokens,
        tokensOut: claudeRes.usage.outputTokens,
        thinkingTokens: 0,
      });
      return claudeRes.data;
    } catch (failure) {
      await finishRequest(sb, claim.requestId, token, config.model, { error: failure instanceof AiError ? failure.code : "invalid_output",
        ...(failure instanceof ProviderOutputError ? failure.usage : {}) });
      throw failure;
    }
  };
}

/**
 * Replaces the single call's elements of each plan reference with its recognised elements, then reads all references
 * together, within the per-analysis maximum. Duplicate photographs reuse their drawing's recognition. A failed reference keeps the
 * single call's elements and says so.
 */
const REVIEW_TRIGGER_ISSUES = new Set<PlanLayout["issues"][number]["kind"]>([
  "no_rooms",
  "open_end",
  "several_names",
  "label_outside",
]);

function needsLayoutReview(layout: PlanLayout): boolean {
  return layout.rooms.length === 0 || layout.issues.some((issue) => REVIEW_TRIGGER_ISSUES.has(issue.kind));
}

export async function withRecognition(
  analysis: AnalysisData, images: AnalysisImage[], passes: Passes | null,
  options: { duplicates: { a: number; b: number }[]; supportingEvidence?: SupportingWallCandidate[] },
): Promise<AnalysisData> {
  if (!passes || images.length === 0) return analysis;
  const { pass } = passes;
  const layouts: PlanLayout[] = [];
  const allowance = RECOGNITION_BUDGET.maxCalls - 1;
  const plan = planRecognition({ indexes: recognitionSources(analysis, images.length), duplicates: options.duplicates, referenceCount: images.length, allowance });
  const limitations: string[] = [...plan.notes];
  const replaced = new Set<number>();
  const recognised: Element[] = [];
  const confirmedLabels = analysis.elements
    .filter((element) => element.provenance === "confirmed")
    .map((element) => element.label);
  let remaining = allowance;
  // Maximum ONE automatic review call per complete recognition operation across all references.
  let reviewBudgetRemaining = 1;
  for (const [position, index] of plan.jobs.entries()) {
    const calls = callsFor({ remaining, laterJobs: plan.jobs.length - position - 1, jointCalls: plan.jointCalls, perReference: RECOGNITION_BUDGET.maxCalls - 1 });
    if (calls < 2) {
      limitations.push(`Reference ${index + 1} kept the single analysis elements: no calls were left for it.`);
      continue;
    }
    // Walls first: one call reads the drawing's walls, curved walls, labels, openings and stairs; if incomplete,
    // at most one bounded review pass per operation inspects the red-line overlay before room extraction runs again.
    if (passes.layout) {
      remaining -= 1;
      try {
        const { planLayout, readingOf } = await import("@/lib/vision/layout");
        const source = await sourceFromBase64(images[index].data);
        const aspect = source.size.width / source.size.height;
        const initialLayout = planLayout(await readLayout(source, passes.layout), index, aspect);
        let activeLayout = initialLayout;
        let reviewNote = "";

        if (needsLayoutReview(initialLayout)) {
          if (reviewBudgetRemaining > 0 && remaining >= 1 && calls - 1 >= 1) {
            reviewBudgetRemaining -= 1;
            remaining -= 1;
            try {
              const rawReview = await passes.layout(await reviewCall(source, initialLayout, {
                issues: initialLayout.issues.map((issue) => `${issue.kind}: ${issue.detail}`),
                excludedZoneCount: initialLayout.excludedZones?.length ?? 0,
                confirmedLabels,
              }));
              const applied = applyReview(initialLayout, rawReview);
              if (applied.added === 0 && applied.removed === 0) {
                reviewNote = " (reviewed: no wall changes applied)";
              } else {
                const revisedLayout = planLayout(applied.reading, index, aspect);
                if (initialLayout.rooms.length > 0 && revisedLayout.rooms.length === 0) {
                  reviewNote = " (review rejected: revised walls enclosed no spaces; initial reading kept)";
                } else {
                  activeLayout = revisedLayout;
                  reviewNote = ` (reviewed: +${applied.added}/-${applied.removed} walls)`;
                }
              }
            } catch {
              reviewNote = " (review failed; initial reading kept)";
            }
          } else if (reviewBudgetRemaining === 0) {
            reviewNote = " (review skipped: operation review budget exhausted)";
          }
        }

        const detectedSubPlans = activeLayout.subPlans ?? [];
        const floorSubPlans = detectedSubPlans.filter((sp) => (sp.drawingKind ?? "floor_plan") === "floor_plan");
        const nonPlanSubPlans = detectedSubPlans.filter((sp) => sp.drawingKind && sp.drawingKind !== "floor_plan");

        // Phase 3: Conservative pixel alignment for single-plan primary references only.
        // Never apply full-sheet OpenCV evidence across multi-plan sheets (Phase 4A safety).
        if (index === 0 && floorSubPlans.length <= 1 && options.supportingEvidence?.length && activeLayout.walls.length > 0) {
          const snapResult = snapLayoutToEvidence(readingOf(activeLayout), options.supportingEvidence);
          if (snapResult.snappedCount > 0) {
            try {
              const snappedLayout = planLayout(snapResult.reading, index, aspect);
              const openCount = (l: PlanLayout) => l.issues.filter((issue) => issue.kind === "open_end").length;
              const preservedRooms = snappedLayout.rooms.length >= activeLayout.rooms.length;
              const preservedConnectivity = openCount(snappedLayout) <= openCount(activeLayout);
              if (preservedRooms && preservedConnectivity) {
                activeLayout = snappedLayout;
                reviewNote += ` (pixel-aligned ${snapResult.snappedCount} walls)`;
              } else {
                reviewNote += " (pixel-snap rejected: preserved initial layout)";
              }
            } catch {
              reviewNote += " (pixel-snap failed: preserved initial layout)";
            }
          }
        }

        if (floorSubPlans.length > 1) {
          limitations.push(`Multi-plan sheet detected (${floorSubPlans.length} floor plans: ${floorSubPlans.map((p) => p.level || p.id).join(", ")}); independent sub-plan extraction is deferred to Phase 4B.`);
        } else if (detectedSubPlans.length > 0 && floorSubPlans.length === 0) {
          limitations.push(`No floor_plan regions detected on sheet (found: ${nonPlanSubPlans.map((p) => p.drawingKind).join(", ")}); geometry not constructed from non-plan drawings.`);
        }

        if (activeLayout.rooms.length) {
          layouts.push(activeLayout);
          replaced.add(index);
          recognised.push(...elementsFromLayout(activeLayout));
          const open = activeLayout.issues.filter((issue) => issue.kind !== "open_end").length;
          limitations.push(`Reference ${index + 1} was read walls first: ${activeLayout.rooms.length} spaces between ${activeLayout.walls.length} walls${reviewNote}${open ? `, ${open} to review in the 2D plan` : ""}.`);
          continue;
        }
        limitations.push(`The walls read from reference ${index + 1} enclose no spaces${reviewNote}, so it was read label by label.`);
      } catch {
        limitations.push(`The walls of reference ${index + 1} could not be read, so it was read label by label.`);
      }
      if (calls - 1 < 2) continue;
    }
    try {
      const result = await recogniseDrawing(await sourceFromBase64(images[index].data), pass, passes.layout ? calls - 1 : calls, calls < FULL_RECOGNITION_CALLS);
      remaining -= result.calls;
      limitations.push(...result.limitations);
      if (result.elements.length === 0) {
        limitations.push(`Recognition found no elements in reference ${index + 1}, so the single analysis elements are shown.`);
        continue;
      }
      replaced.add(index);
      recognised.push(...elementsFromRecognition(result, index));
    } catch {
      remaining -= 1;
      limitations.push(`Multipass recognition could not complete for reference ${index + 1}, so the single analysis elements are shown.`);
    }
  }
  // A duplicate photograph keeps no elements of its own once its drawing is recognised: they would be the same elements twice.
  for (const { index, of } of plan.reused) if (replaced.has(of)) replaced.add(index);
  const supplementary = analysis.elements.filter((element) => layouts.some((layout) => layout.imageIndex === (element.imageIndex ?? 0))
    && element.shape && /\b(pergola|canopy|trellis|column|pillar)s?\b/i.test(element.type));
  const merged = replaced.size === 0 ? analysis : mergeRecognised(analysis, [...recognised, ...supplementary], replaced);
  const joined = layouts.length ? { ...merged, layouts } : merged;
  const withLimits = { ...joined, limitations: [...analysis.limitations, ...limitations] };
  if (!plan.jointCalls || remaining < 1) return withLimits;
  try {
    const reading = await readJointly(withLimits, images, pass);
    if (!reading) return { ...withLimits, limitations: [...withLimits.limitations, "The joint reading of the references did not validate, so each reference is read on its own."] };
    const joint = applyJointReading(withLimits, reading);
    const note = joint.linked ? `Read together: ${joint.linked} element${joint.linked > 1 ? "s" : ""} linked across references.` : "Read together: no element was linked across references.";
    return { ...joint.analysis, limitations: [...joint.analysis.limitations, note] };
  } catch {
    return { ...withLimits, limitations: [...withLimits.limitations, "The joint reading of the references could not complete, so each reference is read on its own."] };
  }
}

function mergeRecognised(analysis: AnalysisData, recognised: Element[], replaced: Set<number>): AnalysisData {
  // User-confirmed elements are protected and never overwritten by recognised output.
  const confirmed = analysis.elements.filter((element) => element.provenance === "confirmed");
  const confirmedIds = new Set(confirmed.map((element) => element.id));
  const filteredRecognised = recognised.filter((element) => !confirmedIds.has(element.id));
  const taken = new Set([...confirmedIds, ...filteredRecognised.map((element) => element.id)]);
  const kept = analysis.elements
    .filter((element) => element.provenance !== "confirmed" && !replaced.has(element.imageIndex ?? 0))
    .map((element) => (taken.has(element.id) ? { ...element, id: `${element.id}-s${(element.imageIndex ?? 0) + 1}`.slice(0, 40) } : element));
  return attachRecognisedElements(analysis, [...confirmed, ...filteredRecognised, ...kept]);
}

async function execute<TModel, TResult>(args: {
  sb: DbClient; userId: string; sessionId: string; config: Config; kind: AiKind; system: string;
  input: ModelInput<TModel, TResult>; schema: z.ZodType<TModel>; result: z.ZodType<TResult>;
  maxOutputTokens: number; requestSignal: AbortSignal;
}): Promise<VisionResponse<TResult>> {
  const { sb, userId, config, sessionId, kind, input, schema, result } = args;
  const images = input.images ?? [];
  const focusedFloorPlan = config.provider === "openai" && input.profile === "floor-plan";
  const system = focusedFloorPlan ? FLOOR_PLAN_SYSTEM : args.system;
  const timeoutMs = config.provider === "openai" ? config.timeoutMs : Math.min(config.timeoutMs, 50_000);
  const signal = AbortSignal.any([args.requestSignal, AbortSignal.timeout(timeoutMs)]);
  const signatureInput = requestHash(kind, config.model, {
    system,
    schemaVersion: focusedFloorPlan ? 2 : 1,
    text: input.text,
    images: images.map(({ name, image }) => [name, image.mime]),
  }, images.map(({ image }) => checkedImage(image)));
  const hash = seal(config.apiKey, "request", `${userId}\n${signatureInput}`);
  const responseSeal = (data: unknown) => seal(config.apiKey, "result", `${userId}\n${hash}\n${canonicalJson(data)}`);
  const parts: Part[] = [{ text: JSON.stringify(input.text) }, ...images.flatMap(({ name, image }) => [
    { text: name }, { inlineData: { mimeType: image.mime, data: image.data } },
  ])];
  const started = Date.now();
  const passes: Passes | null = config.recognition === "single" ? null : {
    pass: passModelCall({ sb, userId, sessionId, config, requestSignal: args.requestSignal }),
    layout: config.recognition === "layout" ? passModelCall({
      sb, userId, sessionId, config: { ...config, model: config.layoutModel }, requestSignal: args.requestSignal,
      // The route may run 300 s: the layout call ends in time for the header call before it and the steps after it.
      limits: { timeoutMs: config.layoutTimeoutMs, maxOutputTokens: LAYOUT_MAX_OUTPUT_TOKENS, deadline: started + 230_000 },
    }) : null,
  };

  const reserveWindowMs = kind === "analyze" && passes?.layout ? Math.min(590_000, timeoutMs + config.layoutTimeoutMs + 15_000) : timeoutMs;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal.aborted) throw new ProviderAttemptError({ code: "timeout", retryable: false });
    const token = randomUUID();
    const claim = await reserve(sb, config, sessionId, kind, hash, token, reserveWindowMs);
    const usage = { today: claim.today, session: claim.session };
    if (claim.action === "cached") {
      const saved = sealedResponse.safeParse(claim.response);
      if (!saved.success || saved.data.seal !== responseSeal(saved.data.data)) throw invalidResult();
      const valid = result.safeParse(saved.data.data);
      if (!valid.success) throw invalidResult();
      return { ok: true, data: valid.data, cached: true, usage };
    }

    let generated: { data: TModel; tokensIn: number | null; tokensOut: number | null; thinkingTokens: number | null; model: string } | undefined;
    let valid: z.ZodSafeParseSuccess<TResult>;
    try {
      const claudeRes = await analyzeDrawingWithClaude({
        system: config.provider === "openai" ? system : args.system,
        promptText: JSON.stringify(input.text),
        images: images.map(({ image }) => ({ mimeType: image.mime, data: image.data })),
        schema,
        signal,
      });
      generated = {
        data: claudeRes.data,
        tokensIn: claudeRes.usage.inputTokens,
        tokensOut: claudeRes.usage.outputTokens,
        thinkingTokens: 0,
        model: claudeRes.config.modelId,
      };
      const checked = result.safeParse(await input.finish(generated.data, passes));
      if (!checked.success) throw invalidResult();
      valid = checked;
    } catch (failure) {
      const code = failure instanceof AiError ? failure.code : "invalid_output";
      await finishRequest(sb, claim.requestId, token, config.model, { error: code, pricing: config.pricing,
        ...(generated ? { tokensIn: generated.tokensIn, tokensOut: generated.tokensOut, thinkingTokens: generated.thinkingTokens }
          : failure instanceof ProviderOutputError ? failure.usage : {}) });
      if (attempt === 0 && failure instanceof ProviderAttemptError && failure.retryable && !signal.aborted) {
        await delay(1500, undefined, { signal }).catch(() => {});
        continue;
      }
      throw failure instanceof AiError ? failure : invalidResult();
    }
    await finishRequest(sb, claim.requestId, token, config.model, {
      data: { data: valid.data, seal: responseSeal(valid.data) },
      pricing: config.pricing,
      tokensIn: generated.tokensIn, tokensOut: generated.tokensOut, thinkingTokens: generated.thinkingTokens,
    });
    return { ok: true, data: valid.data, cached: false, usage };
  }
  throw dbError();
}

function visionRoute<TRequest extends { sessionId: string }, TModel, TResult>(config: {
  kind: AiKind; system: string; request: z.ZodType<TRequest>; schema: z.ZodType<TModel>; result: z.ZodType<TResult>;
  maxOutputTokens: number; prepare: (request: TRequest, facts: SpecFact[], context: { instruction: string; depth: Depth; hasModel?: boolean }) => ModelInput<TModel, TResult>;
}) {
  return async function POST(request: Request) {
    const headers = new Headers({ "Cache-Control": "private, no-store" });
    try {
      const user = isSupabaseConfigured() ? await currentUser() : null;
      if (!user) throw new AiError("unauthenticated", "Sign in to use Studio Vision.");
      const parsed = config.request.safeParse(await readBoundedJson(request));
      if (!parsed.success) throw badRequest();
      const ai = config.kind === "analyze" ? visionAnalysisConfig() : aiConfig();
      if (!ai.enabled) throw new AiError("ai_disabled", "Drawing analysis is unavailable. You can continue manually.");
      if ("provider" in ai && ai.provider === "openai" && !(parsed.data as { openAiConsent?: boolean }).openAiConsent) {
        throw new AiError("consent_required", "Confirm that this request and its drawings may be sent to OpenAI.");
      }
      const sb = await supabaseServer();
      const context = await loadContext(sb, user.id, parsed.data.sessionId);
      const response = await execute({
        ...config, sb, userId: user.id, sessionId: parsed.data.sessionId, config: ai,
        input: config.prepare(parsed.data, context.facts, context), requestSignal: request.signal,
      });
      return Response.json(response, { headers });
    } catch (failure) {
      const error = failure instanceof AiError ? failure : dbError();
      if (error.retryAfter) headers.set("Retry-After", String(error.retryAfter));
      const response: VisionResponse<never> = { ok: false, code: error.code, message: error.message, retryAfter: error.retryAfter };
      return Response.json(response, { status: HTTP_STATUS[error.code], headers });
    }
  };
}

export const analyzeVision = visionRoute({
  kind: "analyze", system: ANALYZE_SYSTEM, request: AnalyzeRequest, schema: AnalysisProviderSchema, result: Analysis, maxOutputTokens: 12_000,
  prepare: ({ images, instruction, taskMode, depth, localEvidence, preferences, deliverableOverride }, projectFacts, context) => {
    const hasModel = Boolean(context.hasModel);
    const requestedDeliverables = intendedDeliverables(instruction, [], deliverableOverride);
    const floorPlan = taskMode === "render_floor_plan";
    const singlePlan = images.length === 1 && (floorPlan || /\bfloor[-\s]?plan\b/i.test(instruction));
    const evidence = localEvidence?.consent ? {
      objects: localEvidence.objects,
      lines: localEvidence.lines,
      duplicates: localEvidence.duplicates,
      relativeDepth: floorPlan ? undefined : localEvidence.relativeDepth,
      structure: floorPlan && localEvidence.structure
        ? { ...localEvidence.structure, relativeDepthAvailable: false } : localEvidence.structure,
    } : undefined;
    const cleaned = localEvidence?.cleaned;
    const knowledge = deriveKnowledgeContext({
      text: `${instruction} ${preferences ? JSON.stringify(preferences) : ""}`,
      requirements: projectFacts.filter((fact) => fact.provenance === "confirmed").slice(0, 8).map((fact) => `${fact.label} ${fact.value}`),
      knowledgeChars: 2400,
      precedentChars: 1200,
    });
    return {
      ...(singlePlan ? { profile: "floor-plan" as const } : {}),
      text: {
        instruction, taskMode, depth, projectFacts, preferences, localEvidence: evidence, referenceCount: images.length,
        // Only the library entries the request names, within a fixed budget: never the whole library.
        architecturalKnowledge: knowledge.knowledgeDigest,
        // At most two documented precedents whose design strategies match, as strategy → goal lines.
        architecturalPrecedents: knowledge.precedentDigest,
        requestedDeliverables, supportedDeliverables: DELIVERABLES, deliverableRules: deliveryDirections(requestedDeliverables),
      },
      images: [
        ...images.map((image, index) => ({ name: index ? `Source reference ${index + 1}` : "Primary original reference", image })),
        ...(cleaned ? [{ name: "Cleaned supporting copy of the primary original", image: cleaned }] : []),
      ],
      finish: async (data, passes) => {
        // Same drawing: the fingerprint says so, or it finds the photographs similar and the reading of all references
        // independently calls them the same drawing. Two agreeing signals; neither alone merges a "similar" pair.
        const headerSame = (a: number, b: number) => (data.sources ?? []).some((source) =>
          (source.imageIndex === a && source.sameDrawingAs === b) || (source.imageIndex === b && source.sameDrawingAs === a));
        const duplicates = (localEvidence?.duplicates ?? [])
          .filter((item) => item.verdict === "same_drawing" || headerSame(item.index, item.of))
          .map((item) => ({ a: item.index, b: item.of }));
        const supportingEvidence: SupportingWallCandidate[] | undefined = localEvidence?.consent
          ? (localEvidence.wallGraphSummary?.length
            ? localEvidence.wallGraphSummary
            : localEvidence.lines?.map((line, i) => ({ id: `cv-line-${i}`, from: line.from, to: line.to, confidence: "medium" as const })))
          : undefined;
        const read = await withRecognition(data, images, passes, { duplicates, supportingEvidence });
        // Cross-reference reconciliation: agreed sources, consistent ids, conflicts, missing evidence and uncertainty.
        const recognised = reconcileAnalysis(images.length ? read : { ...read, sources: [], imageKind: "other", drawingType: "Written design brief" }, { duplicates });
        const deliverables = intendedDeliverables(instruction, recognised.deliverables, deliverableOverride);
        const missing = unseenGeometryNote(deliverables, recognised.imageKind);
        // Analysis plans from the request alone. Answers arrive later and re-plan on the client, from the same store.
        const plan = buildVisionPlan({ instruction, analysis: recognised, imageCount: images.length, facts: projectFacts, hasModel });
        return { ...recognised, deliverables, plan, limitations: [...new Set([missing, ...recognised.limitations].filter(Boolean))].slice(0, 15) };
      },
    };
  },
});

export const resolveVision = visionRoute({
  kind: "resolve", system: RESOLVE_SYSTEM, request: ResolveRequest, schema: DesignSpec, result: DesignSpec, maxOutputTokens: 10_000,
  prepare: ({ analysis, answers, annotations, deliverableOverride }, projectFacts, { instruction }) => {
    // One answer store: the planner's answers, mapped to canonical facts by resolveDesignSpec.
    const activeAnswers = answers;
    const deliverables = intendedDeliverables(instruction, analysis.deliverables, deliverableOverride);
    return {
      text: {
        instruction, analysis, answers: activeAnswers, projectFacts, deliverables, deliverableRules: deliveryDirections(deliverables),
        annotations: annotations.filter((annotation) => annotation.label.trim() && annotation.intent !== "unspecified")
          .map(({ label, elementId, intent, note, dimension }) => ({ label, elementId, intent, note, dimension })),
      },
      finish: (data) => resolveDesignSpec(data, analysis, activeAnswers, annotations, projectFacts, instruction, deliverableOverride),
    };
  },
});

const refinement = z.object({ concise: z.string().min(1).max(40_000), detailed: z.string().min(1).max(40_000) });

function refinementTerms(text: string) {
  return [...new Set(text.toLowerCase().match(/#[0-9a-f]{6}\b|\d+(?:[.:]\d+)*(?:\s*(?:mm|cm|m|in|ft)\b)?/g) ?? [])]
    .map((term) => term.replace(/\s+/g, "")).sort().join("\n");
}

export const refineVision = visionRoute({
  kind: "refine", system: REFINE_SYSTEM, request: RefineRequest, schema: refinement, result: CompiledPrompt, maxOutputTokens: 10_000,
  prepare: ({ spec, compiled, section }, projectFacts) => {
    const checkedSpec = addProjectFacts(spec, projectFacts);
    const canonical = compilePrompt(checkedSpec, compiled.target);
    if ([compiled.concise, compiled.detailed].some((text) => checkPromptConstraints(checkedSpec, text).length)) {
      throw new AiError("bad_request", "Restore the confirmed constraints in both prompt versions before refining.");
    }
    return {
      text: { compiled, section, constraints: canonical.constraints, materials: checkedSpec.scene.materials },
      finish: (data) => {
        for (const key of ["concise", "detailed"] as const) {
          const next = data[key];
          const previous = compiled[key];
          const originalObjective = canonical[key].split("\n", 1)[0];
          const flags = (text: string) => text.split("\n").filter((line) => /^\s*--\w/.test(line)).join("\n").trim();
          const flagNames = (text: string) => (text.match(/(?:^|\s)--[a-z][a-z0-9-]*/gi) ?? []).map((flag) => flag.trim()).join(" ");
          const materials = checkedSpec.scene.materials.filter((item) => previous.toLowerCase().includes(item.toLowerCase()));
          if (!next.split(/\r?\n/).some((line) => line.trim() === originalObjective)
            || checkPromptConstraints(checkedSpec, next).length || refinementTerms(previous) !== refinementTerms(next)
            || flags(previous) !== flags(next) || flagNames(previous) !== flagNames(next)
            || materials.some((item) => !next.toLowerCase().includes(item.toLowerCase()))) throw invalidResult();
        }
        return { ...compiled, ...data, constraints: canonical.constraints, missing: [] };
      },
    };
  },
});

function addProjectFacts(spec: DesignSpec, projectFacts: SpecFact[]): DesignSpec {
  const keys = new Set(projectFacts.map((fact) => fact.key));
  return { ...spec, facts: [...projectFacts, ...spec.facts.filter((fact) => !keys.has(fact.key))].slice(0, 80) };
}

export const verifyVision = visionRoute({
  kind: "verify", system: VERIFY_SYSTEM, request: VerifyRequest,
  schema: VerificationReport.omit({ correctionPrompt: true }), result: VerificationReport, maxOutputTokens: 8500,
  prepare: ({ images, spec, prompt, issue, region }, projectFacts) => ({
    text: { spec: addProjectFacts(spec, projectFacts), prompt, issue, region },
    images: images.map((image, index) => ({
      name: index === images.length - 1 ? "Generated result to review" : index ? `Original reference ${index + 1}` : "Primary original reference",
      image,
    })),
    finish: (report) => ({ ...report, correctionPrompt: compileCorrection(report, issue, region) }),
  }),
});

// Conversational edits. The model proposes a plan of operations against the ids it is shown; the server validates
// it and drops anything that does not validate. Nothing is applied here: the studio previews the plan, and only
// the user can agree to a change to confirmed architecture.
const EditRequest = z.object({
  sessionId: z.uuid(),
  model: Geometry,
  request: z.string().trim().min(1).max(600),
  selection: z.array(z.string().min(1).max(60)).max(12).optional(),
  point: z.object({ elementId: z.string().min(1).max(60), coordinates: z.tuple([z.number(), z.number(), z.number()]) }).optional(),
});

export const editVision = visionRoute({
  kind: "edit", system: INTERPRETER_SYSTEM, request: EditRequest, schema: OperationPlan, result: OperationPlan, maxOutputTokens: 4_000,
  prepare: ({ model, request, selection, point }) => {
    const inspection = inspectModel(model);
    const knowledge = deriveKnowledgeContext({
      text: request,
      styles: model.design?.styles ?? [],
      typology: model.design?.typology,
      selectedForms: (model.forms ?? []).filter(({ id }) => selection?.includes(id)),
      findings: inspection.findings.slice(0, 6).map(({ message }) => message),
      knowledgeChars: 2400,
      precedentChars: 700,
    });
    return {
      text: { model: describeModel(model), request, selection: selection ?? [],
        ...(point && selection?.includes(point.elementId) ? { point } : {}),
        ...(inspection.findings.length ? { architecturalInspection: inspection.findings.slice(0, 6).map((f) => `${f.severity} (${f.category}): ${f.message}`) } : {}),
        // What the request names, plus what the selected elements are (an onion dome, a jaali), within a fixed budget.
        architecturalKnowledge: knowledge.knowledgeDigest,
        architecturalPrecedents: knowledge.precedentDigest },
      finish: (plan) => sanitisePlan(plan),
    };
  },
});
