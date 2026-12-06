import { z } from "zod";

/**
 * Public config is safe in the client bundle. Server config is read lazily so a
 * missing Gemini key disables AI features instead of crashing the app.
 */
const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  NEXT_PUBLIC_APP_URL: z.url().optional(),
});

export function publicEnv() {
  const parsed = publicSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || undefined,
  });
  if (!parsed.success) {
    throw new Error(
      "Studio is not configured: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (see .env.example).",
    );
  }
  return parsed.data;
}

export function isSupabaseConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

const int = (fallback: number) => z.coerce.number().int().positive().catch(fallback);

const optionalUsd = z.preprocess(
  (v) => (v === "" || v === undefined ? undefined : v),
  z.coerce.number().positive().max(500).optional(),
);

const aiSchema = z.object({
  GEMINI_API_KEY: z.string().min(10).optional(),
  GEMINI_MODEL: z.string().min(3).optional(),
  GEMINI_LAYOUT_MODEL: z.string().min(3).optional(),
  AI_DAILY_REQUEST_LIMIT: int(40),
  AI_SESSION_REQUEST_LIMIT: int(12),
  AI_DAILY_COST_LIMIT_USD: optionalUsd,
  AI_SESSION_COST_LIMIT_USD: optionalUsd,
  AI_TIMEOUT_MS: int(45_000),
  AI_RECOGNITION: z.enum(["single", "multipass", "layout"]).catch("layout"),
  AI_LAYOUT_TIMEOUT_MS: int(180_000),
});

export type AiConfig =
  | {
      enabled: true;
      apiKey: string;
      model: string;
      layoutModel: string;
      layoutTimeoutMs: number;
      dailyLimit: number;
      sessionLimit: number;
      dailyCostLimitUsd?: number;
      sessionCostLimitUsd?: number;
      timeoutMs: number;
      recognition: Recognition;
    }
  | {
      enabled: false;
      reason: string;
      dailyLimit: number;
      sessionLimit: number;
      dailyCostLimitUsd?: number;
      sessionCostLimitUsd?: number;
      timeoutMs: number;
      recognition: Recognition;
    };

/**
 * "layout" (default) reads each plan reference walls first in one call, and falls back to the focused passes for a
 * reference whose walls enclose no rooms; "multipass" runs only the focused passes (up to 9 calls after the header
 * call); "single" keeps one call.
 */
export type Recognition = "single" | "multipass" | "layout";

/** Server-only. Never import from a client component. */
export function aiConfig(): AiConfig {
  if (process.env.STUDIO_SYNTHETIC_E2E === "1") {
    return { enabled: false, reason: "Live AI is disabled in synthetic tests.", dailyLimit: 0, sessionLimit: 0, timeoutMs: 0, recognition: "single" };
  }
  const parsed = aiSchema.safeParse({
    GEMINI_API_KEY: process.env.GEMINI_API_KEY || undefined,
    GEMINI_MODEL: process.env.GEMINI_MODEL || undefined,
    GEMINI_LAYOUT_MODEL: process.env.GEMINI_LAYOUT_MODEL || undefined,
    AI_DAILY_REQUEST_LIMIT: process.env.AI_DAILY_REQUEST_LIMIT,
    AI_SESSION_REQUEST_LIMIT: process.env.AI_SESSION_REQUEST_LIMIT,
    AI_DAILY_COST_LIMIT_USD: process.env.AI_DAILY_COST_LIMIT_USD,
    AI_SESSION_COST_LIMIT_USD: process.env.AI_SESSION_COST_LIMIT_USD,
    AI_TIMEOUT_MS: process.env.AI_TIMEOUT_MS,
    AI_RECOGNITION: process.env.AI_RECOGNITION || undefined,
    AI_LAYOUT_TIMEOUT_MS: process.env.AI_LAYOUT_TIMEOUT_MS,
  });
  if (!parsed.success) {
    return { enabled: false, reason: "Invalid Gemini configuration", dailyLimit: 40, sessionLimit: 12, timeoutMs: 45_000, recognition: "layout" };
  }
  const e = parsed.data;
  const limits = {
    dailyLimit: e.AI_DAILY_REQUEST_LIMIT,
    sessionLimit: e.AI_SESSION_REQUEST_LIMIT,
    ...(e.AI_DAILY_COST_LIMIT_USD !== undefined ? { dailyCostLimitUsd: e.AI_DAILY_COST_LIMIT_USD } : {}),
    ...(e.AI_SESSION_COST_LIMIT_USD !== undefined ? { sessionCostLimitUsd: e.AI_SESSION_COST_LIMIT_USD } : {}),
    timeoutMs: e.AI_TIMEOUT_MS,
    recognition: e.AI_RECOGNITION,
  };
  if (!e.GEMINI_API_KEY) return { enabled: false, reason: "GEMINI_API_KEY is not set", ...limits };
  if (!e.GEMINI_MODEL) return { enabled: false, reason: "GEMINI_MODEL is not set", ...limits };
  return {
    enabled: true, apiKey: e.GEMINI_API_KEY, model: e.GEMINI_MODEL,
    layoutModel: e.GEMINI_LAYOUT_MODEL ?? e.GEMINI_MODEL, layoutTimeoutMs: Math.min(e.AI_LAYOUT_TIMEOUT_MS, 220_000),
    ...limits,
  };
}
