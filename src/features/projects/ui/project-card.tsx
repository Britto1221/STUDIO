import Link from "next/link";
import { cardLift, titleBlockLabel } from "@/components/ui/misc";
import { formatDate, cn } from "@/lib/utils";
import type { ProjectStatus } from "@/types/db";
import { StatusBadge } from "./bits";

/** A project as a drawing sheet's title block: the name above, its facts in ruled cells below. */
export function ProjectCard({ id, name, status, cover, subtitle, done, total, submission, submissionNote, overdue }: {
  id: string; name: string; status: ProjectStatus; cover?: string | null; subtitle?: string;
  done: number; total: number; submission: string | null; submissionNote?: string; overdue?: boolean;
}) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <Link href={`/app/projects/${id}`} className={cn("group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-raised", cardLift)}>
      {cover ? (
        <div className="aspect-[16/9] overflow-hidden border-b border-line bg-surface">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={cover} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 ease-[var(--ease-out)] group-hover:scale-[1.03]" />
        </div>
      ) : null}
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className={titleBlockLabel}>Project</span>
          <StatusBadge status={status} />
        </div>
        <span className="line-clamp-2 font-display text-[19px] leading-snug text-ink">{name}</span>
        {subtitle ? <span className="text-sm text-ink-muted">{subtitle}</span> : null}
      </div>
      <dl className="grid grid-cols-2 divide-x divide-line border-t border-line">
        <div className="flex flex-col gap-1 px-4 py-2.5">
          <dt className={titleBlockLabel}>Submission</dt>
          <dd className={cn("num text-sm", overdue ? "text-clay" : "text-ink")}>
            {submission ? <>{formatDate(submission)}{submissionNote ? <span className="block text-xs text-ink-muted">{submissionNote}</span> : null}</> : <span className="text-ink-muted">Not set</span>}
          </dd>
        </div>
        <div className="flex flex-col gap-1 px-4 py-2.5">
          <dt className={titleBlockLabel}>Tasks</dt>
          <dd className="flex items-center gap-2 text-sm text-ink">
            {total > 0 ? <>
              <span className="num">{done}/{total}</span>
              <span role="progressbar" aria-label={`${name} task progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-1 flex-1 overflow-hidden rounded-full bg-surface">
                <span className="block h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
              </span>
            </> : <span className="text-ink-muted">None yet</span>}
          </dd>
        </div>
      </dl>
    </Link>
  );
}
