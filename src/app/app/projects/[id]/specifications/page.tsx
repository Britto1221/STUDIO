import { notFound } from "next/navigation";
import { UUID_RE } from "@/features/projects/helpers";
import { requireUser } from "@/lib/supabase/server";
import { SpecificationsPanel } from "@/features/projects/ui/specifications";
import type { ProjectSpec } from "@/types/db";

export default async function ProjectSpecifications({ params }: PageProps<"/app/projects/[id]/specifications">) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("project_specs").select("*").eq("project_id", id).order("category").order("label");
  if (error) throw new Error("Could not load project specifications.");
  return <SpecificationsPanel projectId={id} specs={data as ProjectSpec[]} />;
}
