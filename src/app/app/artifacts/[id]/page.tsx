import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { UUID_RE } from "@/features/projects/helpers";
import { ArtifactPresentation } from "@/components/artifacts/artifact-presentation";
import { filterRevisionsForArtifact } from "@/features/chat/revisions";
import { AiArchitecturalSpec, buildArchitecturalModelFromAiSpec } from "@/lib/3d-engine/ai-architect";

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

  const rawPayloadObj = artifact.payload && typeof artifact.payload === "object"
    ? (artifact.payload as { archSpec?: unknown })
    : null;
  const parsedArchSpec = rawPayloadObj?.archSpec
    ? AiArchitecturalSpec.safeParse(rawPayloadObj.archSpec)
    : null;
  const serverArchModel = parsedArchSpec?.success
    ? buildArchitecturalModelFromAiSpec(parsedArchSpec.data)
    : null;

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
      <main className="flex min-h-dvh w-full flex-col bg-canvas p-2 sm:p-4">
        <ArtifactPresentation
          artifactId={artifact.id}
          title={artifact.title || "Studio Deliverable"}
          kind={artifact.kind}
          updatedAt={artifact.updated_at}
          payload={artifact.payload}
          revisions={revisions}
          serverArchModel={serverArchModel}
        />
      </main>
    );
  }

  return (
    <div className="flex min-h-[calc(100dvh-4rem)] flex-col bg-canvas text-ink">
      <header className="flex items-center justify-between border-b border-line bg-raised/90 px-4 py-3 backdrop-blur-sm">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/app/artifacts"
            aria-label="Back to Artifacts"
            className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink transition-colors hover:border-line-strong hover:bg-canvas"
          >
            <ArrowLeft className="size-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="max-w-[220px] truncate text-sm font-semibold text-ink sm:max-w-md">
              {artifact.title || "Artifact"}
            </h1>
            <p className="text-[11px] text-ink-muted">Architectural Presentation</p>
          </div>
        </div>

        {artifact.conversation_id && (
          <Link
            href={`/app?c=${artifact.conversation_id}`}
            className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-line-strong hover:bg-canvas"
          >
            <MessageCircle className="size-3.5 text-accent" />
            <span>Open Chat</span>
          </Link>
        )}
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col p-3 sm:p-6">
        <ArtifactPresentation
          artifactId={artifact.id}
          title={artifact.title || "Studio Deliverable"}
          kind={artifact.kind}
          updatedAt={artifact.updated_at}
          payload={artifact.payload}
          revisions={revisions}
          serverArchModel={serverArchModel}
        />
      </main>
    </div>
  );
}
