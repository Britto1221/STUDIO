import { OPENROUTER_MODEL_REGISTRY, type OpenRouterModelEntry } from "./registry";

export type ProviderId = "google" | "groq" | "nvidia" | "openrouter";

export type GoogleAccountId = "google_account_a" | "google_account_b" | "google_account_c";

export type PricingTier = "FREE" | "PAID" | "UNKNOWN";

export interface ModelCapabilityFlags {
  text: boolean;
  vision: boolean;
  audio: boolean;
  tools: boolean;
  structuredJson: boolean;
  streaming: boolean;
  contextWindow?: number;
}

export interface RequiredCapabilities {
  text?: boolean;
  vision?: boolean;
  audio?: boolean;
  tools?: boolean;
  structuredJson?: boolean;
  streaming?: boolean;
  minContextWindow?: number;
}

export interface ProviderModelRecord {
  provider: ProviderId;
  accountId?: GoogleAccountId;
  modelId: string;
  displayName: string;
  /** Verified provider-neutral canonical identity (never guessed from display names). */
  canonicalModelKey: string;
  /** Additional explicitly verified equivalent canonical IDs. */
  verifiedEquivalenceKeys?: readonly string[];
  pricingTier: PricingTier;
  inputPerMillionUsd: number | null;
  outputPerMillionUsd: number | null;
  capabilities: ModelCapabilityFlags;
  source: "studio-registry" | "live-catalog" | "env-config";
  checkedAt: string;
}

export interface ProviderAccountAvailability {
  provider: ProviderId;
  accountId?: GoogleAccountId;
  configured: boolean;
  envVarChecked: string;
}

export interface CapabilityCheckResult {
  ok: boolean;
  missing: string[];
}

export type RoutingFailureCode =
  | "timeout"
  | "server_error"
  | "rate_limited"
  | "unavailable"
  | "quota_exhausted"
  | "invalid_credentials"
  | "bad_request"
  | "invalid_model"
  | "safety_refusal"
  | "cancelled"
  | "unknown_error";

export interface ClassifiedRoutingFailure {
  code: RoutingFailureCode;
  eligibleForFallback: boolean;
  reason: string;
  httpStatus?: number;
}

export interface RoutingAttemptTrace {
  attempt: number;
  provider: ProviderId;
  accountId?: GoogleAccountId;
  modelId: string;
  status: "succeeded" | "failed" | "skipped";
  failureCode?: RoutingFailureCode;
  eligibleForFallback?: boolean;
  httpStatus?: number;
  latencyMs: number;
  note?: string;
}

/** Secret-free routing telemetry attached to responses/logs. */
export interface RoutingTrace {
  requestedProvider: ProviderId;
  requestedModelId: string;
  canonicalModelKey: string;
  finalProvider: ProviderId | null;
  finalAccountId?: GoogleAccountId;
  finalModelId: string | null;
  fallbackUsed: boolean;
  totalAttempts: number;
  maxAttempts: number;
  blockedReason?: string;
  attempts: RoutingAttemptTrace[];
}

/**
 * Classifies model pricing strictly:
 * - FREE only when BOTH input and output per-million rates are explicitly finite 0.
 * - PAID when either rate is > 0.
 * - UNKNOWN whenever pricing is missing or non-finite. NEVER treated as FREE.
 */
export function classifyPricingTier(
  inputPerMillionUsd: number | null | undefined,
  outputPerMillionUsd: number | null | undefined,
): PricingTier {
  const validIn = typeof inputPerMillionUsd === "number" && Number.isFinite(inputPerMillionUsd) && inputPerMillionUsd >= 0;
  const validOut = typeof outputPerMillionUsd === "number" && Number.isFinite(outputPerMillionUsd) && outputPerMillionUsd >= 0;
  if (!validIn || !validOut) return "UNKNOWN";
  if (inputPerMillionUsd === 0 && outputPerMillionUsd === 0) return "FREE";
  return "PAID";
}

