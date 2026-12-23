import { notFound } from "next/navigation";
import { UUID_RE } from "@/features/projects/helpers";
import { requireUser } from "@/lib/supabase/server";
import { signedUrls } from "@/lib/storage";
import { ProjectFilesPanel } from "@/features/projects/ui/files";
import type { ProjectFile } from "@/types/db";

export default async function ProjectFiles({ params }: PageProps<"/app/projects/[id]/files">) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const { supabase, user } = await requireUser();
  const { data, error } = await supabase.from("project_files").select("*").eq("project_id", id).order("created_at", { ascending: false });
  if (error) throw new Error("Could not load project files.");
  const files = (data as ProjectFile[]).filter((file) => file.storage_path.startsWith(`${user.id}/projects/${id}/`));
  const urls = await signedUrls(supabase, files.map((file) => file.storage_path));
  return <ProjectFilesPanel userId={user.id} projectId={id} files={files.map((file) => ({ ...file, url: urls.get(file.storage_path) ?? null }))} />;
}
