import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { parseModelOutput } from "@/lib/gemini/policy";
import { Analysis, type Geometry } from "@/lib/vision/schemas";
import { buildSketchModel } from "@/lib/vision/sketch-model";
import { buildingFromSketch } from "@/lib/geometry/building";
import { validateGeometry } from "@/lib/geometry/validate";
type ValidationReport = ReturnType<typeof validateGeometry>;

/**
 * Isolated single-request Luna (gpt-6-luna) evaluation harness.
 * Testing-only: never modifies production Gemini Hydrogen routing, sends at most ONE
 * OpenAI Responses API request with image input and ZERO tools/retries/continuations.
 */
export const SINGLE_REQUEST_LUNA_MODEL = "gpt-6-luna" as const;
export const SINGLE_REQUEST_ENDPOINT = "https://api.openai.com/v1/responses" as const;
export const SINGLE_REQUEST_CEILING_NANO = 250_000_000; // $0.25 USD in nanodollars
export const SINGLE_REQUEST_DEFAULT_FIXTURE = "tests/fixtures/real-floor-plans/complex-house.jpg" as const;

// Rates aligned with LUNA_SINGLE in luna-single-adapter.ts (USD nanounits per token).
const INPUT_NANO_PER_TOKEN = 138;
const OUTPUT_NANO_PER_TOKEN = 550;
const MAX_INPUT_TOKENS = 100_000;
const MAX_OUTPUT_TOKENS = 4_096;

const TokenCount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const UsageSchema = z.object({
  input_tokens: TokenCount,
  output_tokens: TokenCount,
  input_tokens_details: z.object({
    cached_tokens: TokenCount.optional(),
    cache_write_tokens: TokenCount.optional(),
  }).optional(),
  output_tokens_details: z.object({
    reasoning_tokens: TokenCount.optional(),
  }).optional(),
});

const ResponsesEnvelope = z.object({
  status: z.string(),
  model: z.string().optional(),
  service_tier: z.string().optional(),
  output: z.array(z.object({
    type: z.string(),
    name: z.string().optional(),
    call_id: z.string().optional(),
    arguments: z.string().optional(),
    content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
  })),
  usage: UsageSchema.optional(),
});

const PersistentLedgerSchema = z.object({
  version: z.literal(1),
  ceilingNanodollars: z.number().int().positive().max(SINGLE_REQUEST_CEILING_NANO),
  consumedExecutions: z.number().int().nonnegative(),
  halted: z.boolean(),
  attempts: z.array(z.object({
    fixture: z.string(),
    model: z.literal(SINGLE_REQUEST_LUNA_MODEL),
    reservedNanodollars: z.number().int().nonnegative(),
    actualNanodollars: z.number().int().nonnegative().nullable(),
    httpStatus: z.number().int().nullable(),
    outcome: z.enum(["reserved", "completed", "incomplete", "function_call_rejected", "http_error", "timeout", "network_error", "invalid_output"]),
    usage: UsageSchema.optional(),
    startedAt: z.number().int().positive(),
    finishedAt: z.number().int().positive().optional(),
  })),
});
export type PersistentSingleLedger = z.infer<typeof PersistentLedgerSchema>;

export type HttpTransport = (url: string, init: RequestInit) => Promise<Response>;

export type SingleLunaRequestInput = {
  directory: string;
  apiKey?: string;
  fixturePath?: string;
  timeoutMs?: number;
  maxOutputTokens?: number;
  maxBudgetNanodollars?: number;
  transport?: HttpTransport;
};

export type ArchitecturalAnalysisAssessment = {
  validSchema: boolean;
  identifiableSpaces: number;
  wallOrBoundaryRelationships: number;
  openingsDetected: number;
  circulationDetected: boolean;
  ambiguitiesRecorded: number;
  missingInfoRecorded: number;
  conflictsRecorded: number;
  unsupportedDimensionsInvented: boolean;
  confidenceCounts: { high: number; medium: number; low: number };
  geometryConstructed: boolean;
  geometry: Geometry | null;
  validation: ValidationReport | null;
  accuracyApproved: boolean;
  visualEvaluated: false; // Text/JSON analysis alone never receives a fabricated visual score.
  notes: string[];
};