/** Rejects wildcard/auto-router IDs such as `openrouter/free` so Studio never silently swaps models. */
export function isAutoRouterModelId(modelId: string): boolean {
  const normalized = modelId.trim().toLowerCase();
  return (
    normalized === "openrouter/free" ||
    normalized === "openrouter/auto" ||
    normalized.endsWith("/auto") ||
    normalized === "auto"
  );
}

/** Checks whether a provider model is strictly eligible for zero-cost fallback. */
export function isFreeFallbackEligible(record: ProviderModelRecord): boolean {
  if (isAutoRouterModelId(record.modelId)) return false;
  return record.pricingTier === "FREE";
}

/**
 * Projects Studio's existing OPENROUTER_MODEL_REGISTRY into normalized routing records.
 * Avoids maintaining a duplicate static registry.
 */
export function buildNormalizedOpenRouterCatalog(
  registry: readonly OpenRouterModelEntry[] = OPENROUTER_MODEL_REGISTRY,
  checkedAt = new Date().toISOString(),
): ProviderModelRecord[] {
  const out: ProviderModelRecord[] = [];
  for (const entry of registry) {
    if (!entry.enabled || entry.availability === "preview" || !entry.openrouterModelId) continue;
    if (isAutoRouterModelId(entry.openrouterModelId)) continue;
    const inputRate = entry.pricing?.inputPerMillionUsd ?? null;
    const outputRate = entry.pricing?.outputPerMillionUsd ?? null;
    out.push({
      provider: "openrouter",
      modelId: entry.openrouterModelId,
      displayName: entry.displayName,
      canonicalModelKey: normalizeCanonicalKey(entry.openrouterModelId),
      pricingTier: classifyPricingTier(inputRate, outputRate),
      inputPerMillionUsd: inputRate,
      outputPerMillionUsd: outputRate,
      capabilities: {
        text: true,
        vision: Boolean(entry.capabilities?.imageInput),
        audio: false,
        tools: Boolean(entry.capabilities?.tools ?? entry.supportsTools),
        structuredJson: Boolean(entry.capabilities?.structuredOutputs || entry.capabilities?.jsonMode),
        streaming: Boolean(entry.capabilities?.streaming ?? true),
        contextWindow: entry.contextWindow,
      },
      source: "studio-registry",
      checkedAt,
    });
  }
  return out;
}

/** Normalizes a model ID into a lowercase canonical key (strips `:free` suffix and `models/` prefix only). */
export function normalizeCanonicalKey(modelId: string): string {
  return modelId
    .trim()
    .toLowerCase()
    .replace(/^models\//, "")
    .replace(/:free$/, "");
}

/**
 * Lightweight in-memory TTL cache for normalized live provider catalogues.
 */
export class ProviderCatalogCache {
  private readonly entries = new Map<string, { expiresAt: number; records: ProviderModelRecord[] }>();

  constructor(private readonly defaultTtlMs = 5 * 60 * 1000) {}

  get(key: string, now = Date.now()): ProviderModelRecord[] | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (now >= entry.expiresAt) {
      this.entries.delete(key);
      return null;
    }
    return entry.records;
  }

  set(key: string, records: ProviderModelRecord[], ttlMs = this.defaultTtlMs, now = Date.now()): void {
    this.entries.set(key, { expiresAt: now + ttlMs, records });
  }

  clear(): void {
    this.entries.clear();
  }
}

/**
 * Strictly checks whether a candidate record is an exact verified match for the requested model.
 * Never matches by display name guessing, substring, or wildcard routers.
 */
