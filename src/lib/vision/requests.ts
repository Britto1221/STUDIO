import { z } from "zod";
import { DELIVERABLES } from "./deliverables";
import { Analysis, Annotation, Answers, CompiledPrompt, Depth, DesignSpec, MAX_SOURCES, Region, TaskMode } from "./schemas";
import type { AiErrorCode } from "@/lib/gemini/policy";

export const MAX_ANALYSIS_IMAGE_BYTES = 1.5 * 1024 * 1024;
export const MAX_VISION_REQUEST_BYTES = 4_400_000;

export const AnalysisImage = z.object({
  mime: z.enum(["image/jpeg", "image/png", "image/webp"]),
  data: z.string().min(4).max(4 * Math.ceil(MAX_ANALYSIS_IMAGE_BYTES / 3))
    .regex(/^[A-Za-z0-9+/]+={0,2}$/)
    .refine((data) => data.length % 4 === 0),
});
export type AnalysisImage = z.infer<typeof AnalysisImage>;

const percentage = z.number().min(0).max(1);
const point = z.tuple([percentage, percentage]);
export const LocalEvidence = z.object({
  consent: z.literal(true),
  cleaned: AnalysisImage.optional(),
  objects: z.array(z.object({
    label: z.string().trim().min(1).max(80),
    confidence: percentage,
    region: Region.nullable(),
  })).max(24).optional(),
  relativeDepth: z.object({ note: z.string().trim().min(1).max(240) }).optional(),
  /** Local perceptual-hash matches between source photos; hints only, never used to drop a source. */
  duplicates: z.array(z.object({
    index: z.number().int().min(1).max(MAX_SOURCES - 1),
    of: z.number().int().min(0).max(MAX_SOURCES - 2),
    verdict: z.enum(["same_drawing", "similar"]),
  })).max(MAX_SOURCES).optional(),
  lines: z.array(z.object({ from: point, to: point })).max(24).optional(),
  wallGraphSummary: z.array(z.object({
    id: z.string().max(40),
    from: point,
    to: point,
    confidence: z.enum(["high", "medium", "low"]),
    thicknessPx: z.number().positive().nullable().optional(),
  })).max(200).optional(),
  structure: z.object({
    source: z.enum(["opencv", "canvas"]),
    references: z.array(z.enum(["sketch_clean", "cleaned", "line_art", "edge_map", "straight_lines"])).max(5),
    sketch: z.object({
      ruledLinesRemoved: z.boolean(), ruledLineSpacingPx: z.number().positive().max(1000).optional(),
      surroundingsRemoved: z.boolean(), perspectiveCorrected: z.boolean(),
    }).optional(),
    straightLineCount: z.number().int().min(0).max(10_000).optional(),
    dominantLineDirection: z.enum(["horizontal", "vertical", "diagonal", "mixed"]).optional(),
    relativeDepthAvailable: z.boolean().optional(),
  }).optional(),
});
export type LocalEvidence = z.infer<typeof LocalEvidence>;

const sessionId = z.uuid();
const prompt = z.string().trim().min(1).max(40_000);
const boundedLines = z.array(z.string().max(1000)).max(200);

export const AnalyzeRequest = z.object({
  sessionId,
  /** Explicit permission for this request to send the drawings to OpenAI. */
  openAiConsent: z.literal(true).optional(),
  images: z.array(AnalysisImage).max(MAX_SOURCES),
  instruction: z.string().trim().min(1).max(4000),
  taskMode: TaskMode,
  depth: Depth,
  localEvidence: LocalEvidence.optional(),
  preferences: z.string().trim().max(600).optional(),
  deliverableOverride: z.enum(DELIVERABLES).optional(),
  /** Answers to the clarification questions from an earlier analysis, keyed by question id. */
}).refine(({ images, localEvidence }) => images.length + Number(Boolean(localEvidence?.cleaned)) <= MAX_SOURCES
  && (images.length > 0 || localEvidence === undefined));
export type AnalyzeRequest = z.infer<typeof AnalyzeRequest>;

export const ResolveRequest = z.object({
  sessionId,
  analysis: Analysis,
  answers: Answers.refine((answers) => Object.keys(answers).length <= 30),
  annotations: z.array(Annotation).max(200),
  deliverableOverride: z.enum(DELIVERABLES).optional(),
});
export type ResolveRequest = z.infer<typeof ResolveRequest>;

export const RefineRequest = z.object({
  sessionId,
  spec: DesignSpec,
  compiled: CompiledPrompt.extend({
    concise: prompt,
    detailed: prompt,
    constraints: z.string().max(40_000),
    negative: z.string().max(10_000).nullable(),
    assumptions: z.string().max(15_000),
    missing: boundedLines,
  }),
  section: z.enum(["objective", "visual_direction", "wording"]).optional(),
});
export type RefineRequest = z.infer<typeof RefineRequest>;

export const VerifyRequest = z.object({
  sessionId,
  /** Every original reference, then the generated result last. */
  images: z.array(AnalysisImage).min(2).max(MAX_SOURCES + 1),
  spec: DesignSpec,
  prompt,
  issue: z.string().trim().max(1000).optional(),
  region: Region.optional(),
});
export type VerifyRequest = z.infer<typeof VerifyRequest>;

export type VisionUsage = { today: number; session: number };
export type VisionResponse<T> =
  | { ok: true; data: T; cached: boolean; usage: VisionUsage }
  | { ok: false; code: AiErrorCode; message: string; retryAfter?: number };
