import "server-only";
import { cache } from "react";
import { requireUser } from "@/lib/supabase/server";
import { computeProgress, toIso, UUID_RE, type Progress } from "./helpers";
import type { Project, ProjectTask } from "@/types/db";

export const PAGE_SIZE = 20;

/** One project (RLS-scoped) or null; shared between layout and page within a request. */
export const getProject = cache(async (id: string): Promise<Project | null> => {
  if (!UUID_RE.test(id)) return null;
  const { supabase } = await requireUser();
  const { data } = await supabase.from("projects").select("*").eq("id", id).maybeSingle();
  return (data as Project | null) ?? null;
});

async function progressFor(ids: string[]) {
  const map = new Map<string, Progress>();
  if (ids.length === 0) return map;
  const { supabase } = await requireUser();
  const { data } = await supabase.from("project_tasks").select("project_id,status").in("project_id", ids);
  const by = new Map<string, { status: string }[]>();
  for (const t of (data ?? []) as { project_id: string; status: string }[]) by.set(t.project_id, [...(by.get(t.project_id) ?? []), t]);
  for (const id of ids) map.set(id, computeProgress(by.get(id) ?? []));
  return map;
}

export type ListParams = { status?: string; archived?: boolean; sort?: "updated" | "submission"; page?: number };

export async function listProjects({ status, archived, sort = "updated", page = 1 }: ListParams) {
  const { supabase } = await requireUser();
  const from = (Math.max(1, page) - 1) * PAGE_SIZE;
  let q = supabase.from("projects").select("*", { count: "exact" });
  if (status) q = q.eq("status", status);
  else if (!archived) q = q.neq("status", "archived");
  q = sort === "submission"
    ? q.order("submission_date", { ascending: true, nullsFirst: false })
    : q.order("updated_at", { ascending: false });
  const { data, count, error } = await q.order("id").range(from, from + PAGE_SIZE - 1);
  if (error) throw new Error("Could not load projects.");
  const projects = (data ?? []) as Project[];
  const progress = await progressFor(projects.map((p) => p.id));
  return { projects, progress, total: count ?? 0 };
}

/** Non-archived projects for pickers: `{ id, name }[]`, most recently updated first. */
export async function listProjectsForPicker(): Promise<{ id: string; name: string }[]> {
  const { supabase } = await requireUser();
  const { data } = await supabase.from("projects").select("id,name").neq("status", "archived").order("updated_at", { ascending: false }).limit(200);
  return (data ?? []) as { id: string; name: string }[];
}

export type Upcoming = {
  kind: "task" | "milestone";
  id: string;
  title: string;
  due_date: string;
  projectId: string;
  projectName: string;
};

/** Open tasks and milestones with a due date (overdue included), soonest first, across non-archived projects. */
export async function listUpcoming(limit = 8): Promise<Upcoming[]> {
  const { supabase } = await requireUser();
  const [projects, tasks, miles] = await Promise.all([
    listProjectsForPicker(),
    supabase.from("project_tasks").select("id,title,due_date,project_id").neq("status", "done").not("due_date", "is", null).order("due_date").limit(limit * 3),
    supabase.from("project_milestones").select("id,title,due_date,project_id").eq("done", false).not("due_date", "is", null).order("due_date").limit(limit * 3),
  ]);
  const names = new Map(projects.map((p) => [p.id, p.name]));
  const rows = [
    ...((tasks.data ?? []) as { id: string; title: string; due_date: string; project_id: string }[]).map((r) => ({ ...r, kind: "task" as const })),
    ...((miles.data ?? []) as { id: string; title: string; due_date: string; project_id: string }[]).map((r) => ({ ...r, kind: "milestone" as const })),
  ];
  return rows
    .filter((r) => names.has(r.project_id))
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .slice(0, limit)
    .map((r) => ({ kind: r.kind, id: r.id, title: r.title, due_date: r.due_date, projectId: r.project_id, projectName: names.get(r.project_id)! }));
}

export type RecentProject = {
  id: string;
  name: string;
  status: Project["status"];
  submission_date: string | null;
  last_opened_at: string | null;
  progress: Progress;
};

/** Most recently opened non-archived projects with task progress. */
export async function listRecentProjects(limit = 4): Promise<RecentProject[]> {
  const { supabase } = await requireUser();
  const { data } = await supabase
    .from("projects")
    .select("id,name,status,submission_date,last_opened_at")
    .neq("status", "archived")
    .order("last_opened_at", { ascending: false, nullsFirst: false })
    .order("updated_at", { ascending: false })
    .limit(limit);
  const rows = (data ?? []) as Omit<RecentProject, "progress">[];
  const progress = await progressFor(rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, progress: progress.get(r.id)! }));
}

export async function getTasks(projectId: string) {
  const { supabase } = await requireUser();
  const { data } = await supabase.from("project_tasks").select("*").eq("project_id", projectId).order("position").order("created_at");
  return (data ?? []) as ProjectTask[];
}

export const todayIso = () => toIso(new Date());
