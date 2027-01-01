import { OPENROUTER_MODEL_REGISTRY, type OpenRouterModelEntry } from "@/lib/openrouter/registry";
import type { ArchitecturalSceneDocument } from "./scene-representation";
import {
  StructuredVisualInspectionResultSchema,
  type RenderedInspectionView,
  type StructuredVisualInspectionResult,
} from "./visual-refinement-loop";

export type VisionErrorCategory =
  | "PROVIDER_UNAVAILABLE"
  | "PROVIDER_SAFETY_UNAVAILABLE"
  | "INVALID_IMAGE_PAYLOAD"
  | "UNSUPPORTED_IMAGE_FORMAT"
  | "MODEL_WORKER_FAILURE"
  | "UNSUPPORTED_REQUEST_PARAMETER"
  | "RATE_LIMITED"
  | "AUTHENTICATION_FAILURE"
  | "TIMEOUT"
  | "INVALID_MODEL_RESPONSE"
  | "UNKNOWN_PROVIDER_ERROR";

export class VisionInspectionError extends Error {
  readonly category: VisionErrorCategory;
  readonly httpStatus?: number;
  readonly providerMessage?: string;

  constructor(
    category: VisionErrorCategory,
    message: string,
    options?: { httpStatus?: number; providerMessage?: string },
  ) {
    super(message);
    this.name = "VisionInspectionError";
    this.category = category;
    this.httpStatus = options?.httpStatus;
    this.providerMessage = options?.providerMessage;
  }
}

export function classifyVisionProviderError(
  httpStatus: number | undefined,
  rawMessage: string,
): VisionInspectionError {
  const lower = rawMessage.toLowerCase();
  if (httpStatus === 401 || httpStatus === 403 || lower.includes("unauthorized") || lower.includes("invalid api key")) {
    return new VisionInspectionError("AUTHENTICATION_FAILURE", rawMessage, { httpStatus, providerMessage: rawMessage });
  }
  if (httpStatus === 429 || lower.includes("rate limit")) {
    return new VisionInspectionError("RATE_LIMITED", rawMessage, { httpStatus, providerMessage: rawMessage });
  }
  if (lower.includes("content safety screening")) {
    return new VisionInspectionError("PROVIDER_SAFETY_UNAVAILABLE", rawMessage, { httpStatus, providerMessage: rawMessage });
  }
  if (httpStatus === 503 || httpStatus === 502 || httpStatus === 504 || lower.includes("temporarily unavailable")) {
    return new VisionInspectionError("PROVIDER_UNAVAILABLE", rawMessage, { httpStatus, providerMessage: rawMessage });
  }
  if (lower.includes("model worker") || lower.includes("could not be processed by the model worker")) {
    return new VisionInspectionError("MODEL_WORKER_FAILURE", rawMessage, { httpStatus, providerMessage: rawMessage });
  }
  if (lower.includes("unsupported parameter") || lower.includes("unknown parameter")) {
    return new VisionInspectionError("UNSUPPORTED_REQUEST_PARAMETER", rawMessage, { httpStatus, providerMessage: rawMessage });
  }
  if (lower.includes("abort") || lower.includes("timed out") || lower.includes("timeout")) {
    return new VisionInspectionError("TIMEOUT", rawMessage, { httpStatus, providerMessage: rawMessage });
  }
  return new VisionInspectionError("UNKNOWN_PROVIDER_ERROR", rawMessage, { httpStatus, providerMessage: rawMessage });
}

const SUPPORTED_IMAGE_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_IMAGE_DIMENSION = 4096;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

