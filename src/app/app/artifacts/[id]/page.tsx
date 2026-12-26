import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { UUID_RE } from "@/features/projects/helpers";
import { ArtifactPresentation } from "@/components/artifacts/artifact-presentation";
import { filterRevisionsForArtifact } from "@/features/chat/revisions";

export const dynamic = "force-dynamic";

export default async function ArtifactViewerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ embed?: string }>;
}) {
  const { id } = await params;
  const resolvedSearch = searchParams ? await searchParams : {};
  const isEmbed = resolvedSearch?.embed === "1";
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

  if (isEmbed) {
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

  return (
    <div className="flex min-h-[calc(100dvh-4rem)] flex-col bg-[#0B0B0B] text-[#F2F2F2]">
      <header className="flex items-center justify-between px-4 py-3">
        <div className="flex items-center gap-3">
          <Link
            href="/app/artifacts"
            aria-label="Back to Artifacts"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#222222] text-[#F2F2F2]"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <h1 className="max-w-[220px] truncate text-sm font-medium sm:max-w-md">
            {artifact.title || "Artifact"}
          </h1>
        </div>

        {artifact.conversation_id && (
          <Link
            href={`/app?c=${artifact.conversation_id}`}
            className="flex items-center gap-1.5 rounded-full bg-[#222222] px-3 py-1.5 text-xs text-[#F2F2F2]"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            <span>Open Chat</span>
          </Link>
        )}
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-3 pb-6">
        <ArtifactPresentation
          artifactId={artifact.id}
          title={artifact.title || "Studio Deliverable"}
          kind={artifact.kind}
          updatedAt={artifact.updated_at}
          payload={artifact.payload}
          revisions={revisions}
        />
      </main>
    </div>
  );
}