export type SingleLunaExecutionResult =
  | {
      ok: true;
      outboundRequests: number;
      model: string;
      status: number;
      text: string;
      usage: z.infer<typeof UsageSchema> | null;
      reservedNanodollars: number;
      actualNanodollars: number;
      remainingNanodollars: number;
      assessment: ArchitecturalAnalysisAssessment;
    }
  | {
      ok: false;
      code:
        | "missing_credentials"
        | "missing_fixture"
        | "invalid_budget"
        | "concurrent_execution_blocked"
        | "second_execution_rejected"
        | "budget_exceeded"
        | "timeout"
        | "network_error"
        | "http_error"
        | "function_call_rejected"
        | "incomplete_response"
        | "invalid_output";
      reason: string;
      outboundRequests: number;
      reservedNanodollars: number;
      actualNanodollars: number;
      remainingNanodollars: number;
      httpStatus?: number;
    };

function computeActualNano(usage: z.infer<typeof UsageSchema>): number {
  const cached = usage.input_tokens_details?.cached_tokens ?? 0;
  const written = usage.input_tokens_details?.cache_write_tokens ?? 0;
  if (usage.input_tokens_details?.cached_tokens !== undefined || usage.input_tokens_details?.cache_write_tokens !== undefined) {
    const uncached = Math.max(0, usage.input_tokens - cached - written);
    return uncached * 110 + cached * 11 + written * INPUT_NANO_PER_TOKEN + usage.output_tokens * OUTPUT_NANO_PER_TOKEN;
  }
  return usage.input_tokens * INPUT_NANO_PER_TOKEN + usage.output_tokens * OUTPUT_NANO_PER_TOKEN;
}

function persistAtomic(filePath: string, data: PersistentSingleLedger): void {
  const tmp = `${filePath}.pending`;
  const fd = openSync(tmp, "w");
  try {
    writeFileSync(fd, JSON.stringify(data, null, 2));
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, filePath);
}

export function buildSingleRequestPayload(base64Jpeg: string, maxOutputTokens: number, fixtureName: string) {
  const schema = z.toJSONSchema(Analysis, { io: "output", unrepresentable: "any", reused: "ref" });
  const instructions = [
    "You are evaluating an architectural floor plan for Studio.",
    "Interpret ONLY what is visually supported by the drawing.",
    "Report identifiable spaces, wall and opening relationships, approximate spatial arrangement, circulation, ambiguities, missing information, and calibrated confidence.",
    "NEVER invent scale, physical dimensions, upper storeys, or unseen geometry that cannot be established from the image.",
    `Return a single JSON object matching this schema:\n${JSON.stringify(schema)}`,
  ].join("\n");

  return {
    model: SINGLE_REQUEST_LUNA_MODEL,
    store: false,
    max_output_tokens: maxOutputTokens,
    service_tier: "default",
    truncation: "disabled",
    reasoning: { effort: "medium" as const },
    instructions,
    input: [
      {
        role: "user" as const,
        content: [
          {
            type: "input_text" as const,
            text: `Analyze the supplied architectural floor plan fixture "${fixtureName}" and return the results as valid JSON conforming to the requested schema. Identify spaces, walls, openings, circulation, ambiguities, missing information, and confidence without fabricating dimensions.`,
          },
          {
            type: "input_image" as const,
            image_url: `data:image/jpeg;base64,${base64Jpeg}`,
            detail: "high" as const,
          },
        ],
      },
    ],
    text: { format: { type: "json_object" as const } },
  };
}