function validateInspectionView(view: RenderedInspectionView): void {
  if (!SUPPORTED_IMAGE_MIME_TYPES.has(view.mimeType)) {
    throw new VisionInspectionError(
      "UNSUPPORTED_IMAGE_FORMAT",
      `Unsupported image MIME type "${view.mimeType}" for view "${view.view}".`,
    );
  }
  const cleanB64 = view.base64Data.replace(/\s+/g, "");
  if (!cleanB64 || cleanB64.length % 4 !== 0 || !BASE64_RE.test(cleanB64)) {
    throw new VisionInspectionError(
      "INVALID_IMAGE_PAYLOAD",
      `Invalid base64 image data for view "${view.view}".`,
    );
  }
  if (view.width <= 0 || view.height <= 0 || view.width > MAX_IMAGE_DIMENSION || view.height > MAX_IMAGE_DIMENSION) {
    throw new VisionInspectionError(
      "INVALID_IMAGE_PAYLOAD",
      `Image dimensions ${view.width}x${view.height} exceed allowed bounds (1..${MAX_IMAGE_DIMENSION}) for view "${view.view}".`,
    );
  }
  const approxBytes = Math.floor((cleanB64.length * 3) / 4);
  if (approxBytes > MAX_IMAGE_BYTES) {
    throw new VisionInspectionError(
      "INVALID_IMAGE_PAYLOAD",
      `Image payload (~${approxBytes} bytes) exceeds 5MB limit for view "${view.view}".`,
    );
  }
}

export interface SelectedVisionModel {
  modelId: string;
  displayName: string;
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
}

/**
 * Selects a verified image-input-capable model from OPENROUTER_MODEL_REGISTRY.
 * Throws if the explicitly requested model does not support image input.
 */
export function selectVisionCapableModel(preferredModelId?: string): SelectedVisionModel {
  const visionModels = OPENROUTER_MODEL_REGISTRY.filter(
    (m): m is OpenRouterModelEntry & { openrouterModelId: string } =>
      m.enabled && m.openrouterModelId !== null && m.capabilities?.imageInput === true,
  );

  if (preferredModelId) {
    const match = OPENROUTER_MODEL_REGISTRY.find(
      (m) => m.openrouterModelId === preferredModelId,
    );
    if (!match || !match.openrouterModelId) {
      throw new Error(`Model "${preferredModelId}" is not in OPENROUTER_MODEL_REGISTRY.`);
    }
    if (match.capabilities?.imageInput !== true) {
      throw new Error(
        `Model "${preferredModelId}" (${match.displayName}) does not support image input.`,
      );
    }
    return {
      modelId: match.openrouterModelId,
      displayName: match.displayName,
      inputPerMillionUsd: match.pricing?.inputPerMillionUsd ?? 0,
      outputPerMillionUsd: match.pricing?.outputPerMillionUsd ?? 0,
    };
  }

  // Prefer free-tier vision models first to avoid unexpected costs.
  const freeFirst =
    visionModels.find((m) => (m.pricing?.inputPerMillionUsd ?? 0) === 0) ?? visionModels[0];

  if (!freeFirst) {
    throw new Error("No enabled vision-capable model found in OPENROUTER_MODEL_REGISTRY.");
  }

  return {
    modelId: freeFirst.openrouterModelId,
    displayName: freeFirst.displayName,
    inputPerMillionUsd: freeFirst.pricing?.inputPerMillionUsd ?? 0,
    outputPerMillionUsd: freeFirst.pricing?.outputPerMillionUsd ?? 0,
  };
}

export type VisionReasoningConfig =
  | { effort: "low" | "medium" | "high" | "xhigh"; max_tokens?: never }
  | { max_tokens: number; effort?: never };

export interface OpenRouterVisionFetchInput {
  model: string;
  messages: Array<{
    role: "system" | "user";
    content:
      | string
      | Array<
          | { type: "text"; text: string }
          | { type: "image_url"; image_url: { url: string } }
        >;
  }>;
  temperature: number;
  max_tokens: number;
  reasoning?: VisionReasoningConfig;
  signal?: AbortSignal;
}

export interface VisionUsageMetadata {
  promptTokens?: number;
  completionTokens?: number;
  reasoningTokens?: number;
  totalTokens?: number;
  costUsd?: number;
  finishReason?: string;
}

export type VisionInspectionProfile = "quick" | "standard" | "deep";

export const VISION_INSPECTION_PROFILES: Record<
  VisionInspectionProfile,
  { maxTokens: number; description: string }
