import type { Metadata } from "next";
import Link from "next/link";
import { FolderKanban, Plus, Ruler, ScanEye, Settings } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { getDashboard, SECTIONS, type SectionId } from "@/features/dashboard/queries";
import { Customise, DeadlineList, Greeting, SearchButton, TaskList } from "@/features/dashboard/dashboard-client";
import { Badge, EmptyState, Panel, PanelHeader } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { calculatorBySlug } from "@/features/calculators/registry";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Studio" };

const STAGE: Record<string, string> = {
  input: "Input", analysis: "Analysis", clarify: "Questions", constraints: "Constraints",
  prepare: "Prepare", geometry: "Geometry", prompt: "Prompt", verify: "Verify",
};

const MODULES = [
  { icon: FolderKanban, name: "Workspace", body: "Keep each project's tasks, files, notes and confirmed specifications in one place.", href: "/app/projects?new=1", cta: "New project" },
  { icon: Ruler, name: "Measure", body: "Scale, area, stair and material calculators that you can save to a project.", href: "/app/measure", cta: "Open calculators" },
  { icon: ScanEye, name: "Vision", body: "Prepare a base image and a precise rendering brief. AI assistance is optional and off by default.", href: "/app/vision?new=1", cta: "New Vision session" },
  { icon: Settings, name: "Settings", body: "Set your name, theme and units, and decide whether AI is switched on.", href: "/app/settings", cta: "Open settings" },
];

export default async function StudioPage() {
  const { supabase, user } = await requireUser();
  const d = await getDashboard(supabase, user.id);
  const show = (id: SectionId) => !d.hidden.includes(id);

  return (
    <div className="mx-auto w-full max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-4 pb-5">
        <Greeting name={d.displayName} />
        <Customise sections={SECTIONS} hidden={d.hidden} />
      </div>

      <nav aria-label="Quick actions" className="flex flex-wrap gap-2 pb-7">
        <Button asChild variant="primary"><Link href="/app/projects?new=1"><Plus /> New project</Link></Button>
        <Button asChild><Link href="/app/vision?new=1"><Plus /> New Vision session</Link></Button>
        <Button asChild><Link href="/app/measure"><Ruler /> Calculators</Link></Button>
        <SearchButton />
      </nav>

      {d.isEmpty && (
        <Panel className="mb-6">
          <PanelHeader title="Start with any of these" />
          <ul className="divide-y divide-line">
            {MODULES.map(({ icon: Icon, name, body, href, cta }) => (
              <li key={name} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5">
                <Icon className="size-[18px] shrink-0 text-ink-faint" strokeWidth={1.75} aria-hidden />
                <div className="min-w-0 flex-1 basis-64">
                  <p className="text-sm font-medium text-ink">{name}</p>
                  <p className="text-sm text-ink-muted">{body}</p>
                </div>
                <Button asChild size="sm"><Link href={href}>{cta}</Link></Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          {show("deadlines") && (
            <Panel>
              <PanelHeader title="Upcoming deadlines" />
              <DeadlineList items={d.deadlines} />
            </Panel>
          )}
          {show("tasks") && (
            <Panel>
              <PanelHeader title="Pending tasks" action={<Link href="/app/projects" className="text-xs text-ink-muted hover:text-ink">All projects</Link>} />
              <TaskList tasks={d.tasks} />
            </Panel>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          {show("projects") && (
            <Panel>
              <PanelHeader title="Active projects" />
              {d.active.length === 0 ? (
                <EmptyState title="No active projects" body="Create a project to track its tasks, files and deadlines." action={<Button asChild size="sm"><Link href="/app/projects?new=1">New project</Link></Button>} />
              ) : (
                <ul className="divide-y divide-line">
                  {d.active.map((p) => {
                    const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
                    return (
                      <li key={p.id}>
                        <Link href={`/app/projects/${p.id}`} className="block px-4 py-3 hover:bg-surface/60">
                          <span className="flex items-center justify-between gap-3">
                            <span className="truncate text-sm font-medium text-ink">{p.name}</span>
                            <Badge tone={p.status === "active" ? "accent" : "neutral"} className="capitalize">{p.status}</Badge>
                          </span>
                          {p.total > 0 ? (
                            <span className="mt-2 flex items-center gap-3">
                              <span role="progressbar" aria-label={`${p.name} task progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-1 flex-1 overflow-hidden rounded-full bg-surface">
                                <span className="block h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                              </span>
                              <span className="num text-xs text-ink-muted">{p.done} of {p.total} tasks</span>
                            </span>
                          ) : (
                            <span className="mt-1 block text-xs text-ink-muted">No tasks yet</span>
                          )}
                          {p.submission_date && <span className="mt-1 block text-xs text-ink-muted">Submission {formatDate(p.submission_date)}</span>}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
          )}

          {show("recent") && (
            <Panel>
              <PanelHeader title="Recently opened" />
              {d.recent.length === 0 ? (
                <EmptyState title="Nothing opened yet" body="Projects you open are listed here." />
              ) : (
                <ul className="divide-y divide-line">
                  {d.recent.map((p) => (
                    <li key={p.id}>
                      <Link href={`/app/projects/${p.id}`} className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 text-sm hover:bg-surface/60">
                        <span className="truncate text-ink">{p.name}</span>
                        <span className="num shrink-0 text-xs text-ink-muted">{formatDate(p.last_opened_at)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}

          {show("sessions") && (
            <Panel>
              <PanelHeader title="Recent Vision sessions" action={<Link href="/app/vision" className="text-xs text-ink-muted hover:text-ink">All sessions</Link>} />
              {d.sessions.length === 0 ? (
                <EmptyState title="No sessions yet" body="Start from a sketch, plan or photo." action={<Button asChild size="sm"><Link href="/app/vision?new=1">New Vision session</Link></Button>} />
              ) : (
                <ul className="divide-y divide-line">
                  {d.sessions.map((s) => (
                    <li key={s.id}>
                      <Link href={`/app/vision/${s.id}`} className="flex min-h-11 items-center gap-3 px-4 py-2 text-sm hover:bg-surface/60">
                        <span className="min-w-0 flex-1 truncate text-ink">{s.title}</span>
                        <Badge>{STAGE[s.stage] ?? s.stage}</Badge>
                        <span className="num w-14 shrink-0 text-right text-xs text-ink-muted">{formatDate(s.updated_at)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}

          {show("favourites") && (
            <Panel>
              <PanelHeader title="Favourite calculators" />
              {(() => {
                const favs = d.favourites.map(calculatorBySlug).filter((c) => !!c);
                return favs.length === 0 ? (
                  <EmptyState title="No favourites yet" body="Star a calculator in Measure to pin it here." action={<Button asChild size="sm"><Link href="/app/measure">Browse calculators</Link></Button>} />
                ) : (
                  <ul className="divide-y divide-line">
                    {favs.map((c) => (
                      <li key={c.slug}>
                        <Link href={`/app/measure/${c.slug}`} className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 text-sm hover:bg-surface/60">
                          <span className="truncate text-ink">{c.name}</span>
                          <span className="shrink-0 text-xs text-ink-muted">{c.group}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                );
              })()}
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
