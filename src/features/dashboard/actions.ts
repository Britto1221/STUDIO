"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";

export type ActionResult = { ok: true } | { ok: false; error: string };

export async function completeTask(id: string): Promise<ActionResult> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "That task could not be found." };
  const { supabase, user } = await requireUser();
  const { error } = await supabase
    .from("project_tasks")
    .update({ status: "done", completed_at: new Date().toISOString() })
    .eq("id", parsed.data)
    .eq("user_id", user.id);
  if (error) return { ok: false, error: "Could not mark the task done. Try again." };
  revalidatePath("/app");
  return { ok: true };
}

const SECTION_IDS = ["deadlines", "tasks", "projects", "recent", "sessions", "favourites"] as const;

export async function saveHiddenSections(hidden: string[]): Promise<ActionResult> {
  const parsed = z.array(z.enum(SECTION_IDS)).max(SECTION_IDS.length).safeParse(hidden);
  if (!parsed.success) return { ok: false, error: "Invalid selection." };
  const { supabase, user } = await requireUser();
  const { data } = await supabase.from("profiles").select("dashboard").eq("id", user.id).maybeSingle();
  const dashboard = { ...((data?.dashboard as object | null) ?? {}), hidden: [...new Set(parsed.data)] };
  const { error } = await supabase.from("profiles").update({ dashboard }).eq("id", user.id);
  if (error) return { ok: false, error: "Could not save your layout." };
  revalidatePath("/app");
  return { ok: true };
}