> = {
  quick: { maxTokens: 2048, description: "Basic visual assessment and obvious geometric issues." },
  standard: { maxTokens: 4096, description: "Detailed architectural critique and structured corrections." },
  deep: { maxTokens: 8192, description: "Complex multi-view architectural analysis." },
};

export interface VisionCostEstimate {
  modelId: string;
  estimatedInputTokens: number;
  maxOutputTokens: number;
  estimatedInputCostUsd: number;
  maxOutputCostUsd: number;
  maxTotalCostUsd: number;
}

/**
 * Eliminates redundant identical image payloads before sending to a vision model.
 */
export function deduplicateInspectionViews(
  views: RenderedInspectionView[],
): RenderedInspectionView[] {
  const seen = new Set<string>();
  const unique: RenderedInspectionView[] = [];
  for (const v of views) {
    const key = `${v.mimeType}:${v.base64Data.length}:${v.base64Data.slice(0, 64)}:${v.base64Data.slice(-64)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(v);
  }
  return unique;
}

/**
 * Estimates maximum request cost prior to invoking a paid vision model.
 */
export function estimateVisionRequestCost(
  model: SelectedVisionModel,
  views: RenderedInspectionView[],
  maxOutputTokens: number,
  textPromptTokens = 300,
): VisionCostEstimate {
  const estimatedInputTokens = textPromptTokens + views.length * 1000;
  const estimatedInputCostUsd = (estimatedInputTokens * model.inputPerMillionUsd) / 1_000_000;
  const maxOutputCostUsd = (maxOutputTokens * model.outputPerMillionUsd) / 1_000_000;
  return {
    modelId: model.modelId,
    estimatedInputTokens,
    maxOutputTokens,
    estimatedInputCostUsd,
    maxOutputCostUsd,
    maxTotalCostUsd: estimatedInputCostUsd + maxOutputCostUsd,
  };
}

export interface CreateOpenRouterVisionCallbackOptions {
  apiKey?: string;
  preferredModelId?: string;
  timeoutMs?: number;
  /** Task-based completion budget profile (default "standard" = 4096 tokens). */
  profile?: VisionInspectionProfile;
  /** Explicit completion budget override (takes precedence over profile). */
  maxTokens?: number;
  /** Optional OpenRouter unified reasoning config (effort OR max_tokens, mutually exclusive). */
  reasoning?: VisionReasoningConfig;
  /** Optional hard cost ceiling checked BEFORE sending any request. */
  maxCostUsd?: number;
  /** Optional usage/cost observer for live billing & telemetry tracking. */
  onUsage?: (usage: VisionUsageMetadata) => void;
  /** Optional injected transport for deterministic mock testing (no network calls). */
  fetchCompletion?: (body: OpenRouterVisionFetchInput) => Promise<string>;
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(candidate);
}

/**
 * Creates a real OpenRouter multimodal vision critique callback compatible with
 * runAutonomousVisualRefinementLoop().
 */
export function createOpenRouterVisionCritiqueCallback(
  options: CreateOpenRouterVisionCallbackOptions = {},
): (input: {
  scene: ArchitecturalSceneDocument;
  views: RenderedInspectionView[];
  iteration: number;
}) => Promise<StructuredVisualInspectionResult> {
  const selected = selectVisionCapableModel(options.preferredModelId);
  const timeoutMs = options.timeoutMs ?? 25_000;

  return async ({ scene, views, iteration }) => {
    if (!views || views.length === 0) {
      throw new VisionInspectionError(
        "INVALID_IMAGE_PAYLOAD",
        "Visual inspection requires at least one rendered image view.",
      );
    }
    const dedupedViews = deduplicateInspectionViews(views);
    for (const v of dedupedViews) {
      validateInspectionView(v);
    }

    const profileTokens = VISION_INSPECTION_PROFILES[options.profile ?? "standard"].maxTokens;
    const maxTokens =
      typeof options.maxTokens === "number" && Number.isFinite(options.maxTokens) && options.maxTokens > 0
        ? Math.floor(options.maxTokens)
        : profileTokens;

    if (typeof options.maxCostUsd === "number" && Number.isFinite(options.maxCostUsd)) {
      const est = estimateVisionRequestCost(selected, dedupedViews, maxTokens);
      if (est.maxTotalCostUsd > options.maxCostUsd) {
        throw new VisionInspectionError(
          "UNKNOWN_PROVIDER_ERROR",
          `Estimated max cost ($${est.maxTotalCostUsd.toFixed(5)}) exceeds configured budget ($${options.maxCostUsd.toFixed(5)}).`,
        );
      }
    }

    const systemPrompt = [
      "You are Studio's architectural visual inspector.",
      "Inspect ONLY the provided rendered images alongside the scene metadata.",
      "Do NOT claim engineering, structural, or building-code compliance from images alone.",
      "Return ONLY valid JSON matching:",
      '{"summary":string,"overallScore":0..100,"briefCompliance":boolean,"issues":[{"issue":string,"severity":"critical"|"major"|"minor"|"info","affectedComponent":string,"visualEvidence":string,"recommendedCorrection":string,"confidence":0..1,"geometricallyVerifiable":boolean}]}',
    ].join("\n");

    const userContent: Array<
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } }
    > = [
      {
        type: "text",
        text: `Iteration ${iteration} · Scene "${scene.title}" (${scene.strategy}, ${scene.typology}, ${scene.componentCount} components). Inspect the attached ${dedupedViews.length} rendered view(s): ${dedupedViews.map((v) => v.view).join(", ")}.`,
      },
      ...dedupedViews.map((v) => ({
        type: "image_url" as const,
        image_url: {
          url: `data:${v.mimeType};base64,${v.base64Data}`,
        },
      })),
    ];

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const payload: OpenRouterVisionFetchInput = {
      model: selected.modelId,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userContent },
      ],
      temperature: 0.1,
      max_tokens: maxTokens,
      ...(options.reasoning ? { reasoning: options.reasoning } : {}),
      signal: controller.signal,
    };

    try {
      let rawText: string;
      if (options.fetchCompletion) {
        rawText = await options.fetchCompletion(payload);
      } else {
        const apiKey = options.apiKey ?? process.env.OPENROUTER_API_KEY;
        if (!apiKey) {
          throw new Error("OPENROUTER_API_KEY is not configured for live visual inspection.");
        }
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: payload.model,
            messages: payload.messages,
            temperature: payload.temperature,
            max_tokens: payload.max_tokens,
            ...(payload.reasoning ? { reasoning: payload.reasoning } : {}),
          }),
          signal: controller.signal,
        });
        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          throw classifyVisionProviderError(
            res.status,
            errText || `OpenRouter vision request failed with HTTP ${res.status}`,
          );
        }
        const json = (await res.json()) as {
          choices?: Array<{ finish_reason?: string; message?: { content?: string } }>;
          usage?: {
            prompt_tokens?: number;
            completion_tokens?: number;
            total_tokens?: number;
            cost?: number;
            completion_tokens_details?: { reasoning_tokens?: number };
          };
        };
        const finishReason = json.choices?.[0]?.finish_reason;
        if (json.usage && options.onUsage) {
          options.onUsage({
            promptTokens: json.usage.prompt_tokens,
            completionTokens: json.usage.completion_tokens,
            reasoningTokens: json.usage.completion_tokens_details?.reasoning_tokens,
            totalTokens: json.usage.total_tokens,
            costUsd: json.usage.cost,
            finishReason,
          });
        }
        if (finishReason === "length") {
          throw new VisionInspectionError(
            "INVALID_MODEL_RESPONSE",
            `Vision response was truncated at max_tokens=${maxTokens} (finish_reason="length"). Increase maxTokens or configure reasoning allocation.`,
          );
        }
        rawText = json.choices?.[0]?.message?.content ?? "";
      }

      if (!rawText.trim()) {
        throw new VisionInspectionError(
          "INVALID_MODEL_RESPONSE",
          "Vision model returned an empty response (reasoning may have exhausted max_tokens).",
        );
      }

      const parsedJson = extractJsonObject(rawText);
      return StructuredVisualInspectionResultSchema.parse(parsedJson);
    } finally {
      clearTimeout(timer);
    }
  };
}
