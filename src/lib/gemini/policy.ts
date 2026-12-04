import { createHash } from "node:crypto";
import { z } from "zod";

/**
 * Pure decision logic for Gemini calls: hashing, budget/cache decisions, error classification,
 * model-facing JSON schema and output normalisation. No network, no database: unit-tested.
 */

export const AI_KINDS = ["analyze", "resolve", "refine", "verify"] as const;
export type AiKind = (typeof AI_KINDS)[number];

export const AI_ERROR_CODES = [
  "unauthenticated",
  "ai_disabled",
  "consent_required",
  "budget_daily",
  "budget_session",
  "rate_limited",
  "timeout",
  "invalid_output",
  "provider_error",
  "bad_request",
] as const;
export type AiErrorCode = (typeof AI_ERROR_CODES)[number];

export const HTTP_STATUS: Record<AiErrorCode, number> = {
  unauthenticated: 401,
  ai_disabled: 403,
  consent_required: 403,
  budget_daily: 429,
  budget_session: 429,
  rate_limited: 429,
  timeout: 504,
  invalid_output: 502,
  provider_error: 502,
  bad_request: 400,
};

export class AiError extends Error {
  constructor(public code: AiErrorCode, message: string, public retryAfter?: number) {
    super(message);
    this.name = "AiError";
  }
}

// ------------------------------------------------------------------ hashing

/** JSON with object keys sorted recursively, so equal inputs always hash equally. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
}

export const sha256 = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex");

/** sha256(kind + model + canonical JSON of inputs + image digests). Images are hashed, never stored. */
export function requestHash(kind: AiKind, model: string, inputs: unknown, images: Uint8Array[]) {
  return sha256(`${kind}\n${model}\n${canonicalJson(inputs)}\n${images.map((b) => sha256(b)).join(",")}`);
}

// ------------------------------------------------------------------ budget + cache

export type BudgetInput = {
  now: Date;
  cached: unknown | null; // response of an `ok` row with the same hash, if any
  pendingCreatedAt: Date | null; // newest `pending` row with the same hash
  today: number; // calls counted today (UTC)
  session: number; // calls counted for this session
  dailyLimit: number;
  sessionLimit: number;
};

export type BudgetDecision =
  | { action: "cached"; response: unknown }
  | { action: "call" }
  | { action: "reject"; code: "rate_limited" | "budget_daily" | "budget_session"; retryAfter?: number };

/** Seconds until the next 00:00 UTC, when the daily budget resets. */
export function secondsUntilUtcMidnight(now: Date) {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(1, Math.ceil((next - now.getTime()) / 1000));
}

export function startOfUtcDay(now: Date) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

/** Cache first (free), then duplicate-submit suppression, then budgets. */
export function decideBudget(i: BudgetInput): BudgetDecision {
  if (i.cached !== null && i.cached !== undefined) return { action: "cached", response: i.cached };
  if (i.pendingCreatedAt) {
    const age = i.now.getTime() - i.pendingCreatedAt.getTime();
    if (age >= 0 && age < 60_000) return { action: "reject", code: "rate_limited", retryAfter: Math.ceil((60_000 - age) / 1000) };
  }
  if (i.today >= i.dailyLimit) return { action: "reject", code: "budget_daily", retryAfter: secondsUntilUtcMidnight(i.now) };
  if (i.session >= i.sessionLimit) return { action: "reject", code: "budget_session" };
  return { action: "call" };
}

// ------------------------------------------------------------------ provider errors

export type ProviderFailure = { code: "rate_limited" | "timeout" | "provider_error"; retryable: boolean; retryAfter?: number };

