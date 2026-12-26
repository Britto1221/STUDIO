import { notFound } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import { UUID_RE } from "@/features/projects/helpers";
import { ArtifactPresentation } from "@/components/artifacts/artifact-presentation";
import { filterRevisionsForArtifact } from "@/features/chat/revisions";

export const dynamic = "force-dynamic";

export default async function EmbeddedArtifactViewerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();

  const { supabase } = await requireUser();
  const { data: artifact } = await supabase
    .from("artifacts")
    .select("id, title, kind, payload, conversation_id, created_at, updated_at")
    .eq("id", id)
    .maybeSingle();

  if (!artifact) notFound();

  const { data: siblingRevisions } = artifact.conversation_id
    ? await supabase
        .from("artifacts")
        .select("id, title, created_at, payload")
        .eq("conversation_id", artifact.conversation_id)
        .eq("kind", artifact.kind)
        .order("created_at", { ascending: false })
        .limit(20)
    : { data: null };

  const revisions = filterRevisionsForArtifact(
    artifact.id,
    artifact.payload,
    (siblingRevisions ?? [{ id: artifact.id, title: artifact.title, created_at: artifact.created_at, payload: artifact.payload }]).map((r) => ({
      id: r.id,
      title: r.title,
      createdAt: r.created_at,
      payload: r.payload,
    })),
  );

  return (
    <main className="flex min-h-dvh w-full flex-col bg-[#F7F6F0] p-2 sm:p-4">
      <ArtifactPresentation
        artifactId={artifact.id}
        title={artifact.title || "Studio Deliverable"}
        kind={artifact.kind}
        updatedAt={artifact.updated_at}
        payload={artifact.payload}
        revisions={revisions}
      />
    </main>
  );
}
