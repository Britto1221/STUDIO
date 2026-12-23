"use client";

import { useId, useMemo, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { LayoutList, Columns3, ListPlus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea, Field } from "@/components/ui/field";
import { Badge, EmptyState, Notice, Panel, PanelHeader } from "@/components/ui/misc";
import { cn, daysUntil, formatDate } from "@/lib/utils";
import type { Priority, ProjectTask, TaskStatus } from "@/types/db";
import { addStarterTasks, createTask, deleteTask, setTaskStatus, updateTask } from "../actions";
import { computeProgress, groupByStage, STARTER_STAGE_NAMES } from "../helpers";
import { ConfirmButton, PriorityBadge, ProgressBar } from "./bits";
import { Dialog } from "./dialog";
import { useRun } from "./use-run";

const COLUMNS: { status: TaskStatus; label: string }[] = [
  { status: "todo", label: "To do" },
  { status: "doing", label: "In progress" },
  { status: "done", label: "Done" },
];

const noop = () => () => {};
function Due({ task }: { task: ProjectTask }) {
  const todayReady = useSyncExternalStore(noop, () => true, () => false);
  if (!task.due_date) return null;
  const overdue = todayReady && task.status !== "done" && daysUntil(task.due_date) < 0;
  return <span className={cn("num text-xs", overdue ? "font-medium text-clay" : "text-ink-muted")}>{overdue ? "Overdue " : ""}{formatDate(task.due_date)}</span>;
}

export function TasksSection({ projectId, tasks }: { projectId: string; tasks: ProjectTask[] }) {
  const { pending, run } = useRun();
  const [view, setView] = useState<"list" | "board">("list");
  const [q, setQ] = useState("");
  const [fStatus, setFStatus] = useState("");
  const [fPriority, setFPriority] = useState("");
  const [fStage, setFStage] = useState("");
  const [editing, setEditing] = useState<ProjectTask | null>(null);
  const [subFor, setSubFor] = useState<string | null>(null);
  const [starterOpen, setStarterOpen] = useState(false);

  const stages = useMemo(() => [...new Set([...STARTER_STAGE_NAMES, ...tasks.map((t) => t.stage).filter((s): s is string => !!s)])], [tasks]);
  const subs = useMemo(() => {
    const m = new Map<string, ProjectTask[]>();
    for (const t of tasks) if (t.parent_id) m.set(t.parent_id, [...(m.get(t.parent_id) ?? []), t]);
    return m;
  }, [tasks]);
  const visible = tasks.filter((t) =>
    !t.parent_id &&
    (!fStatus || t.status === fStatus) &&
    (!fPriority || t.priority === fPriority) &&
    (!fStage || (t.stage ?? "") === (fStage === "none" ? "" : fStage)) &&
    (!q || t.title.toLowerCase().includes(q.toLowerCase())),
  );
  const progress = computeProgress(tasks);

  const toggle = (t: ProjectTask) => run(() => setTaskStatus(t.id, projectId, t.status === "done" ? "todo" : "done"));

  const row = (t: ProjectTask, sub = false): React.ReactNode => {
    const children = subs.get(t.id) ?? [];
    return (
      <li key={t.id} className={cn(sub ? "ml-8 border-t border-line/60" : "border-t border-line")}>
        <div className="flex min-h-11 items-center gap-2 px-3 py-1">
          <input type="checkbox" className="size-5 shrink-0 accent-[var(--accent)]" checked={t.status === "done"} disabled={pending} onChange={() => toggle(t)} aria-label={`Mark "${t.title}" ${t.status === "done" ? "not done" : "done"}`} />
          <button type="button" onClick={() => setEditing(t)} className="min-w-0 flex-1 py-1.5 text-left">
            <span className={cn("block break-words text-sm", t.status === "done" ? "text-ink-faint line-through" : "text-ink")}>{t.title}</span>
          </button>
          {t.status === "doing" ? <Badge tone="accent">In progress</Badge> : null}
          <PriorityBadge priority={t.priority} />
          <Due task={t} />
          {!sub ? (
            <Button variant="ghost" size="sm" onClick={() => setSubFor(subFor === t.id ? null : t.id)} aria-label={`Add subtask to ${t.title}`} aria-expanded={subFor === t.id}>
              <Plus />{children.length ? `${children.filter((c) => c.status === "done").length}/${children.length}` : "Sub"}
            </Button>
          ) : null}
        </div>
        {children.length ? <ul>{children.map((c) => row(c, true))}</ul> : null}
        {subFor === t.id ? (
          <div className="ml-8 border-t border-line/60 p-2">
            <QuickAdd projectId={projectId} parentId={t.id} onDone={() => setSubFor(null)} stages={stages} compact />
          </div>
        ) : null}
      </li>
    );
  };

  return (
    <Panel id="tasks" className="scroll-mt-4">
      <PanelHeader
        title="Tasks"
        action={
          <div className="flex items-center gap-1">
            <Button variant={view === "list" ? "secondary" : "ghost"} size="sm" aria-pressed={view === "list"} onClick={() => setView("list")}><LayoutList />List</Button>
            <Button variant={view === "board" ? "secondary" : "ghost"} size="sm" aria-pressed={view === "board"} onClick={() => setView("board")}><Columns3 />Board</Button>
          </div>
        }
      />
      <div className="flex flex-col gap-3 p-4">
        <ProgressBar {...progress} />
        <QuickAdd projectId={projectId} stages={stages} />
        <div className="flex flex-wrap items-center gap-2">
          <Input aria-label="Search tasks" placeholder="Search tasks" value={q} onChange={(e) => setQ(e.target.value)} className="w-full sm:w-48" />
          <Select aria-label="Filter by status" className="w-36" value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
            <option value="">Any status</option>
            {COLUMNS.map((c) => <option key={c.status} value={c.status}>{c.label}</option>)}
          </Select>
          <Select aria-label="Filter by priority" className="w-36" value={fPriority} onChange={(e) => setFPriority(e.target.value)}>
            <option value="">Any priority</option>
            <option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option>
          </Select>
          <Select aria-label="Filter by stage" className="w-44" value={fStage} onChange={(e) => setFStage(e.target.value)}>
            <option value="">Any stage</option>
            <option value="none">No stage</option>
            {stages.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          <Button size="md" onClick={() => setStarterOpen(true)}><ListPlus />Add starter tasks</Button>
        </div>
      </div>

      {tasks.length === 0 ? (
        <EmptyState title="No tasks yet" body="Add a task above, or add starter tasks grouped by design stage and edit them to suit." />
      ) : visible.length === 0 ? (
        <EmptyState title="No tasks match these filters" />
      ) : view === "list" ? (
        <div>
          {groupByStage(visible).map((g) => {
            const gp = computeProgress(g.items);
            return (
              <section key={g.stage} aria-label={g.stage || "No stage"}>
                <h3 className="flex items-center justify-between gap-2 border-t border-line bg-surface px-3 py-2 text-[13px] font-semibold text-ink">
                  {g.stage || "No stage"}
                  <span className="num text-xs font-normal text-ink-muted">{gp.done}/{gp.total}</span>
                </h3>
                <ul>{g.items.map((t) => row(t))}</ul>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="grid gap-3 border-t border-line p-3 md:grid-cols-3">
          {COLUMNS.map((c) => {
            const items = visible.filter((t) => t.status === c.status);
            return (
              <section key={c.status} aria-label={c.label} className="rounded-md bg-surface p-2">
                <h3 className="flex justify-between px-1 pb-2 text-[13px] font-semibold text-ink">{c.label}<span className="num font-normal text-ink-muted">{items.length}</span></h3>
                <ul className="flex flex-col gap-2">
                  {items.map((t) => {
                    const children = subs.get(t.id) ?? [];
                    return (
                      <li key={t.id} className="rounded-md border border-line bg-raised p-3">
                        <button type="button" onClick={() => setEditing(t)} className="block w-full text-left text-sm font-medium text-ink">{t.title}</button>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          {t.stage ? <span className="text-xs text-ink-muted">{t.stage}</span> : null}
                          <PriorityBadge priority={t.priority} />
                          <Due task={t} />
                          {children.length ? (
                            <ul className="mt-2 space-y-1 border-t border-line/70 pt-2">
                              {children.map((sub) => (
                                <li key={sub.id} className="flex items-center gap-2 text-xs">
                                  <input
                                    type="checkbox"
                                    checked={sub.status === "done"}
                                    disabled={pending}
                                    aria-label={`Mark "${sub.title}" ${sub.status === "done" ? "not done" : "done"}`}
                                    onChange={() => toggle(sub)}
                                    className="size-3.5 shrink-0 accent-accent"
                                  />
                                  <span className={cn("min-w-0 truncate", sub.status === "done" ? "line-through text-ink-faint" : "text-ink-muted")}>{sub.title}</span>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                        <Select aria-label={`Move "${t.title}"`} className="mt-2 h-10" value={t.status} disabled={pending} onChange={(e) => run(() => setTaskStatus(t.id, projectId, e.target.value))}>
                          {COLUMNS.map((x) => <option key={x.status} value={x.status}>{x.label}</option>)}
                        </Select>
                      </li>
                    );
                  })}
                  {items.length === 0 ? <li className="px-1 py-2 text-xs text-ink-muted">Nothing here</li> : null}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      <Dialog open={!!editing} onClose={() => setEditing(null)} title="Edit task">
        {editing ? <EditTask key={editing.id} task={editing} projectId={projectId} stages={stages} hasSubtasks={(subs.get(editing.id) ?? []).length > 0} onClose={() => setEditing(null)} /> : null}
      </Dialog>
      <Dialog open={starterOpen} onClose={() => setStarterOpen(false)} title="Add starter tasks">
        <StarterPicker projectId={projectId} onClose={() => setStarterOpen(false)} />
      </Dialog>
    </Panel>
  );
}

function QuickAdd({ projectId, parentId, stages, onDone, compact }: { projectId: string; parentId?: string; stages: string[]; onDone?: () => void; compact?: boolean }) {
  const { pending, run } = useRun();
  const [title, setTitle] = useState("");
  const [stage, setStage] = useState("");
  const [priority, setPriority] = useState<Priority>("normal");
  const [due, setDue] = useState("");
  const listId = useId();
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    run(() => createTask({ projectId, parentId: parentId ?? null, title, stage: parentId ? "" : stage, priority, due_date: due || null }), {
      onOk: () => { setTitle(""); setDue(""); onDone?.(); },
    });
  }
  return (
    <form onSubmit={submit} className="flex flex-wrap gap-2">
      <Input aria-label={parentId ? "Subtask title" : "New task title"} placeholder={parentId ? "New subtask" : "New task"} value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} className="min-w-0 flex-[2_1_14rem]" />
      {!parentId && !compact ? (
        <>
          <Input aria-label="Stage" list={listId} placeholder="Stage" value={stage} maxLength={80} onChange={(e) => setStage(e.target.value)} className="flex-[1_1_9rem]" />
          <datalist id={listId}>{stages.map((s) => <option key={s} value={s} />)}</datalist>
        </>
      ) : null}
      <Select aria-label="Priority" value={priority} onChange={(e) => setPriority(e.target.value as Priority)} className="w-28">
        <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option>
      </Select>
      <Input aria-label="Due date" type="date" value={due} onChange={(e) => setDue(e.target.value)} className="w-40" />
      <Button type="submit" variant="primary" disabled={pending || !title.trim()}><Plus />Add</Button>
    </form>
  );
}

function EditTask({ task, projectId, stages, hasSubtasks, onClose }: { task: ProjectTask; projectId: string; stages: string[]; hasSubtasks: boolean; onClose: () => void }) {
  const { pending, run } = useRun();
  const [error, setError] = useState<string | null>(null);
  const listId = useId();
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const g = (k: string) => String(f.get(k) ?? "");
    run(() => updateTask(task.id, projectId, { title: g("title"), notes: g("notes"), stage: g("stage"), priority: g("priority"), status: g("status"), due_date: g("due_date") || null }), {
      ok: "Task saved", onError: setError, onOk: onClose,
    });
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Field label="Title">{(id) => <Input id={id} name="title" required maxLength={300} defaultValue={task.title} />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Stage">{(id) => <><Input id={id} name="stage" list={listId} maxLength={80} defaultValue={task.stage ?? ""} disabled={!!task.parent_id} /><datalist id={listId}>{stages.map((s) => <option key={s} value={s} />)}</datalist></>}</Field>
        <Field label="Due date">{(id) => <Input id={id} name="due_date" type="date" defaultValue={task.due_date ?? ""} />}</Field>
        <Field label="Status">{(id) => <Select id={id} name="status" defaultValue={task.status}>{COLUMNS.map((c) => <option key={c.status} value={c.status}>{c.label}</option>)}</Select>}</Field>
        <Field label="Priority">{(id) => <Select id={id} name="priority" defaultValue={task.priority}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></Select>}</Field>
      </div>
      <Field label="Notes">{(id) => <Textarea id={id} name="notes" maxLength={8000} defaultValue={task.notes ?? ""} />}</Field>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ConfirmButton label="Delete task" confirmLabel={hasSubtasks ? "Delete task and subtasks" : "Delete task"} disabled={pending}
          onConfirm={() => run(() => deleteTask(task.id, projectId), { ok: "Task deleted", onError: setError, onOk: onClose })} />
        <div className="flex gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={pending}>Save</Button>
        </div>
      </div>
    </form>
  );
}

function StarterPicker({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const { pending, run } = useRun();
  const [sel, setSel] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3">
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <p className="text-sm text-ink-muted">Pick the design stages to add. Each adds a few tasks you can edit or delete afterwards.</p>
      <div className="grid gap-x-4 sm:grid-cols-2">
        {STARTER_STAGE_NAMES.map((s) => (
          <label key={s} className="flex min-h-10 items-center gap-2 text-sm text-ink">
            <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={sel.includes(s)} onChange={(e) => setSel(e.target.checked ? [...sel, s] : sel.filter((x) => x !== s))} />{s}
          </label>
        ))}
      </div>
      <div className="flex justify-between gap-2">
        <Button onClick={() => setSel(sel.length ? [] : STARTER_STAGE_NAMES)}>{sel.length ? "Clear" : "Select all"}</Button>
        <div className="flex gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={pending || sel.length === 0} onClick={() => run(() => addStarterTasks(projectId, sel), { onError: setError, onOk: (r) => { toast.success(`${r.added} tasks added`); onClose(); } })}>Add tasks</Button>
        </div>
      </div>
    </div>
  );
}
