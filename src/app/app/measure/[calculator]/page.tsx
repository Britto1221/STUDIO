import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Notice } from "@/components/ui/misc";
import { FORMS, type Fields } from "@/features/calculators/forms";
import { calculatorBySlug } from "@/features/calculators/registry";
import { Workbench, type SavedCalculation } from "@/features/calculators/workbench";
import { requireUser } from "@/lib/supabase/server";

export async function generateMetadata({ params }: { params: Promise<{ calculator: string }> }): Promise<Metadata> {
  return { title: calculatorBySlug((await params).calculator)?.name ?? "Measure" };
}

const uuid = z.uuid();
const resultSchema = z.object({
  values: z.array(z.object({ label: z.string(), value: z.union([z.number(), z.string()]), unit: z.string().optional(), precision: z.number().int().min(0).max(20).optional() })).min(1),
  steps: z.array(z.string()), warnings: z.array(z.string()),
});

export default async function CalculatorPage({ params, searchParams }: {
  params: Promise<{ calculator: string }>;
  searchParams: Promise<{ project?: string | string[]; entry?: string | string[] }>;
}) {
  const [{ calculator: slug }, { project, entry }] = await Promise.all([params, searchParams]);
  const calculator = calculatorBySlug(slug);
  if (!calculator || !FORMS[slug]) notFound();
  const { user, supabase } = await requireUser();
  const entryId = uuid.safeParse(entry);
  const [profile, favourite, projects, saved] = await Promise.all([
    supabase.from("profiles").select("units").eq("id", user.id).maybeSingle(),
    supabase.from("calculator_favourites").select("calculator").eq("user_id", user.id).eq("calculator", slug).maybeSingle(),
    supabase.from("projects").select("id, name").eq("user_id", user.id).neq("status", "archived").order("name"),
    entryId.success ? supabase.from("calculator_entries").select("id, inputs, label, project_id, result, summary").eq("id", entryId.data)
      .eq("user_id", user.id).eq("calculator", slug).maybeSingle() : null,
  ]);
  const ownProjects = projects.data ?? [];
  let initial: SavedCalculation | undefined;
  if (saved?.data) {
    const { id, inputs, label, project_id, summary, result } = saved.data;
    const fields = Object.fromEntries(Object.entries(inputs ?? {}).filter(([, value]) => typeof value === "string")) as Fields;
    const parsed = resultSchema.safeParse(result);
    initial = { id, fields, label, projectId: project_id, result: parsed.success ? { ...parsed.data, summary } : undefined };
  }
  return <>
    {entry && !initial ? <Notice tone="danger" className="mx-auto mb-4 max-w-6xl">This history entry could not be opened. You can still use the calculator.</Notice> : null}
    {projects.error ? <Notice tone="danger" className="mx-auto mb-4 max-w-6xl">Projects could not be loaded. Refresh to attach a result.</Notice> : null}
    <Workbench key={initial?.id ?? slug} calculator={calculator} favourite={Boolean(favourite.data)}
      system={profile.data?.units === "imperial" ? "imperial" : "metric"} projects={ownProjects} initial={initial}
      projectId={typeof project === "string" && ownProjects.some((item) => item.id === project) ? project : undefined} />
  </>;
}
