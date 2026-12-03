import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabaseServer } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";

const ALLOWED_NEXT = /^\/(app(\/[\w\-/]*)?|reset-password)$/;

/** Handles invite, recovery and PKCE links from Supabase Auth emails. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  if (!isSupabaseConfigured()) return NextResponse.redirect(new URL("/login?error=link", url));
  const nextParam = url.searchParams.get("next") ?? "/app";
  const next = ALLOWED_NEXT.test(nextParam) ? nextParam : "/app";
  const supabase = await supabaseServer();

  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;

  let ok = false;
  if (code) ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && type) ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;

  // Invited users set their password first.
  const target = ok ? (type === "invite" || type === "recovery" ? "/reset-password" : next) : "/login?error=link";
  return NextResponse.redirect(new URL(target, url.origin));
}
