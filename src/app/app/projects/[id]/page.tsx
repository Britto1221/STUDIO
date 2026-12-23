import Link from "next/link";
import { notFound } from "next/navigation";
import { Calculator, Eye } from "lucide-react";
import { EmptyState, Panel, PanelHeader } from "@/components/ui/misc";
import { requireUser } from "@/lib/supabase/server";
import { signedUrl } from "@/lib/storage";
import { cn, daysUntil, formatDate } from "@/lib/utils";
import { DATE_BUCKET_LABELS, computeProgress, daysLeftLabel, groupByDate, toIso } from "@/features/projects/helpers";
import { getProject, getTasks } from "@/features/projects/queries";
import { touchProject } from "@/features/projects/actions";
import { ProgressBar } from "@/features/projects/ui/bits";
import { DetachButton } from "@/features/projects/ui/detach-button";
import { MilestonesPanel } from "@/features/projects/ui/milestones";
import { ProjectActions } from "@/features/projects/ui/project-actions";
import { TasksSection } from "@/features/projects/ui/tasks";
import type { CalculatorEntry, ProjectMilestone } from "@/types/db";

export default async function ProjectOverview({ params }: PageProps<"/app/projects/[id]">) {
  const { id } = await params;
  const project = await getProject(id);
  if (!project) notFound();
  const { user, supabase } = await requireUser();

  const [tasks, miles, calcs, sessions, open, cover] = await Promise.all([
    getTasks(id),
    supabase.from("project_milestones").select("*").eq("project_id", id).order("due_date", { nullsFirst: false }).order("created_at"),
    supabase.from("calculator_entries").select("id,calculator,label,summary,created_at").eq("project_id", id).order("created_at", { ascending: false }).limit(50),
    supabase.from("vision_sessions").select("id,title,stage,updated_at").eq("project_id", id).order("updated_at", { ascending: false }).limit(50),
    supabase.from("project_feedback").select("id", { count: "exact", head: true }).eq("project_id", id).neq("status", "resolved"),
    project.cover_path ? signedUrl(supabase, project.cover_path, 600) : Promise.resolve(null),
    touchProject(id),
  ] as const);

  const progress = computeProgress(tasks);
  const today = toIso(new Date());
  const upcoming = groupByDate(
    tasks.filter((t) => t.status !== "done" && t.due_date).sort((a, b) => a.due_date!.localeCompare(b.due_date!)).slice(0, 12) as ((typeof tasks)[number] & { due_date: string })[],
    today,
  );
  const days = project.submission_date ? daysUntil(project.submission_date) : null;
  const entries = (calcs.data ?? []) as Pick<CalculatorEntry, "id" | "calculator" | "label" | "summary" | "created_at">[];
  const visionList = (sessions.data ?? []) as { id: string; title: string; stage: string; updated_at: string }[];
  const props: [string, string | null][] = [
    ["Typology", project.typology], ["Location", project.location], ["Semester", project.semester], ["Subject", project.subject],
    ["Site area", project.site_area_m2 !== null ? `${project.site_area_m2.toLocaleString("en-GB")} m²` : null],
    ["Start", project.start_date ? formatDate(project.start_date) : null],
    ["Submission", project.submission_date ? formatDate(project.submission_date) : null],
    ...Object.entries(project.custom_properties ?? {}),
  ];
  const shown = props.filter(([, v]) => v);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Panel className="p-4">
          <p className="mb-2 text-[13px] font-medium text-ink-muted">Progress</p>
          <ProgressBar {...progress} />
        </Panel>
        <Panel className="p-4">
          <p className="mb-1 text-[13px] font-medium text-ink-muted">Next submission</p>
          {project.submission_date ? (
            <>
              <p className="num text-lg font-semibold text-ink">{formatDate(project.submission_date)}</p>
              <p className={cn("num text-sm", days! < 0 && project.status !== "submitted" ? "text-clay" : "text-ink-muted")}>{project.status === "submitted" ? "Submitted" : daysLeftLabel(days!)}</p>
            </>
          ) : <p className="text-sm text-ink-muted">No submission date set</p>}
        </Panel>
        <Panel className="p-4">
          <p className="mb-1 text-[13px] font-medium text-ink-muted">Open faculty corrections</p>
          <p className="num text-lg font-semibold text-ink">{open.count ?? 0}</p>
          <Link href={`/app/projects/${id}/feedback`} className="inline-flex min-h-10 items-center text-sm text-accent underline-offset-4 hover:underline">View feedback</Link>
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel>
            <PanelHeader title="Properties" />
            <div className="flex flex-col gap-4 p-4">
              {cover ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={cover} alt={`Cover of ${project.name}`} className="max-h-56 w-full rounded-md border border-line object-cover" />
              ) : null}
              {project.description ? <p className="whitespace-pre-line text-sm text-ink">{project.description}</p> : null}
              {project.concept ? (
                <div><h3 className="text-[13px] font-medium text-ink-muted">Design concept</h3><p className="mt-1 whitespace-pre-line text-sm text-ink">{project.concept}</p></div>
              ) : null}
              {shown.length ? (
                <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  {shown.map(([k, v]) => (
                    <div key={k}><dt className="text-[13px] text-ink-muted">{k}</dt><dd className="num break-words text-sm text-ink">{v}</dd></div>
                  ))}
                </dl>
              ) : <p className="text-sm text-ink-muted">No properties filled in yet.</p>}
              <div className="flex flex-wrap gap-2 border-t border-line pt-4"><ProjectActions userId={user.id} project={project} /></div>
            </div>
          </Panel>
          <TasksSection projectId={id} tasks={tasks} />
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Panel>
            <PanelHeader title="Upcoming tasks" />
            {Object.values(upcoming).every((l) => l.length === 0) ? (
              <EmptyState title="Nothing due" body="Tasks with a due date appear here." />
            ) : (
              <div className="flex flex-col gap-3 p-4">
                {(Object.keys(upcoming) as (keyof typeof upcoming)[]).filter((b) => upcoming[b].length).map((b) => (
                  <div key={b}>
                    <h3 className={cn("text-[13px] font-medium", b === "overdue" ? "text-clay" : "text-ink-muted")}>{DATE_BUCKET_LABELS[b]}</h3>
                    <ul className="mt-1 flex flex-col gap-1">
                      {upcoming[b].map((t) => (
                        <li key={t.id} className="flex gap-3 text-sm"><span className="num w-14 shrink-0 text-ink-muted">{formatDate(t.due_date)}</span><span className="min-w-0 break-words text-ink">{t.title}</span></li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </Panel>
          <MilestonesPanel projectId={id} milestones={(miles.data ?? []) as ProjectMilestone[]} tasks={tasks} submissionDate={project.submission_date} />
          <Panel>
            <PanelHeader title="Calculator results" />
            {entries.length === 0 ? (
              <EmptyState icon={<Calculator />} title="No calculations attached" body="Save a result from a calculator in Measure and choose this project to see it here." />
            ) : (
              <ul className="divide-y divide-line">
                {entries.map((e) => (
                  <li key={e.id} className="flex items-start justify-between gap-3 px-4 py-3">
                    <Link href={`/app/measure/${e.calculator}?entry=${e.id}`} className="min-w-0 flex-1 rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                      <p className="break-words text-sm font-medium text-ink">{e.label || e.calculator}</p>
                      <p className="break-words text-sm text-ink-muted">{e.summary}</p>
                      <p className="num text-xs text-ink-faint">{e.calculator} · {formatDate(e.created_at)}</p>
                    </Link>
                    <DetachButton entryId={e.id} projectId={id} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel>
            <PanelHeader title="Vision sessions" />
            {visionList.length === 0 ? (
              <EmptyState icon={<Eye />} title="No Vision sessions linked" body="Link a Vision session to this project when you start it." />
            ) : (
              <ul className="divide-y divide-line">
                {visionList.map((s) => (
                  <li key={s.id}>
                    <Link href={`/app/vision/${s.id}`} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 hover:bg-surface">
                      <span className="min-w-0 break-words text-sm text-ink">{s.title}</span>
                      <span className="num shrink-0 text-xs text-ink-muted">{s.stage} · {formatDate(s.updated_at)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