/** Reads `retryDelay: "34s"` (google.rpc.RetryInfo) or a Retry-After value from an error message. */
export function parseRetryAfter(message: string): number | undefined {
  const m = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(message) ?? /retry[- ]after["':\s]+(\d+)/i.exec(message);
  if (!m) return undefined;
  const s = Math.ceil(Number(m[1]));
  return Number.isFinite(s) && s > 0 ? Math.min(s, 86_400) : undefined;
}

export function classifyProviderError(err: unknown, timedOut: boolean): ProviderFailure {
  if (timedOut || (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError"))) {
    return { code: "timeout", retryable: false };
  }
  const status = typeof (err as { status?: unknown })?.status === "number" ? (err as { status: number }).status : undefined;
  const message = err instanceof Error ? err.message : String(err);
  if (status === 429) return { code: "rate_limited", retryable: false, retryAfter: parseRetryAfter(message) };
  if (status !== undefined && status >= 500) return { code: "provider_error", retryable: true };
  if (status !== undefined) return { code: "provider_error", retryable: false };
  // No HTTP status: network failure (fetch failed, ECONNRESET, ...).
  return { code: "provider_error", retryable: true };
}

// ------------------------------------------------------------------ schemas

type Json = Record<string, unknown>;
// Gemini rejects schemas with too many possible states ("too many states for serving"). Array length
// limits, numeric bounds and string length limits multiply those states: measured on the Analysis schema
// against the school photos, keeping types, enums and descriptions while dropping those limits is
// accepted. The strict Zod schema still validates every response, so the limits are enforced after
// generation.
const KEEP = new Set(["type", "properties", "required", "items", "enum", "anyOf", "description"]);

/**
 * Converts a Zod schema to the JSON Schema subset Gemini's `responseJsonSchema` accepts:
 * drops pattern/length/$schema/additionalProperties, turns tuples into fixed-length arrays and
 * exclusiveMinimum into minimum. The strict Zod schema re-validates every response afterwards.
 */
export function toGeminiSchema(schema: z.ZodType): Json {
  return sanitize(z.toJSONSchema(schema, { target: "draft-2020-12", io: "output" }) as Json);
}

function sanitize(node: Json): Json {
  const out: Json = {};
  if (Array.isArray(node.prefixItems)) {
    const items = node.prefixItems as Json[];
    out.type = "array";
    out.items = sanitize(items[0] ?? {});
    return out;
  }
  for (const [k, v] of Object.entries(node)) {
    if (!KEEP.has(k)) continue;
    if (k === "properties") out[k] = Object.fromEntries(Object.entries(v as Record<string, Json>).map(([pk, pv]) => [pk, sanitize(pv)]));
    else if (k === "items") {
      if (v && typeof v === "object") out[k] = sanitize(v as Json);
    } else if (k === "anyOf") out[k] = (v as Json[]).map(sanitize);
    else out[k] = v;
  }
  return out;
}

// ------------------------------------------------------------------ output normalisation

const ID_KEYS = new Set(["id", "elementId", "questionId"]);

export function slugId(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "item";
}

/**
 * Deterministic clean-up before strict validation (not a model "repair"): trims strings and arrays
 * to the schema's limits (Gemini ignores maxLength), slugs ids consistently, and clips region
 * width/height that overshoot the image edge. Values outside 0..1 are left alone so they fail.
 */
export function normaliseOutput(value: unknown, schema: z.ZodType): unknown {
  return walk(value, z.toJSONSchema(schema, { target: "draft-2020-12", io: "output" }) as Json, "");
}

function walk(v: unknown, s: Json | undefined, key: string): unknown {
  if (!s) return v;
  if (Array.isArray(s.anyOf)) {
    if (v === null) return v;
    const branch = (s.anyOf as Json[]).find((b) => b.type !== "null");
    return walk(v, branch, key);
  }
  if (typeof v === "string") {
    let out = v;
    if (ID_KEYS.has(key) && out) out = slugId(out);
    return typeof s.maxLength === "number" && out.length > s.maxLength ? out.slice(0, s.maxLength) : out;
  }
  if (Array.isArray(v)) {
    const arr = typeof s.maxItems === "number" ? v.slice(0, s.maxItems) : v;
    if (Array.isArray(s.prefixItems)) return arr.map((x, i) => walk(x, (s.prefixItems as Json[])[i], ""));
    return arr.map((x) => walk(x, s.items as Json | undefined, ""));
  }
  if (v && typeof v === "object") {
    const props = (s.properties ?? {}) as Record<string, Json>;
    const out: Record<string, unknown> = {};
    for (const [k, prop] of Object.entries(props)) {
      if (Object.hasOwn(v, k)) out[k] = walk((v as Record<string, unknown>)[k], prop, k);
    }
    return clipRegion(out);
  }
  return v;
}

function clipRegion(o: Record<string, unknown>) {
  const { x, y, w, h } = o;
  if ([x, y, w, h].every((n) => typeof n === "number") && Object.keys(o).length === 4) {
    // Model regions a few pixels outside the image are clipped to it rather than rejected.
    const clamp = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));
    const nx = clamp(x as number), ny = clamp(y as number);
    return { x: nx, y: ny, w: Math.min(clamp(w as number), 1 - nx), h: Math.min(clamp(h as number), 1 - ny) };
  }
  return o;
}

/** Parses model text into the strict schema. Throws AiError("invalid_output") with a safe message. */
export function parseModelOutput<T>(text: string | undefined, schema: z.ZodType<T>): T {
  if (!text) throw new AiError("invalid_output", "The AI returned no usable result. Try again, or continue without AI.");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new AiError("invalid_output", "The AI returned malformed data. Try again, or continue without AI.");
  }
  const parsed = schema.safeParse(normaliseOutput(raw, schema));
  if (!parsed.success) {
    const where = parsed.error.issues[0]?.path.join(".") || "root";
    throw new AiError("invalid_output", `The AI result did not match the expected structure (at ${where}). Nothing was saved. Try again.`);
  }
  return parsed.data;
}