export function isCanonicalModelMatch(
  requested: Pick<ProviderModelRecord, "provider" | "modelId" | "canonicalModelKey" | "verifiedEquivalenceKeys">,
  candidate: ProviderModelRecord,
): boolean {
  if (isAutoRouterModelId(candidate.modelId)) return false;

  // 1. Exact same provider + model ID
  if (candidate.provider === requested.provider && candidate.modelId === requested.modelId) {
    return true;
  }

  // 2. Exact canonical identity key
  const reqKeys = new Set<string>([
    requested.canonicalModelKey.trim().toLowerCase(),
    ...(requested.verifiedEquivalenceKeys ?? []).map((k) => k.trim().toLowerCase()),
  ]);
  const candKeys = new Set<string>([
    candidate.canonicalModelKey.trim().toLowerCase(),
    ...(candidate.verifiedEquivalenceKeys ?? []).map((k) => k.trim().toLowerCase()),
  ]);

  for (const key of reqKeys) {
    if (key && candKeys.has(key)) return true;
  }
  return false;
}

/** Verifies that a candidate model satisfies all required request capabilities. */
export function checkCapabilityCompatibility(
  required: RequiredCapabilities,
  candidate: ProviderModelRecord,
): CapabilityCheckResult {
  const missing: string[] = [];
  const caps = candidate.capabilities;

  if (required.text && !caps.text) missing.push("text");
  if (required.vision && !caps.vision) missing.push("vision");
  if (required.audio && !caps.audio) missing.push("audio");
  if (required.tools && !caps.tools) missing.push("tools");
  if (required.structuredJson && !caps.structuredJson) missing.push("structuredJson");
  if (required.streaming && !caps.streaming) missing.push("streaming");
  if (
    typeof required.minContextWindow === "number" &&
    required.minContextWindow > 0 &&
    (typeof caps.contextWindow !== "number" || caps.contextWindow < required.minContextWindow)
  ) {
    missing.push(`contextWindow>=${required.minContextWindow}`);
  }

  return { ok: missing.length === 0, missing };
}

/**
 * Classifies provider failures into eligible (retry/fallback) vs ineligible (fail closed).
 * Never exposes API keys or authorization headers in `reason`.
 */
export function classifyRoutingFailure(input: {
  httpStatus?: number;
  code?: string;
  message?: string;
  aborted?: boolean;
}): ClassifiedRoutingFailure {
  if (input.aborted || input.code === "cancelled" || input.code === "aborted") {
    return { code: "cancelled", eligibleForFallback: false, reason: "Request was cancelled by caller.", httpStatus: input.httpStatus };
  }

  const msg = (input.message ?? "").toLowerCase();
  const status = input.httpStatus;

  if (input.code === "safety_refusal" || /\b(safety|content_filter|prohibited_content|recitation)\b/.test(msg)) {
    return { code: "safety_refusal", eligibleForFallback: false, reason: "Provider refused request due to safety policy.", httpStatus: status };
  }

  if (status === 401 || status === 403 || input.code === "invalid_api_key" || input.code === "invalid_credentials") {
    return { code: "invalid_credentials", eligibleForFallback: false, reason: "Provider rejected configured credentials.", httpStatus: status };
  }

  if (status === 400 || input.code === "bad_request" || input.code === "unsupported_effort") {
    return { code: "bad_request", eligibleForFallback: false, reason: "Request payload rejected as invalid.", httpStatus: status };
  }

  if (input.code === "invalid_model" || (status === 404 && !/temporarily|unavailable|overloaded/.test(msg))) {
    return { code: "invalid_model", eligibleForFallback: false, reason: "Requested model identifier is invalid or not found.", httpStatus: status };
  }

  if (input.code === "timeout" || status === 408 || status === 504 || /timeout|timed out|abort/.test(msg)) {
    return { code: "timeout", eligibleForFallback: true, reason: "Provider request timed out.", httpStatus: status };
  }

  if (status === 429 || input.code === "rate_limited") {
    return { code: "rate_limited", eligibleForFallback: true, reason: "Provider rate limit reached.", httpStatus: status };
  }

  if (status === 402 || input.code === "insufficient_credits" || input.code === "quota_exhausted" || /quota|insufficient credits|billing/.test(msg)) {
    return { code: "quota_exhausted", eligibleForFallback: true, reason: "Provider quota exhausted.", httpStatus: status };
  }

  if (status === 503 || input.code === "unavailable" || /unavailable|overloaded|capacity/.test(msg)) {
    return { code: "unavailable", eligibleForFallback: true, reason: "Provider temporarily unavailable.", httpStatus: status };
  }

  if (typeof status === "number" && status >= 500 && status <= 599) {
    return { code: "server_error", eligibleForFallback: true, reason: `Provider server error (HTTP ${status}).`, httpStatus: status };
  }

  if (input.code === "network_error" || /fetch failed|econnreset|enotfound|network/.test(msg)) {
    return { code: "unavailable", eligibleForFallback: true, reason: "Network failure contacting provider.", httpStatus: status };
  }

  return { code: "unknown_error", eligibleForFallback: false, reason: "Unclassified provider error; failing closed.", httpStatus: status };
}

