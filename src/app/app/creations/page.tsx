import Link from "next/link";
import { ArrowRight, Box, Download, FileText, Layers, Palette } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { requireUser } from "@/lib/supabase/server";
import { listArtifacts } from "@/features/chat/store";
import { safeFileName } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function CreationsPage() {
  const { supabase } = await requireUser();
  const artifacts = await listArtifacts(supabase, { limit: 60 });

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Studio Creations & 3D Artifacts"
        description="Saved 3D models, material palettes, architectural documents and sheet presentations."
        actions={
          <Button asChild size="sm" variant="primary">
            <Link href="/app">
              <span>New in chat</span>
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </Button>
        }
      />

      {artifacts.length === 0 ? (
        <Panel>
          <EmptyState
            icon={<Box aria-hidden />}
            title="No saved artifacts yet"
            body="Ask Studio in chat to generate a 3D concept, material palette, or sheet layout and it will appear here automatically."
          />
        </Panel>
      ) : (
        <ul className="grid grid-cols-1 gap-x-5 gap-y-7 sm:grid-cols-2 xl:grid-cols-3">
          {artifacts.map((art) => {
            const pdfBase64 = art.kind === "sheet" && typeof art.payload.pdfBase64 === "string" ? art.payload.pdfBase64 : null;
            return (
              <li key={art.id} className="min-w-0 border-b border-line pb-2">
                {art.thumbnail_url ? (
                  <div className="aspect-[4/3] overflow-hidden rounded-lg bg-surface">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={art.thumbnail_url} alt={art.title} loading="lazy" decoding="async" className="size-full object-contain" />
                  </div>
                ) : (
                  <div className="flex aspect-[4/3] items-center justify-center rounded-lg bg-surface text-ink-muted">
                    {art.kind === "palette" ? (
                      <Palette className="size-7" aria-hidden />
                    ) : art.kind === "sheet" ? (
                      <Layers className="size-7" aria-hidden />
                    ) : (
                      <FileText className="size-7" aria-hidden />
                    )}
                  </div>
                )}
                <div className="py-3">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="rounded-full bg-butter px-2 py-0.5 text-[11px] font-medium text-ink">
                      {art.kind.replace("_", " ")}
                    </span>
                    <span className="num text-[11px] text-ink-faint">v{art.version}</span>
                  </div>
                  <h2 className="truncate font-display text-[17px] font-medium text-ink">{art.title}</h2>
                  {art.summary ? <p className="mt-0.5 line-clamp-2 text-[12px] text-ink-muted">{art.summary}</p> : null}
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    {((art.kind === "3d_model" && !art.payload.sourceMonument) || (art.kind === "sheet" && art.parent_id)) ? (
                      <Link href={`/app/creations/${art.kind === "sheet" ? art.parent_id : art.id}/sheet`}
                        className="text-[12px] font-medium text-accent hover:underline">Open jury sheet</Link>
                    ) : null}
                    {pdfBase64 ? (
                      <a
                        href={`data:application/pdf;base64,${pdfBase64}`}
                        download={`${safeFileName(art.title).replace(/\.[^.]+$/, "") || "sheet"}.pdf`}
                        className="inline-flex items-center gap-1 text-[12px] font-medium text-accent hover:underline"
                      >
                        <Download className="size-3" aria-hidden />
                        <span>Download PDF</span>
                      </a>
                    ) : null}
                    {art.conversation_id ? (
                      <Link
                        href={`/app?c=${art.conversation_id}`}
                        className="inline-flex items-center gap-1 text-[12px] font-medium text-accent hover:underline"
                      >
                        <span>Open in conversation</span>
                        <ArrowRight className="size-3" aria-hidden />
                      </Link>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
