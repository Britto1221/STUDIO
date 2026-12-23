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

const aiSchema = z.object({
  GEMINI_API_KEY: z.string().min(10).optional(),
  GEMINI_MODEL: z.string().min(3).optional(),
  GEMINI_LAYOUT_MODEL: z.string().min(3).optional(),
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
      timeoutMs: number;
      recognition: Recognition;
    }
  | {
      enabled: false;
      reason: string;
      timeoutMs: number;
      recognition: Recognition;
    };

/**
 * "layout" (default) reads each plan reference walls first in one call, and falls back to the focused passes for a
 * reference whose walls enclose no rooms; "multipass" runs only the focused passes (up to 9 calls after the header
 * call); "single" keeps one call.
 */
export type Recognition = "single" | "multipass" | "layout";

export const PRIMARY_GEMINI_MODEL = "gemini-4-hydrogen";

const isGeminiModelId = (model: string) => /^(?:models\/)?gemini-/i.test(model.trim()) && !/luna/i.test(model);
const isIsolatedEvalHarness = (apiKey: string) =>
  process.env.NODE_ENV === "test" &&
  Boolean(process.env.VITEST || process.env.VITEST_WORKER_ID) &&
  (apiKey === "local-adapter-only" || apiKey === "local-evaluation-route-adapter");

/** Server-only. Never import from a client component. */
export function aiConfig(): AiConfig {
  if (process.env.STUDIO_SYNTHETIC_E2E === "1") {
    return { enabled: false, reason: "Live AI is disabled in synthetic tests.", timeoutMs: 0, recognition: "single" };
  }
  const parsed = aiSchema.safeParse({
    GEMINI_API_KEY: process.env.GEMINI_API_KEY || undefined,
    GEMINI_MODEL: process.env.GEMINI_MODEL || undefined,
    GEMINI_LAYOUT_MODEL: process.env.GEMINI_LAYOUT_MODEL || undefined,
    AI_TIMEOUT_MS: process.env.AI_TIMEOUT_MS,
    AI_RECOGNITION: process.env.AI_RECOGNITION || undefined,
    AI_LAYOUT_TIMEOUT_MS: process.env.AI_LAYOUT_TIMEOUT_MS,
  });
  if (!parsed.success) {
    return { enabled: false, reason: "Invalid Gemini configuration", timeoutMs: 45_000, recognition: "layout" };
  }
  const e = parsed.data;
  const limits = {
    timeoutMs: e.AI_TIMEOUT_MS,
    recognition: e.AI_RECOGNITION,
  };
  if (!e.GEMINI_API_KEY) return { enabled: false, reason: "GEMINI_API_KEY is not set", ...limits };
  const model = e.GEMINI_MODEL ?? PRIMARY_GEMINI_MODEL;
  const layoutModel = e.GEMINI_LAYOUT_MODEL ?? model;
  const evalHarness = isIsolatedEvalHarness(e.GEMINI_API_KEY);
  if (!evalHarness && (!isGeminiModelId(model) || !isGeminiModelId(layoutModel))) {
    return { enabled: false, reason: "Testing-only or non-Gemini models cannot be used in production.", ...limits };
  }
  return {
    enabled: true, apiKey: e.GEMINI_API_KEY, model,
    layoutModel, layoutTimeoutMs: Math.min(e.AI_LAYOUT_TIMEOUT_MS, 220_000),
    ...limits,
  };
}
