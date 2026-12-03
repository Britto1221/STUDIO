import { NotesPanel } from "@/features/projects/ui/notes";
import { requireUser } from "@/lib/supabase/server";

export default async function ProjectNotesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, supabase } = await requireUser();
  const { data, error } = await supabase.from("project_notes").select("id,title,body,updated_at")
    .eq("project_id", id).eq("user_id", user.id).order("updated_at", { ascending: false });
  if (error) throw new Error("Could not load project notes.");
  return <NotesPanel projectId={id} initialNotes={data} />;
}
