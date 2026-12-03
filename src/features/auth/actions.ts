"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";

export type AuthState = { error?: string; message?: string } | undefined;

const credentials = z.object({
  email: z.email().max(254),
  password: z.string().min(8).max(200),
});

/** Only same-site relative paths under /app are allowed as post-login targets. */
function safeNext(value: FormDataEntryValue | null) {
  const v = typeof value === "string" ? value : "";
  return /^\/app(\/[\w\-/]*)?$/.test(v) ? v : "/app";
}

export async function signIn(_: AuthState, form: FormData): Promise<AuthState> {
  const parsed = credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "Enter your email and a password of at least 8 characters." };
  if (!isSupabaseConfigured()) return { error: "Sign-in is unavailable until Supabase is configured." };
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  // One generic message: do not reveal whether the account exists.
  if (error) return { error: error.status === 429 ? "Too many attempts. Wait a minute and try again." : "Email or password is incorrect." };
  redirect(safeNext(form.get("next")));
}

export async function requestReset(_: AuthState, form: FormData): Promise<AuthState> {
  const email = z.email().safeParse(form.get("email"));
  if (!email.success) return { error: "Enter a valid email address." };
  if (!isSupabaseConfigured()) return { error: "Password reset is unavailable until Supabase is configured." };
  const supabase = await supabaseServer();
  const origin = process.env.NEXT_PUBLIC_APP_URL;
  await supabase.auth.resetPasswordForEmail(email.data, origin ? { redirectTo: new URL("/auth/callback?next=/reset-password", origin).href } : undefined);
  return { message: "If that address has an account, a reset link is on its way." };
}

export async function updatePassword(_: AuthState, form: FormData): Promise<AuthState> {
  const pw = z.string().min(10, "Use at least 10 characters.").max(200).safeParse(form.get("password"));
  if (!pw.success) return { error: pw.error.issues[0]?.message ?? "Invalid password." };
  if (form.get("password") !== form.get("confirm")) return { error: "The two passwords do not match." };
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.updateUser({ password: pw.data });
  if (error) return { error: "Could not update the password. Request a new reset link and try again." };
  redirect("/app");
}

export async function signOut() {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  redirect("/login");
}
