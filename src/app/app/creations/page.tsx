import Link from "next/link";
import { ArrowRight, Box, FileText, Layers, Palette } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { listArtifacts } from "@/features/chat/store";

export const dynamic = "force-dynamic";

export default async function CreationsPage() {
  const { supabase } = await requireUser();
  const artifacts = await listArtifacts(supabase, { limit: 60 });

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4">
        <div>
          <p className="font-hand text-[19px] text-ink-muted">saved creations</p>
          <h1 className="font-display text-[28px] font-medium tracking-[-0.02em] text-ink">
            Studio Creations &amp; 3D Artifacts
          </h1>
        </div>
        <Link
          href="/app"
          className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-[13px] font-medium text-accent-ink hover:opacity-90"
        >
          <span>New in chat</span>
          <ArrowRight className="size-3.5" />
        </Link>
      </header>

      {artifacts.length === 0 ? (
        <div className="rounded-2xl border border-line bg-raised p-8 text-center">
          <Box className="mx-auto mb-3 size-8 text-ink-muted" />
          <p className="font-display text-[19px] text-ink">No saved artifacts yet</p>
          <p className="mt-1 text-[14px] text-ink-muted">
            Ask Studio in chat to generate a 3D concept, material palette, or sheet layout and it will appear here automatically.
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {artifacts.map((art) => (
            <li key={art.id} className="overflow-hidden rounded-2xl border border-line bg-raised shadow-xs">
              {art.thumbnail_url ? (
                <div className="aspect-[16/9] border-b border-line bg-surface">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={art.thumbnail_url} alt={art.title} className="size-full object-cover" />
                </div>
              ) : (
                <div className="flex aspect-[16/9] items-center justify-center border-b border-line bg-surface text-ink-muted">
                  {art.kind === "palette" ? (
                    <Palette className="size-7" />
                  ) : art.kind === "sheet" ? (
                    <Layers className="size-7" />
                  ) : (
                    <FileText className="size-7" />
                  )}
                </div>
              )}
              <div className="p-4">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="rounded-full bg-butter/70 px-2 py-0.5 text-[11px] font-medium text-ink">
                    {art.kind.replace("_", " ")}
                  </span>
                  <span className="text-[11px] text-ink-faint">v{art.version}</span>
                </div>
                <h2 className="truncate font-display text-[17px] font-medium text-ink">{art.title}</h2>
                {art.summary ? <p className="mt-0.5 line-clamp-2 text-[12px] text-ink-muted">{art.summary}</p> : null}
                {((art.kind === "3d_model" && !art.payload.sourceMonument) || (art.kind === "sheet" && art.parent_id)) ? (
                  <Link href={`/app/creations/${art.kind === "sheet" ? art.parent_id : art.id}/sheet`}
                    className="mt-3 block text-[12px] font-medium text-accent hover:underline">Open jury sheet</Link>
                ) : null}
                {art.conversation_id ? (
                  <Link
                    href={`/app?c=${art.conversation_id}`}
                    className="mt-3 inline-flex items-center gap-1 text-[12px] font-medium text-accent hover:underline"
                  >
                    <span>Open in conversation</span>
                    <ArrowRight className="size-3" />
                  </Link>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