export function assessArchitecturalAnalysis(rawText: string, aspectRatio = 1.48): ArchitecturalAnalysisAssessment {
  const notes: string[] = [];
  let analysis: z.infer<typeof Analysis>;
  try {
    analysis = parseModelOutput(rawText, Analysis);
  } catch (err) {
    return {
      validSchema: false,
      identifiableSpaces: 0,
      wallOrBoundaryRelationships: 0,
      openingsDetected: 0,
      circulationDetected: false,
      ambiguitiesRecorded: 0,
      missingInfoRecorded: 0,
      conflictsRecorded: 0,
      unsupportedDimensionsInvented: false,
      confidenceCounts: { high: 0, medium: 0, low: 0 },
      geometryConstructed: false,
      geometry: null,
      validation: null,
      accuracyApproved: false,
      visualEvaluated: false,
      notes: [`Schema parse failed: ${err instanceof Error ? err.message : "invalid output"}`],
    };
  }

  const spaces = analysis.elements.filter((e) => e.type === "room" || e.type === "space");
  const openings = analysis.elements.filter((e) => e.type === "door" || e.type === "window" || e.type === "opening");
  const stairs = analysis.elements.filter((e) => e.type === "stair" || e.type === "staircase");
  const circulationDetected = stairs.length > 0 || analysis.relationships.some((r) => /hall|corridor|entry|entrance|stair|circulation/i.test(r));
  const confidenceCounts = { high: 0, medium: 0, low: 0 };
  for (const el of analysis.elements) confidenceCounts[el.confidence]++;

  const unsupportedDimensionsInvented =
    !analysis.scale.present &&
    analysis.visibleDimensions.some((d) => !/\d/.test(d.evidence)) &&
    analysis.uncertainDimensions.length === 0;

  let geometry: Geometry | null = null;
  let validation: ValidationReport | null = null;
  let geometryConstructed = false;
  try {
    const sketch = buildSketchModel(analysis);
    if (sketch && sketch.spaces.length > 0) {
      const built = buildingFromSketch(sketch, [aspectRatio]);
      if (built.geometry) {
        geometry = built.geometry;
        validation = validateGeometry(built.geometry);
        geometryConstructed = true;
      }
    }
  } catch (err) {
    notes.push(`Deterministic sketch->geometry conversion skipped: ${err instanceof Error ? err.message : "error"}`);
  }

  const hasValidationErrors = Boolean(validation && validation.errors.length > 0);
  const accuracyApproved =
    spaces.length > 0 &&
    !unsupportedDimensionsInvented &&
    (!geometryConstructed || !hasValidationErrors);

  if (!geometryConstructed) notes.push("No full canonical 3D model constructed from text analysis alone.");
  notes.push("Visual quality is NOT scored for text/JSON analysis without rendered multi-view PNGs.");

  return {
    validSchema: true,
    identifiableSpaces: spaces.length,
    wallOrBoundaryRelationships: analysis.relationships.length,
    openingsDetected: openings.length,
    circulationDetected,
    ambiguitiesRecorded: analysis.uncertainDimensions.length + analysis.limitations.length,
    missingInfoRecorded: analysis.missingInformation.length,
    conflictsRecorded: analysis.conflicts.length,
    unsupportedDimensionsInvented,
    confidenceCounts,
    geometryConstructed,
    geometry,
    validation,
    accuracyApproved,
    visualEvaluated: false,
    notes,
  };
}

/**
 * Runs AT MOST ONE outbound HTTP request to OpenAI Responses API (`gpt-6-luna`), guarded
 * by an exclusive lock, persistent budget ledger, zero retries, zero tools, and zero continuations.
 */
