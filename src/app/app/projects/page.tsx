import type { Metadata } from "next";
import Link from "next/link";
import { FolderOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { requireUser } from "@/lib/supabase/server";
import { signedUrls } from "@/lib/storage";
import { daysUntil } from "@/lib/utils";
import { listProjects, PAGE_SIZE } from "@/features/projects/queries";
import { daysLeftLabel, STARTER_STAGE_NAMES } from "@/features/projects/helpers";
import { ProjectCard } from "@/features/projects/ui/project-card";
import { ListFilters } from "@/features/projects/ui/list-filters";
import { NewProjectButton } from "@/features/projects/ui/new-project";
import { PROJECT_STATUSES } from "@/types/db";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage({ searchParams }: PageProps<"/app/projects">) {
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const status = PROJECT_STATUSES.find((s) => s === one("status"));
  const sort = one("sort") === "submission" ? "submission" : "updated";
  const archived = one("archived") === "1";
  const pageNo = Math.max(1, Number.parseInt(one("page") ?? "1", 10) || 1);

  const { user, supabase } = await requireUser();
  const { projects, progress, total } = await listProjects({ status, archived, sort, page: pageNo });
  const covers = await signedUrls(supabase, projects.map((p) => p.cover_path).filter((p): p is string => !!p), 600);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = !!status || archived;
  const href = (p: number) => {
    const q = new URLSearchParams();
    if (status) q.set("status", status);
    if (sort !== "updated") q.set("sort", sort);
    if (archived) q.set("archived", "1");
    if (p > 1) q.set("page", String(p));
    return `/app/projects${q.size ? `?${q}` : ""}`;
  };

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Projects"
        description="Each project keeps its tasks, files, specifications, feedback and notes together."
        actions={<NewProjectButton userId={user.id} defaultOpen={one("new") === "1"} defaultStarter={one("starter") === "1"} />}
      />
      {total === 0 && !filtered && pageNo === 1 ? (
        <Panel>
          <EmptyState
            icon={<FolderOpen />}
            title="No projects yet"
            body="A project holds one studio design: its tasks and deadlines, drawings and references, the facts you have decided about the building, faculty corrections and notes. Calculator results and Vision sessions can be attached to it."
            action={
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap gap-2">
                  <NewProjectButton userId={user.id} label="Start a blank project" />
                  <Button asChild><Link href="/app/projects?new=1&starter=1">Start with the starter workflow</Link></Button>
                </div>
                <p className="max-w-[60ch] text-xs text-ink-muted">The starter workflow adds editable tasks for: {STARTER_STAGE_NAMES.join(", ")}. You choose which stages to keep.</p>
              </div>
            }
          />
        </Panel>
      ) : (
        <>
          <ListFilters />
          {projects.length === 0 ? (
            <Panel><EmptyState title="No projects match" body="Change the filters to see more projects." /></Panel>
          ) : (
          <ul className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
              {projects.map((p) => {
                const pr = progress.get(p.id)!;
                const days = p.submission_date ? daysUntil(p.submission_date) : null;
                const open = p.status !== "submitted" && p.status !== "archived";
                return (
                  <li key={p.id}>
                    <ProjectCard id={p.id} name={p.name} status={p.status} cover={p.cover_path ? covers.get(p.cover_path) : null}
                      subtitle={[p.typology, p.subject].filter(Boolean).join(" / ") || undefined} done={pr.done} total={pr.total}
                      submission={p.submission_date} submissionNote={days !== null && open ? daysLeftLabel(days) : undefined}
                      overdue={days !== null && days < 0 && open} />
                  </li>
                );
              })}
            </ul>
          )}
          {pages > 1 ? (
            <nav aria-label="Pagination" className="flex items-center justify-between pt-6">
              <Button asChild variant="secondary" className={pageNo <= 1 ? "pointer-events-none opacity-50" : ""}><Link href={href(pageNo - 1)} aria-disabled={pageNo <= 1}>Previous</Link></Button>
              <p className="num text-sm text-ink-muted">Page {pageNo} of {pages}</p>
              <Button asChild variant="secondary" className={pageNo >= pages ? "pointer-events-none opacity-50" : ""}><Link href={href(pageNo + 1)} aria-disabled={pageNo >= pages}>Next</Link></Button>
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