/**
 * Reports which provider accounts have keys present in the environment WITHOUT returning key values.
 */
export function resolveConfiguredProviderAccounts(
  env: Record<string, string | undefined> = process.env,
): ProviderAccountAvailability[] {
  const has = (name: string) => Boolean(env[name]?.trim());
  const hasGoogleA = has("GEMINI_API_KEY") || has("GOOGLE_API_KEY_A");
  const hasGoogleB = has("GEMINI_API_KEY_B") || has("GOOGLE_API_KEY_B");
  const hasGoogleC = has("GEMINI_API_KEY_C") || has("GOOGLE_API_KEY_C");

  return [
    { provider: "google", accountId: "google_account_a", configured: hasGoogleA, envVarChecked: "GEMINI_API_KEY / GOOGLE_API_KEY_A" },
    { provider: "google", accountId: "google_account_b", configured: hasGoogleB, envVarChecked: "GEMINI_API_KEY_B / GOOGLE_API_KEY_B" },
    { provider: "google", accountId: "google_account_c", configured: hasGoogleC, envVarChecked: "GEMINI_API_KEY_C / GOOGLE_API_KEY_C" },
    { provider: "groq", configured: has("GROQ_API_KEY"), envVarChecked: "GROQ_API_KEY" },
    { provider: "nvidia", configured: has("NVIDIA_API_KEY"), envVarChecked: "NVIDIA_API_KEY" },
    { provider: "openrouter", configured: has("OPENROUTER_API_KEY"), envVarChecked: "OPENROUTER_API_KEY" },
  ];
}

function providerOrderFor(primary: ProviderId): ProviderId[] {
  switch (primary) {
    case "google":
      return ["google", "groq", "nvidia", "openrouter"];
    case "groq":
      return ["groq", "nvidia", "google", "openrouter"];
    case "nvidia":
      return ["nvidia", "groq", "google", "openrouter"];
    case "openrouter":
      return ["openrouter", "google", "groq", "nvidia"];
  }
}

export interface BuildFallbackChainInput {
  requested: ProviderModelRecord;
  catalog: readonly ProviderModelRecord[];
  requiredCapabilities: RequiredCapabilities;
  configuredAccounts: readonly ProviderAccountAvailability[];
  maxAttempts?: number;
}

export interface BuiltFallbackChain {
  candidates: ProviderModelRecord[];
  skipped: Array<{ provider: ProviderId; accountId?: GoogleAccountId; modelId: string; reason: string }>;
}

/**
 * Builds the deterministic, capability-checked, free-only fallback chain for a user-selected model.
 * - Preserves exact user-selected model identity via `isCanonicalModelMatch`.
 * - Enforces all required capabilities (vision, tools, audio, structuredJson, streaming, contextWindow).
 * - Never allows PAID or UNKNOWN-priced fallback models.
 * - Never allows `openrouter/free` or wildcard auto-routers.
 */
