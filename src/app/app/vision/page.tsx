import type { Metadata } from "next";
import Link from "next/link";
import { Aperture, ArrowUpRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader, Panel, PanelHeader } from "@/components/ui/misc";
import { requireUser } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";
import { NewVisionForm } from "@/features/vision/new-session";

export const metadata: Metadata = { title: "Vision" };

export default async function VisionPage({ searchParams }: PageProps<"/app/vision">) {
  const { supabase } = await requireUser();
  const params = await searchParams;
  const page = typeof params.page === "string" && /^\d{1,3}$/.test(params.page) ? Math.max(1, Number(params.page)) : 1;
  const pageSize = 18;
  const [sessions, projects] = await Promise.all([
    supabase.from("vision_sessions").select("id,title,stage,updated_at", { count: "exact" })
      .order("updated_at", { ascending: false }).range((page - 1) * pageSize, page * pageSize - 1),
    supabase.from("projects").select("id,name").neq("status", "archived").order("name"),
  ]);
  if (sessions.error || projects.error) throw new Error("Could not load Vision.");
  const selectedProject = projects.data.find((p) => p.id === params.project)?.id;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Vision" description="Review architectural references, develop a rendering brief and assemble presentation sheets." />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(20rem,0.7fr)]">
        <Panel className="order-2 xl:order-1">
          <PanelHeader title="Recent sessions" />
          {sessions.data.length === 0 ? (
            <EmptyState icon={<Aperture aria-hidden />} title="No sessions here" body="Start with a drawing, a model screenshot, or a render you want to improve." />
          ) : (
            <ul className="divide-y divide-line">
              {sessions.data.map((session) => (
                <li key={session.id}>
                  <Link href={`/app/vision/${session.id}`} className="group flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-surface">
                    <Aperture className="size-4 shrink-0 text-accent" aria-hidden />
                    <span className="min-w-0 grow">
                      <span className="block break-words text-sm font-medium text-ink">{session.title}</span>
                      <span className="text-xs text-ink-muted">{formatDate(session.updated_at)}</span>
                    </span>
                    <span className="text-xs capitalize text-ink-muted">{session.stage}</span>
                    <ArrowUpRight className="size-4 shrink-0 text-ink-muted group-hover:text-ink" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {page > 1 || (sessions.count ?? 0) > page * pageSize ? (
            <nav aria-label="Vision pages" className="flex gap-2 border-t border-line p-3">
              {page > 1 ? <Button asChild size="sm"><Link href={`?page=${page - 1}`}>Previous</Link></Button> : null}
              {(sessions.count ?? 0) > page * pageSize ? <Button asChild size="sm"><Link href={`?page=${page + 1}`}>Next</Link></Button> : null}
            </nav>
          ) : null}
        </Panel>
        <Panel className="order-1 xl:order-2">
          <PanelHeader title={<span className="flex items-center gap-2"><Plus className="size-4 text-accent" aria-hidden /> New session</span>} />
          <NewVisionForm projects={projects.data} initialProject={selectedProject} />
        </Panel>
      </div>
    </div>
  );
}
