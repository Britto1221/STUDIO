"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { EmptyState, Notice, Panel, PanelHeader } from "@/components/ui/misc";
import { cn, daysUntil, formatDate } from "@/lib/utils";
import type { ProjectMilestone, ProjectTask } from "@/types/db";
import { createMilestone, deleteMilestone, updateMilestone } from "../actions";
import { monthGrid, toIso } from "../helpers";
import { ConfirmButton } from "./bits";
import { Dialog } from "./dialog";
import { useRun } from "./use-run";

export function MilestonesPanel({ projectId, milestones, tasks, submissionDate }: {
  projectId: string;
  milestones: ProjectMilestone[];
  tasks: ProjectTask[];
  submissionDate: string | null;
}) {
  const { pending, run } = useRun();
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [editing, setEditing] = useState<ProjectMilestone | null>(null);

  return (
    <Panel>
      <PanelHeader title="Milestones and deadlines" />
      <div className="flex flex-col gap-4 p-4">
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => createMilestone(projectId, { title, due_date: due || null }), { onOk: () => { setTitle(""); setDue(""); } });
          }}
        >
          <Input aria-label="Milestone title" placeholder="New milestone" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} className="min-w-0 flex-[2_1_12rem]" />
          <Input aria-label="Milestone date" type="date" value={due} onChange={(e) => setDue(e.target.value)} className="w-40" />
          <Button type="submit" variant="primary" disabled={pending || !title.trim()}><Plus />Add</Button>
        </form>
        {milestones.length === 0 ? (
          <EmptyState className="px-0 py-2" title="No milestones yet" body="Add intermediate reviews or jury dates to see them on the calendar." />
        ) : (
          <ul className="divide-y divide-line rounded-md border border-line">
            {milestones.map((m) => (
              <li key={m.id} className="flex min-h-11 items-center gap-2 px-3">
                <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={m.done} disabled={pending} aria-label={`Mark "${m.title}" ${m.done ? "not done" : "done"}`} onChange={() => run(() => updateMilestone(m.id, projectId, { done: !m.done }))} />
                <button type="button" className="min-w-0 flex-1 py-2 text-left" onClick={() => setEditing(m)}>
                  <span className={cn("block break-words text-sm", m.done ? "text-ink-faint line-through" : "text-ink")}>{m.title}</span>
                </button>
                {m.due_date ? <span className={cn("num text-xs", !m.done && daysUntil(m.due_date) < 0 ? "text-clay" : "text-ink-muted")}>{formatDate(m.due_date)}</span> : <span className="text-xs text-ink-faint">No date</span>}
              </li>
            ))}
          </ul>
        )}
        <DeadlineCalendar milestones={milestones} tasks={tasks} submissionDate={submissionDate} />
      </div>
      <Dialog open={!!editing} onClose={() => setEditing(null)} title="Edit milestone">
        {editing ? <EditMilestone key={editing.id} m={editing} projectId={projectId} onClose={() => setEditing(null)} /> : null}
      </Dialog>
    </Panel>
  );
}

function EditMilestone({ m, projectId, onClose }: { m: ProjectMilestone; projectId: string; onClose: () => void }) {
  const { pending, run } = useRun();
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run(() => updateMilestone(m.id, projectId, { title: String(f.get("title")), due_date: String(f.get("due_date")) || null }), { ok: "Milestone saved", onError: setError, onOk: onClose });
      }}
    >
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Field label="Title">{(id) => <Input id={id} name="title" required maxLength={200} defaultValue={m.title} />}</Field>
      <Field label="Date">{(id) => <Input id={id} name="due_date" type="date" defaultValue={m.due_date ?? ""} />}</Field>
      <div className="flex justify-between gap-2">
        <ConfirmButton label="Delete" disabled={pending} onConfirm={() => run(() => deleteMilestone(m.id, projectId), { ok: "Milestone deleted", onError: setError, onOk: onClose })} />
        <div className="flex gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={pending}>Save</Button></div>
      </div>
    </form>
  );
}

type Ev = { label: string; kind: "milestone" | "task" | "submission" };

function DeadlineCalendar({ milestones, tasks, submissionDate }: { milestones: ProjectMilestone[]; tasks: ProjectTask[]; submissionDate: string | null }) {
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const events = useMemo(() => {
    const map = new Map<string, Ev[]>();
    const add = (d: string | null, e: Ev) => d && map.set(d, [...(map.get(d) ?? []), e]);
    for (const m of milestones) add(m.due_date, { label: m.title, kind: "milestone" });
    for (const t of tasks) if (t.status !== "done") add(t.due_date, { label: t.title, kind: "task" });
    add(submissionDate, { label: "Submission", kind: "submission" });
    return map;
  }, [milestones, tasks, submissionDate]);
  const weeks = monthGrid(ym.y, ym.m);
  const prefix = `${ym.y}-${String(ym.m + 1).padStart(2, "0")}`;
  const today = toIso(now);
  const monthEvents = [...events.entries()].filter(([d]) => d.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b));
  const step = (n: number) => setYm((c) => { const d = new Date(c.y, c.m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const tone = { milestone: "bg-accent", task: "bg-ink-faint", submission: "bg-clay" } as const;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-ink" aria-live="polite">{new Date(ym.y, ym.m, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</h3>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => step(-1)}><ChevronLeft /></Button>
          <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => step(1)}><ChevronRight /></Button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-md border border-line bg-line text-xs" role="grid" aria-label="Deadline calendar">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} role="columnheader" className="bg-surface py-1 text-center text-ink-muted">{d}</div>)}
        {weeks.flat().map((iso) => {
          const ev = events.get(iso) ?? [];
          const inMonth = iso.startsWith(prefix);
          return (
            <div key={iso} role="gridcell" title={ev.map((e) => e.label).join(", ") || undefined} className={cn("flex min-h-11 flex-col items-center gap-1 bg-raised p-1 sm:min-h-14", !inMonth && "bg-canvas text-ink-faint")}>
              <span className={cn("num flex size-6 items-center justify-center rounded-full", iso === today && "bg-accent text-accent-ink")}>{Number(iso.slice(8))}</span>
              {ev.length ? (
                <span className="flex gap-0.5" aria-label={`${ev.length} deadline${ev.length > 1 ? "s" : ""}`}>
                  {ev.slice(0, 3).map((e, i) => <span key={i} className={cn("size-1.5 rounded-full", tone[e.kind])} />)}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-ink-muted">Olive: milestone. Grey: task due date. Terracotta: submission.</p>
      {monthEvents.length ? (
        <ul className="mt-2 flex flex-col gap-1 text-sm">
          {monthEvents.flatMap(([d, list]) => list.map((e, i) => (
            <li key={`${d}-${i}`} className="flex gap-3"><span className="num w-14 shrink-0 text-ink-muted">{formatDate(d)}</span><span className="text-ink">{e.label}</span></li>
          )))}
        </ul>
      ) : <p className="mt-2 text-sm text-ink-muted">No deadlines this month.</p>}
    </div>
  );
}