export function buildFallbackChain(input: BuildFallbackChainInput): BuiltFallbackChain {
  const maxAttempts = Math.max(1, Math.min(input.maxAttempts ?? 5, 8));
  const order = providerOrderFor(input.requested.provider);
  const candidates: ProviderModelRecord[] = [];
  const skipped: BuiltFallbackChain["skipped"] = [];
  const seen = new Set<string>();

  const isConfigured = (provider: ProviderId, accountId?: GoogleAccountId) => {
    if (provider === "google") {
      if (accountId) {
        return input.configuredAccounts.some((a) => a.provider === "google" && a.accountId === accountId && a.configured);
      }
      return input.configuredAccounts.some((a) => a.provider === "google" && a.configured);
    }
    return input.configuredAccounts.some((a) => a.provider === provider && a.configured);
  };

  for (const provider of order) {
    const matches = input.catalog.filter((rec) => rec.provider === provider);
    for (const rec of matches) {
      if (!isCanonicalModelMatch(input.requested, rec)) continue;

      const isPrimary =
        rec.provider === input.requested.provider &&
        rec.modelId === input.requested.modelId &&
        rec.accountId === input.requested.accountId;

      if (!isConfigured(rec.provider, rec.accountId)) {
        skipped.push({ provider: rec.provider, accountId: rec.accountId, modelId: rec.modelId, reason: "account_not_configured" });
        continue;
      }

      const capCheck = checkCapabilityCompatibility(input.requiredCapabilities, rec);
      if (!capCheck.ok) {
        skipped.push({
          provider: rec.provider,
          accountId: rec.accountId,
          modelId: rec.modelId,
          reason: `missing_capabilities:${capCheck.missing.join(",")}`,
        });
        continue;
      }

      // Primary attempt follows the user's explicit model selection; fallbacks MUST be strictly FREE.
      if (!isPrimary && !isFreeFallbackEligible(rec)) {
        skipped.push({
          provider: rec.provider,
          accountId: rec.accountId,
          modelId: rec.modelId,
          reason: isAutoRouterModelId(rec.modelId)
            ? "auto_router_forbidden"
            : `pricing_tier_${rec.pricingTier.toLowerCase()}`,
        });
        continue;
      }

      const dedupeKey = `${rec.provider}|${rec.accountId ?? ""}|${rec.modelId}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      candidates.push(rec);
    }
  }

  // Ensure exact Google account order A -> B -> C when Google entries exist.
  const googleRank: Record<string, number> = {
    google_account_a: 0,
    google_account_b: 1,
    google_account_c: 2,
  };
  candidates.sort((a, b) => {
    const pDiff = order.indexOf(a.provider) - order.indexOf(b.provider);
    if (pDiff !== 0) return pDiff;
    if (a.provider === "google" && b.provider === "google") {
      return (googleRank[a.accountId ?? "google_account_a"] ?? 9) - (googleRank[b.accountId ?? "google_account_a"] ?? 9);
    }
    return 0;
  });

  return { candidates: candidates.slice(0, maxAttempts), skipped };
}

export interface ExecuteRoutingInput<T> {
  requested: ProviderModelRecord;
  catalog: readonly ProviderModelRecord[];
  requiredCapabilities: RequiredCapabilities;
  configuredAccounts: readonly ProviderAccountAvailability[];
  maxAttempts?: number;
  signal?: AbortSignal;
  /** When true, prevents automatic fallback because a non-idempotent side effect/tool already executed. */
  nonIdempotentToolExecuted?: () => boolean;
  invoke: (candidate: ProviderModelRecord, attemptIndex: number) => Promise<T>;
  classifyError?: (error: unknown) => ClassifiedRoutingFailure;
}

export type ExecuteRoutingResult<T> =
  | { ok: true; value: T; routingTrace: RoutingTrace }
  | { ok: false; error: unknown; failure: ClassifiedRoutingFailure; routingTrace: RoutingTrace };

function defaultClassifyError(error: unknown): ClassifiedRoutingFailure {
  if (error && typeof error === "object") {
    const e = error as { status?: unknown; httpStatus?: unknown; code?: unknown; message?: unknown; name?: unknown };
    const httpStatus =
      typeof e.httpStatus === "number" ? e.httpStatus : typeof e.status === "number" ? e.status : undefined;
    const code = typeof e.code === "string" ? e.code : undefined;
    const message = typeof e.message === "string" ? e.message : error instanceof Error ? error.message : String(error);
    const aborted = e.name === "AbortError" || e.name === "TimeoutError" || code === "cancelled";
    return classifyRoutingFailure({ httpStatus, code, message, aborted });
  }
  return classifyRoutingFailure({ message: String(error) });
}

/**
 * Executes a model request across the bounded, model-aware, free-only fallback chain.
 * Never retries cancelled requests, invalid credentials, invalid payloads, safety refusals,
 * or after non-idempotent tool execution has already occurred.
 */
export async function executeWithModelRouting<T>(
  input: ExecuteRoutingInput<T>,
): Promise<ExecuteRoutingResult<T>> {
  const maxAttempts = Math.max(1, Math.min(input.maxAttempts ?? 5, 8));
  const chain = buildFallbackChain({
    requested: input.requested,
    catalog: input.catalog,
    requiredCapabilities: input.requiredCapabilities,
    configuredAccounts: input.configuredAccounts,
    maxAttempts,
  });

  const trace: RoutingTrace = {
    requestedProvider: input.requested.provider,
    requestedModelId: input.requested.modelId,
    canonicalModelKey: input.requested.canonicalModelKey,
    finalProvider: null,
    finalModelId: null,
    fallbackUsed: false,
    totalAttempts: 0,
    maxAttempts,
    attempts: [],
  };

  if (chain.candidates.length === 0) {
    trace.blockedReason = chain.skipped[0]?.reason ?? "no_eligible_provider";
    const failure: ClassifiedRoutingFailure = {
      code: "unavailable",
      eligibleForFallback: false,
      reason: `No eligible provider available for model ${input.requested.modelId}.`,
    };
    return { ok: false, error: new Error(failure.reason), failure, routingTrace: trace };
  }

  let lastError: unknown;
  let lastFailure: ClassifiedRoutingFailure = {
    code: "unknown_error",
    eligibleForFallback: false,
    reason: "Routing did not execute.",
  };

  for (let i = 0; i < chain.candidates.length; i++) {
    const candidate = chain.candidates[i];

    if (input.signal?.aborted) {
      const failure = classifyRoutingFailure({ aborted: true });
      trace.blockedReason = "cancelled";
      return { ok: false, error: new Error(failure.reason), failure, routingTrace: trace };
    }

    if (i > 0 && input.nonIdempotentToolExecuted?.()) {
      trace.blockedReason = "non_idempotent_tool_already_executed";
      return { ok: false, error: lastError, failure: lastFailure, routingTrace: trace };
    }

    const startedAt = Date.now();
    trace.totalAttempts = i + 1;

    try {
      const value = await input.invoke(candidate, i);
      trace.finalProvider = candidate.provider;
      trace.finalAccountId = candidate.accountId;
      trace.finalModelId = candidate.modelId;
      trace.fallbackUsed = i > 0;
      trace.attempts.push({
        attempt: i + 1,
        provider: candidate.provider,
        accountId: candidate.accountId,
        modelId: candidate.modelId,
        status: "succeeded",
        latencyMs: Date.now() - startedAt,
      });
      return { ok: true, value, routingTrace: trace };
    } catch (error) {
      const failure = (input.classifyError ?? defaultClassifyError)(error);
      lastError = error;
      lastFailure = failure;
      trace.attempts.push({
        attempt: i + 1,
        provider: candidate.provider,
        accountId: candidate.accountId,
        modelId: candidate.modelId,
        status: "failed",
        failureCode: failure.code,
        eligibleForFallback: failure.eligibleForFallback,
        httpStatus: failure.httpStatus,
        latencyMs: Date.now() - startedAt,
        note: failure.reason,
      });

      if (!failure.eligibleForFallback) {
        trace.blockedReason = `ineligible_failure:${failure.code}`;
        return { ok: false, error, failure, routingTrace: trace };
      }
    }
  }

  trace.blockedReason = "all_eligible_attempts_exhausted";
  return { ok: false, error: lastError, failure: lastFailure, routingTrace: trace };
}
