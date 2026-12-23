import { notFound } from "next/navigation";
import { UUID_RE } from "@/features/projects/helpers";
import { FeedbackPanel } from "@/features/projects/ui/feedback";
import { requireUser } from "@/lib/supabase/server";
import type { ProjectFeedback } from "@/types/db";

export default async function ProjectFeedbackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const { user, supabase } = await requireUser();
  const { data, error } = await supabase.from("project_feedback").select("*")
    .eq("project_id", id).eq("user_id", user.id)
    .order("feedback_date", { ascending: false }).order("created_at", { ascending: false });
  if (error) throw new Error("Could not load faculty corrections.");
  return <FeedbackPanel projectId={id} feedback={data as ProjectFeedback[]} />;
}
