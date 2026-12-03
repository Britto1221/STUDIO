"use client";

import Link from "next/link";
import { useEffect, useOptimistic, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { Check, Search, SlidersHorizontal } from "lucide-react";
import { completeTask, saveHiddenSections } from "./actions";
import type { Deadline, OpenTask } from "./queries";
import { Badge, EmptyState } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { openCommandPalette } from "@/components/shell/command-palette";
import { cn, formatDate } from "@/lib/utils";

/* The server does not know the user's timezone, so "today" and the greeting come from the browser.
   Server snapshots are null, which renders a neutral fallback and avoids hydration mismatches. */
const noop = () => () => {};
const useLocalToday = () => useSyncExternalStore(noop, () => new Date().toLocaleDateString("en-CA"), () => null);
const useLocalHour = () => useSyncExternalStore(noop, () => new Date().getHours(), () => null);

const dayDiff = (today: string, date: string) => Math.round((Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) - Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10))) / 86_400_000);

function dueLabel(diff: number) {
  if (diff < 0) return `${-diff} day${diff === -1 ? "" : "s"} overdue`;
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return `In ${diff} days`;
}

export function Greeting({ name }: { name: string | null }) {
  const hour = useLocalHour();
  const today = useLocalToday();
  const first = name?.trim().split(/\s+/)[0];
  const hello = hour === null ? "Welcome back" : hour < 5 ? "Working late" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const date = today
    ? new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${today}T00:00:00`))
    : "";
  return (
    <div className="min-w-0">
      <h1 className="font-display text-[30px] leading-[1.1] tracking-[-0.015em] text-ink md:text-[32px]">
        {hello}
        {first ? `, ${first}` : ""}
      </h1>
      <p className="mt-1 h-5 text-sm text-ink-muted">{date}</p>
    </div>
  );
}

export function SearchButton() {
  return (
    <Button onClick={openCommandPalette} aria-label="Search and jump (Ctrl K)" className="rounded-full">
      <Search /> Search <kbd className="hidden rounded-sm border border-line px-1 text-[10px] text-ink-faint md:inline">Ctrl K</kbd>
    </Button>
  );
}

export function DeadlineList({ items }: { items: Deadline[] }) {
  const today = useLocalToday();
  const rows = today ? items.filter((d) => dayDiff(today, d.date) <= 14) : items;
  if (rows.length === 0) {
    return <EmptyState className="gap-0.5 py-4" title="Nothing due in the next two weeks" body="Task dates, milestones and submissions appear here." />;
  }
  const kind = { task: "Task", milestone: "Milestone", submission: "Submission" } as const;
  return (
    <ul className="divide-y divide-line">
      {rows.map((d) => {
        const diff = today ? dayDiff(today, d.date) : null;
        const overdue = diff !== null && diff < 0;
        return (
          <li key={d.key}>
            <Link href={`/app/projects/${d.projectId}`} className="flex min-h-12 items-center gap-4 px-4 py-2.5 hover:bg-surface/60">
              <span className={cn("num w-14 shrink-0 text-sm", overdue ? "font-medium text-clay" : "text-ink-muted")}>{formatDate(d.date)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-ink">{d.title}</span>
                <span className="block truncate text-xs text-ink-muted">{d.project} · {kind[d.kind]}</span>
              </span>
              {diff !== null && <Badge tone={overdue ? "clay" : diff <= 2 ? "warn" : "outline"}>{dueLabel(diff)}</Badge>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function TaskList({ tasks }: { tasks: OpenTask[] }) {
  const today = useLocalToday();
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const [, start] = useTransition();

  if (tasks.length === 0) return <EmptyState className="gap-0.5 py-4" title="No open tasks" body="Tasks you add inside a project show up here, soonest first." />;

  const toggle = (id: string) => {
    setDone((s) => new Set(s).add(id));
    start(async () => {
      const res = await completeTask(id);
      if (!res.ok) {
        toast.error(res.error);
        setDone((s) => {
          const n = new Set(s);
          n.delete(id);
          return n;
        });
      }
    });
  };

  return (
    <ul className="divide-y divide-line">
      {tasks.map((t) => {
        const isDone = done.has(t.id);
        const diff = today && t.due_date ? dayDiff(today, t.due_date) : null;
        return (
          <li key={t.id} className="flex items-center gap-1 pr-4">
            {/* 40px hit area around a 20px box */}
            <label className="flex size-10 shrink-0 cursor-pointer items-center justify-center" aria-label={`Mark "${t.title}" done`}>
              <input type="checkbox" checked={isDone} disabled={isDone} onChange={() => toggle(t.id)} className="peer sr-only" />
              <span className="flex size-5 items-center justify-center rounded-sm border border-line-strong bg-raised text-accent-ink transition-colors duration-150 peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--focus)] [&_svg]:size-3.5 [&_svg]:opacity-0 peer-checked:[&_svg]:opacity-100">
                <Check strokeWidth={3} />
              </span>
            </label>
            <Link href={`/app/projects/${t.project_id}`} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 py-1.5">
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate text-sm", isDone ? "text-ink-faint line-through" : "text-ink")}>{t.title}</span>
                <span className="block truncate text-xs text-ink-muted">{t.project}</span>
              </span>
              {t.priority === "high" && !isDone && <Badge tone="warn">High</Badge>}
              {t.due_date && (
                <span className={cn("num shrink-0 text-xs", diff !== null && diff < 0 ? "font-medium text-clay" : "text-ink-muted")}>
                  {diff !== null && diff < 0 ? dueLabel(diff) : formatDate(t.due_date)}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function Customise({ sections, hidden }: { sections: readonly { id: string; label: string }[]; hidden: string[] }) {
  const [open, setOpen] = useState(false);
  const [optimistic, setOptimistic] = useOptimistic(hidden);
  const [, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = (id: string) => {
    const next = optimistic.includes(id) ? optimistic.filter((h) => h !== id) : [...optimistic, id];
    start(async () => {
      setOptimistic(next);
      const res = await saveHiddenSections(next);
      if (!res.ok) toast.error(res.error);
    });
  };

  return (
    <div ref={ref} className="relative">
      <Button variant="ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="customise-panel"
        aria-label="Customise dashboard" className="max-md:size-11 max-md:rounded-full max-md:px-0">
        <SlidersHorizontal /> <span className="hidden md:inline">Customise</span>
      </Button>
      {open && (
        <div id="customise-panel" role="group" aria-label="Dashboard sections" className="rise-in absolute right-0 top-12 z-20 w-72 rounded-lg border border-line bg-raised p-2 shadow-[0_12px_32px_-12px_rgb(0_0_0/0.25)]">
          <p className="px-2 pb-1 pt-1 text-xs text-ink-muted">Show on this page</p>
          {sections.map((s) => (
            <label key={s.id} className="flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-2 text-sm hover:bg-surface">
              <input type="checkbox" checked={!optimistic.includes(s.id)} onChange={() => toggle(s.id)} className="size-4 accent-[var(--accent)]" />
              {s.label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