export async function executeSingleRequestLunaBenchmark(
  input: SingleLunaRequestInput,
): Promise<SingleLunaExecutionResult> {
  const apiKey = input.apiKey?.trim() ?? "";
  if (apiKey.length < 10) {
    return {
      ok: false,
      code: "missing_credentials",
      reason: "OPENAI_API_KEY is missing or invalid.",
      outboundRequests: 0,
      reservedNanodollars: 0,
      actualNanodollars: 0,
      remainingNanodollars: input.maxBudgetNanodollars ?? SINGLE_REQUEST_CEILING_NANO,
    };
  }

  const ceiling = input.maxBudgetNanodollars ?? SINGLE_REQUEST_CEILING_NANO;
  if (!Number.isSafeInteger(ceiling) || ceiling < 1 || ceiling > SINGLE_REQUEST_CEILING_NANO) {
    return {
      ok: false,
      code: "invalid_budget",
      reason: "Approved single-request budget ceiling must be between 1 nanodollar and $0.25 (250,000,000 nanodollars).",
      outboundRequests: 0,
      reservedNanodollars: 0,
      actualNanodollars: 0,
      remainingNanodollars: 0,
    };
  }

  const fixturePath = input.fixturePath ?? SINGLE_REQUEST_DEFAULT_FIXTURE;
  if (!existsSync(fixturePath)) {
    return {
      ok: false,
      code: "missing_fixture",
      reason: `Architectural fixture not found: ${fixturePath}`,
      outboundRequests: 0,
      reservedNanodollars: 0,
      actualNanodollars: 0,
      remainingNanodollars: ceiling,
    };
  }

  const maxOutputTokens = Math.max(256, Math.min(input.maxOutputTokens ?? MAX_OUTPUT_TOKENS, MAX_OUTPUT_TOKENS));
  const timeoutMs = Math.max(100, Math.min(input.timeoutMs ?? 60_000, 120_000));
  const transport: HttpTransport = input.transport ?? ((url, init) => globalThis.fetch(url, init));

  mkdirSync(input.directory, { recursive: true });
  const lockPath = join(input.directory, "run.lock");
  const ledgerPath = join(input.directory, "budget.json");

  let lockFd: number;
  try {
    lockFd = openSync(lockPath, "wx");
  } catch {
    return {
      ok: false,
      code: "concurrent_execution_blocked",
      reason: "Another single-request Luna execution holds run.lock.",
      outboundRequests: 0,
      reservedNanodollars: 0,
      actualNanodollars: 0,
      remainingNanodollars: 0,
    };
  }

  let outboundRequests = 0;
  try {
    writeFileSync(lockFd, String(process.pid));

    const existing: PersistentSingleLedger = existsSync(ledgerPath)
      ? PersistentLedgerSchema.parse(JSON.parse(readFileSync(ledgerPath, "utf8")))
      : { version: 1, ceilingNanodollars: ceiling, consumedExecutions: 0, halted: false, attempts: [] };

    const spentSoFar = existing.attempts.reduce(
      (sum, a) => sum + (a.actualNanodollars ?? a.reservedNanodollars),
      0,
    );
    const remaining = Math.max(0, existing.ceilingNanodollars - spentSoFar);

    if (existing.halted || existing.consumedExecutions >= 1 || existing.attempts.length >= 1) {
      return {
        ok: false,
        code: "second_execution_rejected",
        reason: "This isolated single-request authorization permits only ONE execution and has already been consumed or halted.",
        outboundRequests: 0,
        reservedNanodollars: 0,
        actualNanodollars: spentSoFar,
        remainingNanodollars: remaining,
      };
    }

    const rawBytes = readFileSync(fixturePath);
    const meta = await sharp(rawBytes).metadata();
    const aspectRatio = meta.width && meta.height ? meta.width / meta.height : 1.48;
    const jpeg = await sharp(rawBytes)
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();

    const payload = buildSingleRequestPayload(jpeg.toString("base64"), maxOutputTokens, fixturePath);
    // Worst-case input estimate covers instructions/user JSON + high-detail image tokens conservatively.
    const estimatedInputTokens = Math.min(MAX_INPUT_TOKENS, Math.ceil(JSON.stringify(payload).length / 3) + 2_048);
    const reservedNanodollars = estimatedInputTokens * INPUT_NANO_PER_TOKEN + maxOutputTokens * OUTPUT_NANO_PER_TOKEN;

    if (reservedNanodollars > remaining) {
      return {
        ok: false,
        code: "budget_exceeded",
        reason: `Worst-case reservation (${reservedNanodollars} nUSD) exceeds remaining budget (${remaining} nUSD).`,
        outboundRequests: 0,
        reservedNanodollars: 0,
        actualNanodollars: spentSoFar,
        remainingNanodollars: remaining,
      };
    }

    const startedAt = Date.now();
    const ledger: PersistentSingleLedger = {
      ...existing,
      consumedExecutions: existing.consumedExecutions + 1,
      halted: true, // Always halt further runs after consuming the single-execution allowance.
      attempts: [
        ...existing.attempts,
        {
          fixture: fixturePath,
          model: SINGLE_REQUEST_LUNA_MODEL,
          reservedNanodollars,
          actualNanodollars: null,
          httpStatus: null,
          outcome: "reserved",
          startedAt,
        },
      ],
    };
    persistAtomic(ledgerPath, ledger);
    const attempt = ledger.attempts[ledger.attempts.length - 1];

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error("Single-request timeout reached.")), timeoutMs);
    let response: Response;
    try {
      outboundRequests = 1;
      response = await transport(SINGLE_REQUEST_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
        redirect: "error",
      });
    } catch (err) {
      const timedOut = controller.signal.aborted || (err instanceof Error && err.name === "AbortError");
      attempt.outcome = timedOut ? "timeout" : "network_error";
      attempt.finishedAt = Date.now();
      persistAtomic(ledgerPath, ledger);
      return {
        ok: false,
        code: timedOut ? "timeout" : "network_error",
        reason: timedOut ? "Request timed out; retries are disabled." : "Network failure; retries are disabled.",
        outboundRequests,
        reservedNanodollars,
        actualNanodollars: reservedNanodollars,
        remainingNanodollars: Math.max(0, existing.ceilingNanodollars - reservedNanodollars),
      };
    } finally {
      clearTimeout(timer);
    }

    attempt.httpStatus = response.status;
    if (!response.ok) {
      attempt.outcome = "http_error";
      attempt.finishedAt = Date.now();
      persistAtomic(ledgerPath, ledger);
      return {
        ok: false,
        code: "http_error",
        reason: `OpenAI Responses API returned HTTP ${response.status}; retries are disabled.`,
        httpStatus: response.status,
        outboundRequests,
        reservedNanodollars,
        actualNanodollars: reservedNanodollars,
        remainingNanodollars: Math.max(0, existing.ceilingNanodollars - reservedNanodollars),
      };
    }

    let parsedEnvelope: z.infer<typeof ResponsesEnvelope>;
    try {
      parsedEnvelope = ResponsesEnvelope.parse(await response.json());
    } catch {
      attempt.outcome = "invalid_output";
      attempt.finishedAt = Date.now();
      persistAtomic(ledgerPath, ledger);
      return {
        ok: false,
        code: "invalid_output",
        reason: "OpenAI returned an unreadable Responses envelope.",
        httpStatus: response.status,
        outboundRequests,
        reservedNanodollars,
        actualNanodollars: reservedNanodollars,
        remainingNanodollars: Math.max(0, existing.ceilingNanodollars - reservedNanodollars),
      };
    }

    const usage = parsedEnvelope.usage ?? null;
    const actualNano = usage ? computeActualNano(usage) : reservedNanodollars;
    if (usage) attempt.usage = usage;
    attempt.actualNanodollars = actualNano;
    attempt.finishedAt = Date.now();

    if (parsedEnvelope.output.some((item) => item.type === "function_call")) {
      attempt.outcome = "function_call_rejected";
      persistAtomic(ledgerPath, ledger);
      return {
        ok: false,
        code: "function_call_rejected",
        reason: "Model returned a function_call; rejected without issuing a second request.",
        httpStatus: response.status,
        outboundRequests,
        reservedNanodollars,
        actualNanodollars: actualNano,
        remainingNanodollars: Math.max(0, existing.ceilingNanodollars - actualNano),
      };
    }

    if (parsedEnvelope.status === "incomplete") {
      attempt.outcome = "incomplete";
      persistAtomic(ledgerPath, ledger);
      return {
        ok: false,
        code: "incomplete_response",
        reason: "Model returned status=incomplete; continuation requests are disabled.",
        httpStatus: response.status,
        outboundRequests,
        reservedNanodollars,
        actualNanodollars: actualNano,
        remainingNanodollars: Math.max(0, existing.ceilingNanodollars - actualNano),
      };
    }

    const text = parsedEnvelope.output
      .flatMap((item) => item.content ?? [])
      .filter((part) => part.type === "output_text" && typeof part.text === "string")
      .map((part) => part.text ?? "")
      .join("");

    attempt.outcome = "completed";
    persistAtomic(ledgerPath, ledger);

    const assessment = assessArchitecturalAnalysis(text, aspectRatio);
    return {
      ok: true,
      outboundRequests,
      model: parsedEnvelope.model ?? SINGLE_REQUEST_LUNA_MODEL,
      status: response.status,
      text,
      usage,
      reservedNanodollars,
      actualNanodollars: actualNano,
      remainingNanodollars: Math.max(0, existing.ceilingNanodollars - actualNano),
      assessment,
    };
  } finally {
    try { closeSync(lockFd); } catch { /* ignore */ }
    try { unlinkSync(lockPath); } catch { /* ignore */ }
  }
}
