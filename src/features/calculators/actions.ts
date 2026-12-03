"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { runCalculator } from "./forms";
import { calculatorBySlug } from "./registry";

const inputsSchema = z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,39}$/), z.string().max(14000));
const saveSchema = z.object({
  calculator: z.string(), label: z.string().trim().max(200).optional(), inputs: inputsSchema,
  projectId: z.uuid().nullish(), entryId: z.uuid().optional(),
  result: z.unknown().optional(), summary: z.string().optional(),
});

type ActionResult = { ok: true } | { ok: false; error: string };
type SaveResult = { ok: true; id: string } | { ok: false; error: string };

export async function saveCalculation(payload: z.input<typeof saveSchema>): Promise<SaveResult> {
  const { user, supabase } = await requireUser();
  const parsed = saveSchema.safeParse(payload);
  if (!parsed.success || !calculatorBySlug(parsed.data.calculator)) return { ok: false, error: "Invalid calculation details." };
  const { calculator, label, projectId, entryId, inputs } = parsed.data;
  if (Object.entries(inputs).reduce((sum, [key, value]) => sum + key.length + value.length, 0) > 20000) {
    return { ok: false, error: "The calculation has too many inputs to save." };
  }
  const calculation = runCalculator(calculator, inputs, inputs.unitSystem === "imperial" ? "imperial" : "metric");
  if (!calculation.ok) return { ok: false, error: calculation.errors[0] ?? "Check your inputs before saving." };
  if (projectId) {
    const { data: project } = await supabase.from("projects").select("id").eq("id", projectId).eq("user_id", user.id).maybeSingle();
    if (!project) return { ok: false, error: "That project is unavailable." };
  }
  const { values, steps, warnings, summary } = calculation.result;
  const record = { user_id: user.id, calculator, label: label || null, inputs, result: { values, steps, warnings }, summary, project_id: projectId ?? null };
  const { data, error } = entryId && projectId
    ? await supabase.from("calculator_entries").update({ project_id: projectId }).eq("id", entryId)
      .eq("user_id", user.id).eq("calculator", calculator).is("project_id", null).select("id").maybeSingle()
    : await supabase.from("calculator_entries").insert(record).select("id").single();
  if (error || !data) return { ok: false, error: "Could not save the calculation. Check that it is still available and try again." };
  revalidatePath("/app/measure");
  revalidatePath(`/app/measure/${calculator}`);
  if (projectId) revalidatePath(`/app/projects/${projectId}`);
  return { ok: true, id: data.id };
}

export async function setCalculatorFavourite(slug: string, favourite: boolean): Promise<ActionResult> {
  const { user, supabase } = await requireUser();
  if (!calculatorBySlug(slug) || typeof favourite !== "boolean") return { ok: false, error: "Unknown calculator." };
  const { error } = favourite
    ? await supabase.from("calculator_favourites").upsert({ user_id: user.id, calculator: slug }, { onConflict: "user_id,calculator", ignoreDuplicates: true })
    : await supabase.from("calculator_favourites").delete().eq("user_id", user.id).eq("calculator", slug);
  if (error) return { ok: false, error: "Could not update the favourite. Try again." };
  revalidatePath("/app");
  revalidatePath("/app/measure");
  revalidatePath(`/app/measure/${slug}`);
  return { ok: true };
}
