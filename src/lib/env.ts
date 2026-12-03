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
      "Studio K is not configured: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (see .env.example).",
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
  AI_DAILY_REQUEST_LIMIT: int(40),
  AI_SESSION_REQUEST_LIMIT: int(8),
  AI_TIMEOUT_MS: int(45_000),
});

export type AiConfig =
  | { enabled: true; apiKey: string; model: string; dailyLimit: number; sessionLimit: number; timeoutMs: number }
  | { enabled: false; reason: string; dailyLimit: number; sessionLimit: number; timeoutMs: number };

/** Server-only. Never import from a client component. */
export function aiConfig(): AiConfig {
  const parsed = aiSchema.safeParse({
    GEMINI_API_KEY: process.env.GEMINI_API_KEY || undefined,
    GEMINI_MODEL: process.env.GEMINI_MODEL || undefined,
    AI_DAILY_REQUEST_LIMIT: process.env.AI_DAILY_REQUEST_LIMIT,
    AI_SESSION_REQUEST_LIMIT: process.env.AI_SESSION_REQUEST_LIMIT,
    AI_TIMEOUT_MS: process.env.AI_TIMEOUT_MS,
  });
  if (!parsed.success) {
    return { enabled: false, reason: "Invalid Gemini configuration", dailyLimit: 40, sessionLimit: 8, timeoutMs: 45_000 };
  }
  const e = parsed.data;
  const limits = { dailyLimit: e.AI_DAILY_REQUEST_LIMIT, sessionLimit: e.AI_SESSION_REQUEST_LIMIT, timeoutMs: e.AI_TIMEOUT_MS };
  if (!e.GEMINI_API_KEY) return { enabled: false, reason: "GEMINI_API_KEY is not set", ...limits };
  if (!e.GEMINI_MODEL) return { enabled: false, reason: "GEMINI_MODEL is not set", ...limits };
  return { enabled: true, apiKey: e.GEMINI_API_KEY, model: e.GEMINI_MODEL, ...limits };
}
