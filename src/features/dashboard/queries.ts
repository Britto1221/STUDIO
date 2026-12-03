import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Priority, ProjectStatus } from "@/types/db";

export const SECTIONS = [
  { id: "deadlines", label: "Upcoming deadlines" },
  { id: "tasks", label: "Pending tasks" },
  { id: "projects", label: "On your drawing board" },
  { id: "recent", label: "Continue working: projects" },
  { id: "sessions", label: "Continue working: Vision sessions" },
  { id: "favourites", label: "Favourite calculators in quick tools" },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];

type ProjectLite = { id: string; name: string; status: ProjectStatus; submission_date: string | null; last_opened_at: string | null; cover_path: string | null };
export type ActiveProject = ProjectLite & { done: number; total: number };
export type OpenTask = { id: string; title: string; due_date: string | null; priority: Priority; project_id: string; project: string };
export type Deadline = { key: string; kind: "task" | "milestone" | "submission"; title: string; date: string; project: string; projectId: string };
export type VisionSessionLite = { id: string; title: string; stage: string; updated_at: string };

const PRIORITY_RANK: Record<Priority, number> = { high: 0, normal: 1, low: 2 };
const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Everything the dashboard shows, in one parallel round trip (plus one dependent task query).
 * Dates are date-only strings; the client decides what "today" means in the user's timezone, so the
 * server fetches a window that is generous on the far side (+16 days) and the client trims to 14.
 */
export async function getDashboard(sb: SupabaseClient, userId: string) {
  const horizon = iso(new Date(Date.now() + 16 * DAY));

  const [profile, projects, openTasks, milestones, favourites, sessions] = await Promise.all([
    sb.from("profiles").select("display_name,dashboard").eq("id", userId).maybeSingle(),
    sb.from("projects").select("id,name,status,submission_date,last_opened_at,cover_path").neq("status", "archived").order("updated_at", { ascending: false }).limit(100),
    sb.from("project_tasks").select("id,title,due_date,priority,project_id").neq("status", "done")
      .order("due_date", { ascending: true, nullsFirst: false }).limit(80),
    sb.from("project_milestones").select("id,title,due_date,project_id").eq("done", false).not("due_date", "is", null).lte("due_date", horizon).order("due_date").limit(30),
    sb.from("calculator_favourites").select("calculator").order("created_at", { ascending: false }).limit(8),
    sb.from("vision_sessions").select("id,title,stage,updated_at").order("updated_at", { ascending: false }).limit(5),
  ]);

  const all = (projects.data ?? []) as ProjectLite[];
  const byId = new Map(all.map((p) => [p.id, p]));

  // Progress comes from real task rows of the projects we actually display.
  const live = all.filter((p) => p.status !== "submitted").slice(0, 6);
  const progress = new Map<string, { done: number; total: number }>();
  if (live.length) {
    const { data } = await sb.from("project_tasks").select("project_id,status").in("project_id", live.map((p) => p.id)).limit(5000);
    for (const t of data ?? []) {
      const c = progress.get(t.project_id) ?? { done: 0, total: 0 };
      c.total += 1;
      if (t.status === "done") c.done += 1;
      progress.set(t.project_id, c);
    }
  }
  const active: ActiveProject[] = live.map((p) => ({ ...p, done: progress.get(p.id)?.done ?? 0, total: progress.get(p.id)?.total ?? 0 }));

  const tasks: OpenTask[] = (openTasks.data ?? [])
    .filter((t) => byId.has(t.project_id))
    .map((t) => ({ ...t, project: byId.get(t.project_id)!.name }) as OpenTask)
    .sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);

  const deadlines: Deadline[] = [
    ...tasks.filter((t) => t.due_date && t.due_date <= horizon).map((t): Deadline => ({
      key: `t${t.id}`, kind: "task", title: t.title, date: t.due_date!, project: t.project, projectId: t.project_id,
    })),
    ...(milestones.data ?? []).filter((m) => byId.has(m.project_id)).map((m): Deadline => ({
      key: `m${m.id}`, kind: "milestone", title: m.title, date: m.due_date, project: byId.get(m.project_id)!.name, projectId: m.project_id,
    })),
    ...all.filter((p) => p.submission_date && p.submission_date <= horizon && p.status !== "submitted").map((p): Deadline => ({
      key: `p${p.id}`, kind: "submission", title: "Submission", date: p.submission_date!, project: p.name, projectId: p.id,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const recent = all.filter((p) => p.last_opened_at).sort((a, b) => b.last_opened_at!.localeCompare(a.last_opened_at!)).slice(0, 5);

  const hidden = ((profile.data?.dashboard as { hidden?: unknown } | null)?.hidden ?? []) as unknown[];
  return {
    displayName: (profile.data?.display_name as string | null) ?? null,
    hidden: hidden.filter((h): h is SectionId => SECTIONS.some((s) => s.id === h)),
    active,
    tasks: tasks.slice(0, 8),
    deadlines: deadlines.slice(0, 30),
    recent,
    favourites: (favourites.data ?? []).map((f) => f.calculator as string),
    sessions: (sessions.data ?? []) as VisionSessionLite[],
    isEmpty: all.length === 0 && (sessions.data ?? []).length === 0 && (favourites.data ?? []).length === 0,
  };
}
