"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { listAllObjects, removeObjects } from "@/lib/storage";

export type ActionResult = { ok: true } | { ok: false; error: string };
const fail = (error: string): ActionResult => ({ ok: false, error });

const profileSchema = z.object({
  displayName: z.string().trim().max(80, "Use 80 characters or fewer."),
  units: z.enum(["metric", "imperial"]),
});

export async function updateProfile(input: { displayName: string; units: string }): Promise<ActionResult> {
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid profile.");
  const { supabase, user } = await requireUser();
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: parsed.data.displayName || null, units: parsed.data.units })
    .eq("id", user.id);
  if (error) return fail("Could not save your profile. Try again.");
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function updateTheme(theme: string): Promise<ActionResult> {
  const parsed = z.enum(["system", "light", "dark"]).safeParse(theme);
  if (!parsed.success) return fail("Invalid theme.");
  const { supabase, user } = await requireUser();
  const { error } = await supabase.from("profiles").update({ theme: parsed.data }).eq("id", user.id);
  return error ? fail("Could not save the theme.") : { ok: true };
}

/** Consent is recorded server-side; turning AI off clears it so it must be given again. */
export async function setAiEnabled(enabled: boolean): Promise<ActionResult> {
  const parsed = z.boolean().safeParse(enabled);
  if (!parsed.success) return fail("Invalid request.");
  const { supabase, user } = await requireUser();
  const { error } = await supabase
    .from("profiles")
    .update({ ai_enabled: parsed.data, ai_consent_at: parsed.data ? new Date().toISOString() : null })
    .eq("id", user.id);
  if (error) return fail("Could not change the AI setting. Try again.");
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function setMemoryEnabled(enabled: boolean): Promise<ActionResult> {
  const parsed = z.boolean().safeParse(enabled);
  if (!parsed.success) return fail("Invalid request.");
  const { supabase, user } = await requireUser();
  const { error } = await supabase.from("profiles").update({ memory_enabled: parsed.data }).eq("id", user.id);
  if (error) return fail("Could not change conversational memory. Try again.");
  revalidatePath("/app", "layout");
  return { ok: true };
}

const passwordSchema = z
  .object({ password: z.string().min(10, "Use at least 10 characters.").max(200), confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: "The two passwords do not match.", path: ["confirm"] });

export async function changePassword(input: { password: string; confirm: string }): Promise<ActionResult> {
  const parsed = passwordSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid password.");
  const { supabase } = await requireUser();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return fail(error.code === "same_password" ? "Choose a password you have not used before." : "Could not change the password. Sign in again and retry.");
  }
  return { ok: true };
}

/**
 * Erases the user's storage objects and every row they own (including the AI usage ledger, through the
 * delete_my_data() function). The login itself remains; the owner removes it in the Supabase dashboard.
 */
export async function deleteAllData(confirmation: string): Promise<ActionResult> {
  if (confirmation !== "DELETE") return fail("Type DELETE exactly to confirm.");
  const { supabase, user } = await requireUser();
  try {
    await removeObjects(supabase, await listAllObjects(supabase, user.id));
  } catch {
    return fail("Could not remove your files. Nothing else was deleted; try again.");
  }
  const { error } = await supabase.rpc("delete_my_data");
  if (error) return fail("Your files were removed but your records could not be deleted. Try again.");
  revalidatePath("/app", "layout");
  return { ok: true };
}
