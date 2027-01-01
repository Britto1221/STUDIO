import "server-only";
import { createHmac, timingSafeEqual, createHash } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { currentUser, supabaseServer, type SessionUser } from "@/lib/supabase/server";

export const ADMIN_SESSION_COOKIE = "studio_admin_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(sha256(a), sha256(b));
}

function signingSecret(env: Record<string, string | undefined> = process.env): string | null {
  const explicit = env.STUDIO_ADMIN_SESSION_SECRET?.trim();
  if (explicit) return explicit;
  const master = env.STUDIO_ADMIN_PASSWORD?.trim();
  if (!master) return null;
  // Domain-separated derivation prevents cross-protocol reuse with bridge HMAC tokens.
  return createHmac("sha256", master).update("studio-admin-session-v1").digest("hex");
}

export function isAdminEnvConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.STUDIO_ADMIN_EMAIL?.trim() && env.STUDIO_ADMIN_PASSWORD?.trim());
}

/**
 * Verifies admin email & password strictly against environment variables
 * (`STUDIO_ADMIN_EMAIL` and `STUDIO_ADMIN_PASSWORD`) using constant-time comparison.
 * Fails closed when either variable is unset.
 */
export function verifyAdminCredentials(
  email: string,
  password: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const expectedEmail = env.STUDIO_ADMIN_EMAIL?.trim().toLowerCase();
  const expectedPassword = env.STUDIO_ADMIN_PASSWORD;
  if (!expectedEmail || !expectedPassword) return false;
  const emailOk = safeEqual(email.trim().toLowerCase(), expectedEmail);
  const passwordOk = safeEqual(password, expectedPassword);
  return emailOk && passwordOk;
}

export function createAdminSessionToken(
  email: string,
  env: Record<string, string | undefined> = process.env,
  nowMs = Date.now(),
): string | null {
  const secret = signingSecret(env);
  if (!secret) return null;
  const payload = Buffer.from(
    JSON.stringify({ email: email.trim().toLowerCase(), exp: nowMs + SESSION_TTL_MS }),
    "utf8",
  ).toString("base64url");
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyAdminSessionToken(
  token: string | undefined | null,
  env: Record<string, string | undefined> = process.env,
  nowMs = Date.now(),
): { email: string } | null {
  if (!token) return null;
  const expectedEmail = env.STUDIO_ADMIN_EMAIL?.trim().toLowerCase();
  const secret = signingSecret(env);
  if (!expectedEmail || !secret) return null;

  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!payload || !sig) return null;

  const expectedSig = createHmac("sha256", secret).update(payload).digest("base64url");
  if (!safeEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      email?: string;
      exp?: number;
    };
    if (!parsed.email || typeof parsed.exp !== "number") return null;
    if (parsed.exp <= nowMs) return null;
    if (!safeEqual(parsed.email.toLowerCase(), expectedEmail)) return null;
    return { email: parsed.email };
  } catch {
    return null;
  }
}

/**
 * Legacy helper retained for compatibility with owner checks.
 * Always requires an exact match against STUDIO_ADMIN_EMAIL (or STUDIO_OWNER_EMAIL/ID when set).
 */
export function isAdminOwner(
  user: SessionUser | null,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!user) return false;
  const adminEmail = env.STUDIO_ADMIN_EMAIL?.trim().toLowerCase();
  const requiredId = env.STUDIO_OWNER_USER_ID?.trim();
  const requiredEmail = env.STUDIO_OWNER_EMAIL?.trim().toLowerCase() || adminEmail;
  if (requiredId && user.id !== requiredId) return false;
  if (requiredEmail && (user.email ?? "").toLowerCase() !== requiredEmail) return false;
  return Boolean(requiredEmail || requiredId);
}

async function getAdminSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(ADMIN_SESSION_COOKIE)?.value;
  const session = verifyAdminSessionToken(token);
  if (!session) return null;

  // Prefer the authenticated Supabase user ID when a chat session is also active so RLS queries bind naturally.
  const sbUser = await currentUser().catch(() => null);
  return {
    id: sbUser?.id ?? "admin-env-owner",
    email: session.email,
  };
}

/** Server-component gate for /admin pages. Fails closed to /admin/login. */
export async function requireAdminPage() {
  const user = await getAdminSessionUser();
  if (!user) redirect("/admin/login");
  return { user, supabase: await supabaseServer() };
}

/** Route-handler gate for /api/admin/** endpoints. Fails closed with 401. */
export async function requireAdminApi() {
  if (!isAdminEnvConfigured()) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: "Admin authentication is not configured (set STUDIO_ADMIN_EMAIL and STUDIO_ADMIN_PASSWORD)." },
        { status: 503 },
      ),
    };
  }
  const user = await getAdminSessionUser();
  if (!user) {
    return { ok: false as const, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return { ok: true as const, user, supabase: await supabaseServer() };
}
