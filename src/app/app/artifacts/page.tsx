import Link from "next/link";
import { Layers, Search } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { groupLatestLogicalArtifacts } from "@/features/chat/revisions";

export const dynamic = "force-dynamic";

export default async function ArtifactsPage() {
  const { supabase } = await requireUser();
  const { data: artifacts } = await supabase
    .from("artifacts")
    .select("id, title, kind, payload, updated_at, conversation_id")
    .order("updated_at", { ascending: false })
    .limit(48);

  const items = groupLatestLogicalArtifacts(artifacts ?? []);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 sm:px-8">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Artifacts</h1>
        <Link
          href="/app/search"
          aria-label="Search artifacts"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card hover:bg-accent"
        >
          <Search className="h-4 w-4" />
        </Link>
      </header>

      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-border bg-card px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent">
            <Layers className="h-6 w-6 text-muted-foreground" />
          </div>
          <h2 className="text-base font-medium">No artifacts yet</h2>
          <p className="max-w-sm text-sm text-muted-foreground">
            Start a conversation in Chat to generate 3D models, floor plans, elevations, or documents.
          </p>
          <Link
            href="/app"
            className="mt-2 rounded-full bg-foreground px-4 py-2 text-xs font-medium text-background"
          >
            Go to Chat
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {items.map((item) => (
            <Link
              key={item.id}
              href={`/app/artifacts/${item.id}`}
              className="flex flex-col gap-3 rounded-[20px] border border-border bg-card p-4 transition-colors hover:bg-accent/50"
            >
              <div className="flex h-36 items-center justify-center rounded-xl bg-muted/40">
                <Layers className="h-8 w-8 text-muted-foreground" />
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="truncate text-sm font-medium">{item.title || "Untitled Artifact"}</span>
                <span className="text-xs text-muted-foreground">
                  {item.kind} · {new Date(item.updated_at).toLocaleDateString()}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
