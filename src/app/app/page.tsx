import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Calculator, ChevronRight, FileStack, FolderKanban, Plus, Ruler, ScanEye, Star } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { getDashboard, SECTIONS, type SectionId } from "@/features/dashboard/queries";
import { Customise, DeadlineList, Greeting, SearchButton, TaskList } from "@/features/dashboard/dashboard-client";
import { ProjectCard } from "@/features/projects/ui/project-card";
import { calculatorBySlug } from "@/features/calculators/registry";
import { signedUrls } from "@/lib/storage";
import { cn, formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: { absolute: "Studio" } };

const STAGE: Record<string, string> = {
  input: "Input", analysis: "Analysis", clarify: "Questions", constraints: "Constraints",
  prepare: "Prepare", geometry: "Geometry", prompt: "Prompt", verify: "Verify",
};

/** A titled group: heading outside, content in one card, the way phone apps group lists. */
function Section({ id, title, action, children, className }: {
  id: string; title: string; action?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <section aria-labelledby={id} className={cn("min-w-0", className)}>
      <div className="mb-2.5 flex items-baseline justify-between gap-3 px-1">
        <h2 id={id} className="text-[15px] font-semibold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const card = "overflow-hidden rounded-xl border border-line bg-raised";
const more = (href: string, label: string) => (
  <Link href={href} className="-my-2 flex min-h-11 items-center gap-0.5 text-[13px] text-ink-muted hover:text-ink md:min-h-0">
    {label}<ChevronRight className="size-3.5" aria-hidden />
  </Link>
);

/** Faint elevation linework for the Vision card. Decorative only. */
function ElevationLines({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 120" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth="1">
      <path d="M14 104h132M26 104V56l54-36 54 36v48" />
      <path d="M38 64h28v22H38zM94 64h28v22H94zM70 104V78h20v26" />
      <path d="M26 112h108M26 109v6M134 109v6" strokeOpacity="0.6" />
      <path d="M80 20v84" strokeDasharray="2 4" strokeOpacity="0.5" />
    </svg>
  );
}

export default async function StudioPage() {
  const { supabase, user } = await requireUser();
  const d = await getDashboard(supabase, user.id);
  const show = (id: SectionId) => !d.hidden.includes(id);
  const covers = await signedUrls(supabase, d.active.map((p) => p.cover_path).filter((p): p is string => !!p), 600);
  const latest = d.sessions[0];
  const favourites = show("favourites") ? d.favourites.map(calculatorBySlug).filter((c) => !!c) : [];

  // Real activity only: opened projects and touched Vision sessions, newest first.
  const activity = [
    ...(show("sessions") ? d.sessions.map((s) => ({
      key: `s${s.id}`, href: `/app/vision/${s.id}`, title: s.title, meta: `Vision · ${STAGE[s.stage] ?? s.stage}`, at: s.updated_at, vision: true,
    })) : []),
    ...(show("recent") ? d.recent.map((p) => ({
      key: `p${p.id}`, href: `/app/projects/${p.id}`, title: p.name, meta: "Project", at: p.last_opened_at!, vision: false,
    })) : []),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5);

  const tools = [
    { href: "/app/projects?new=1", label: "New project", icon: Plus },
    { href: "/app/measure/scale-convert", label: "Scale converter", icon: Ruler },
    { href: "/app/measure/sheet-size", label: "Sheet sizes", icon: FileStack },
    ...favourites.map((c) => ({ href: `/app/measure/${c.slug}`, label: c.name, icon: Star })),
    { href: "/app/measure", label: "All calculators", icon: Calculator },
  ];

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-7 md:gap-9">
      <div className="flex items-start justify-between gap-3">
        <Greeting name={d.displayName} />
        <Customise sections={SECTIONS} hidden={d.hidden} />
      </div>

      {/* Vision entry point */}
      <section aria-labelledby="vision-entry" className="relative overflow-hidden rounded-2xl bg-forest text-forest-ink">
        <ElevationLines className="pointer-events-none absolute right-10 top-1/2 hidden w-72 -translate-y-1/2 text-forest-ink/[0.12] md:block" />
        <div className="relative flex flex-col gap-4 p-5 md:max-w-xl md:p-7">
          <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.12em] text-forest-ink/70">
            <ScanEye className="size-4" aria-hidden /> Vision
          </p>
          <div>
            <h2 id="vision-entry" className="font-display text-[26px] leading-[1.15] tracking-[-0.01em] md:text-[32px]">Turn a sketch into a render brief</h2>
            <p className="mt-2 max-w-[58ch] text-sm leading-relaxed text-forest-ink/80">
              Upload a plan, elevation or a phone photo of your notebook. Studio cleans up the drawing, keeps what must not change
              and writes the prompt for your image tool.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Link href="/app/vision?new=1"
              className="group inline-flex h-12 items-center justify-center gap-2 rounded-full bg-forest-ink px-5 text-[15px] font-medium text-forest transition-transform duration-150 ease-[var(--ease-out)] hover:-translate-y-px active:scale-[0.98] md:h-11">
              Upload a drawing <ArrowRight className="size-4 transition-transform duration-200 ease-[var(--ease-out)] group-hover:translate-x-0.5" aria-hidden />
            </Link>
            {latest && (
              <Link href={`/app/vision/${latest.id}`}
                className="inline-flex h-12 min-w-0 items-center justify-center gap-2 rounded-full border border-forest-ink/30 px-5 text-sm text-forest-ink transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-forest-ink/10 active:scale-[0.98] md:h-11">
                <span className="truncate">Resume “{latest.title}”</span>
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Quick tools: a swipeable row on phones */}
      <nav aria-label="Quick tools" className="-mx-4 md:mx-0">
        <ul className="rail flex gap-2 overflow-x-auto px-4 pb-1 md:flex-wrap md:overflow-visible md:px-0">
          {tools.map(({ href, label, icon: Icon }) => (
            <li key={href} className="shrink-0">
              <Link href={href} className="flex h-11 items-center gap-2 rounded-full border border-line bg-raised px-4 text-sm text-ink transition-[border-color,transform] duration-150 ease-[var(--ease-out)] hover:-translate-y-px hover:border-line-strong active:translate-y-0 active:scale-[0.98] md:h-10">
                <Icon className="size-4 text-ink-muted" aria-hidden /> {label}
              </Link>
            </li>
          ))}
          <li className="shrink-0"><SearchButton /></li>
        </ul>
      </nav>

      {show("projects") && (
        <Section id="board" title="On your drawing board" action={more("/app/projects", "All projects")}>
          {d.active.length === 0 ? (
            <Link href="/app/projects?new=1" className="drafting-grid flex flex-col items-start gap-1 rounded-xl border border-dashed border-line-strong px-5 py-8 hover:bg-surface/50">
              <span className="text-sm font-medium text-ink">No projects on the board</span>
              <span className="text-sm text-ink-muted">Create one to keep its tasks, drawings, deadlines and confirmed specifications together.</span>
              <span className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-accent">New project <ArrowRight className="size-4" aria-hidden /></span>
            </Link>
          ) : (
            <ul className="rail -mx-4 flex gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 lg:grid-cols-3">
              {d.active.map((p) => (
                <li key={p.id} className="w-[80%] shrink-0 sm:w-[46%] md:w-auto">
                  <ProjectCard id={p.id} name={p.name} status={p.status} cover={p.cover_path ? covers.get(p.cover_path) : null}
                    done={p.done} total={p.total} submission={p.submission_date} />
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      <div className="grid items-start gap-7 lg:grid-cols-2 lg:gap-6">
        {(show("recent") || show("sessions")) && (
          <Section id="continue" title="Continue working" action={more("/app/vision", "All sessions")}>
            <div className={card}>
              {activity.length === 0 ? (
                <p className="px-4 py-4 text-sm text-ink-muted">Projects you open and Vision sessions you work on appear here.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {activity.map((a) => (
                    <li key={a.key}>
                      <Link href={a.href} className="group flex min-h-14 items-center gap-3 px-3.5 py-2.5 transition-colors duration-150 hover:bg-surface/60 active:bg-surface">
                        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", a.vision ? "bg-accent-soft text-accent" : "bg-surface text-ink-muted")}>
                          {a.vision ? <ScanEye className="size-[18px]" aria-hidden /> : <FolderKanban className="size-[18px]" aria-hidden />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm text-ink">{a.title}</span>
                          <span className="block truncate text-xs text-ink-muted">{a.meta}</span>
                        </span>
                        <span className="num shrink-0 text-xs text-ink-muted">{formatDate(a.at)}</span>
                        <ChevronRight className="size-4 shrink-0 text-ink-faint transition-transform duration-200 ease-[var(--ease-out)] group-hover:translate-x-0.5" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Section>
        )}

        <div className="flex min-w-0 flex-col gap-7 lg:gap-6">
        {show("deadlines") && (
          <Section id="deadlines" title="Due in the next 14 days">
            <div className={card}><DeadlineList items={d.deadlines} /></div>
          </Section>
        )}

        {show("tasks") && (
          <Section id="tasks" title="Pending tasks" action={more("/app/projects", "All projects")}>
            <div className={card}><TaskList tasks={d.tasks} /></div>
          </Section>
        )}
        </div>
      </div>
    </div>
  );
}
