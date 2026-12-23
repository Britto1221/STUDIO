"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { BUCKET, listAllObjects, removeObjects } from "@/lib/storage";
import { ALLOWED_UPLOADS } from "@/lib/security/file-signature";
import { buildStarterTasks, parseSpecValue, slugifyKey, type Result } from "./helpers";
import { feedbackInput, fileInput, id as uuid, milestoneInput, noteInput, projectInput, specInput, taskInput } from "./schemas";
import { safeFileName } from "@/lib/utils";

const bad = (e: z.ZodError): { ok: false; error: string } => ({ ok: false, error: e.issues[0]?.message ?? "Check the form and try again." });
const failed = (what: string): { ok: false; error: string } => ({ ok: false, error: `Could not ${what}. Try again.` });
const page = (projectId: string, sub = "") => revalidatePath(`/app/projects/${projectId}${sub}`);

// ------------------------------------------------------------------ projects
export async function createProject(input: unknown): Promise<Result<{ id: string; warning?: string }>> {
  const { supabase } = await requireUser();
  const p = projectInput.safeParse(input);
  if (!p.success) return bad(p.error);
  const { starterStages, ...row } = p.data;
  const { data, error } = await supabase.from("projects").insert(row).select("id").single();
  if (error || !data) return failed("create the project");
  let warning: string | undefined;
  const tasks = buildStarterTasks(starterStages ?? []);
  if (tasks.length) {
    const { error: e2 } = await supabase.from("project_tasks").insert(tasks.map((t) => ({ ...t, project_id: data.id })));
    if (e2) warning = "The project was created, but the starter tasks could not be added.";
  }
  revalidatePath("/app/projects");
  return { ok: true, id: data.id, warning };
}

export async function updateProject(projectId: string, input: unknown): Promise<Result> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(projectId).success) return failed("update the project");
  const p = projectInput.omit({ starterStages: true }).safeParse(input);
  if (!p.success) return bad(p.error);
  const { error } = await supabase.from("projects").update(p.data).eq("id", projectId);
  if (error) return failed("save the project");
  revalidatePath("/app/projects");
  page(projectId);
  return { ok: true };
}

/** Called after the browser uploaded a cover image to `${userId}/projects/${projectId}/`. */
export async function setProjectCover(projectId: string, path: string | null): Promise<Result> {
  const { user, supabase } = await requireUser();
  if (!uuid.safeParse(projectId).success) return failed("set the cover");
  if (path !== null && !path.startsWith(`${user.id}/projects/${projectId}/`)) return { ok: false, error: "Invalid cover path." };
  const { error } = await supabase.from("projects").update({ cover_path: path }).eq("id", projectId);
  if (error) return failed("set the cover");
  page(projectId);
  revalidatePath("/app/projects");
  return { ok: true };
}

export async function setProjectArchived(projectId: string, archived: boolean): Promise<Result> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(projectId).success) return failed("update the project");
  const { error } = await supabase.from("projects").update({ status: archived ? "archived" : "active" }).eq("id", projectId);
  if (error) return failed(archived ? "archive the project" : "restore the project");
  revalidatePath("/app/projects");
  page(projectId);
  return { ok: true };
}

export async function touchProject(projectId: string): Promise<void> {
  const { supabase } = await requireUser();
  if (uuid.safeParse(projectId).success) await supabase.from("projects").update({ last_opened_at: new Date().toISOString() }).eq("id", projectId);
}

export async function deleteProject(projectId: string): Promise<Result> {
  const { user, supabase } = await requireUser();
  if (!uuid.safeParse(projectId).success) return failed("delete the project");
  const { data: own } = await supabase.from("projects").select("id").eq("id", projectId).maybeSingle();
  if (!own) return { ok: false, error: "Project not found." };
  try {
    await removeObjects(supabase, await listAllObjects(supabase, `${user.id}/projects/${projectId}`));
  } catch {
    return failed("remove the project files");
  }
  const { error } = await supabase.from("projects").delete().eq("id", projectId);
  if (error) return failed("delete the project");
  await supabase.rpc("refresh_storage_usage");
  revalidatePath("/app/projects");
  revalidatePath("/app/vision");
  redirect("/app/projects");
}

export async function detachCalculator(entryId: string, projectId: string): Promise<Result> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(entryId).success) return failed("detach the result");
  const { error } = await supabase.from("calculator_entries").update({ project_id: null }).eq("id", entryId);
  if (error) return failed("detach the result");
  page(projectId);
  return { ok: true };
}

// ------------------------------------------------------------------ tasks
export async function createTask(input: unknown): Promise<Result> {
  const { supabase } = await requireUser();
  const p = taskInput.safeParse(input);
  if (!p.success) return bad(p.error);
  const { projectId, parentId, ...rest } = p.data;
  let stage = rest.stage ?? null;
  if (parentId) {
    const { data: parent } = await supabase.from("project_tasks").select("parent_id,project_id,stage").eq("id", parentId).maybeSingle();
    if (!parent || parent.project_id !== projectId) return { ok: false, error: "Parent task not found." };
    if (parent.parent_id) return { ok: false, error: "Subtasks can only be one level deep." };
    stage = parent.stage;
  }
  const { data: last } = await supabase.from("project_tasks").select("position").eq("project_id", projectId).order("position", { ascending: false }).limit(1);
  const position = (last?.[0]?.position ?? -1) + 1;
  const { error } = await supabase.from("project_tasks").insert({
    project_id: projectId,
    parent_id: parentId ?? null,
    title: rest.title,
    notes: rest.notes ?? null,
    stage,
    priority: rest.priority,
    status: rest.status,
    due_date: rest.due_date ?? null,
    position,
    completed_at: rest.status === "done" ? new Date().toISOString() : null,
  });
  if (error) return failed("add the task");
  page(projectId);
  return { ok: true };
}

export async function updateTask(taskId: string, projectId: string, input: unknown): Promise<Result> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(taskId).success) return failed("save the task");
  const p = taskInput.omit({ projectId: true, parentId: true }).safeParse(input);
  if (!p.success) return bad(p.error);
  const { error } = await supabase.from("project_tasks").update({
    title: p.data.title,
    notes: p.data.notes ?? null,
    stage: p.data.stage ?? null,
    priority: p.data.priority,
    status: p.data.status,
    due_date: p.data.due_date ?? null,
    completed_at: p.data.status === "done" ? new Date().toISOString() : null,
  }).eq("id", taskId);
  if (error) return failed("save the task");
  page(projectId);
  return { ok: true };
}

export async function setTaskStatus(taskId: string, projectId: string, status: string): Promise<Result> {
  const { supabase } = await requireUser();
  const s = z.enum(["todo", "doing", "done"]).safeParse(status);
  if (!uuid.safeParse(taskId).success || !s.success) return failed("move the task");
  const { error } = await supabase.from("project_tasks").update({ status: s.data, completed_at: s.data === "done" ? new Date().toISOString() : null }).eq("id", taskId);
  if (error) return failed("move the task");
  page(projectId);
  return { ok: true };
}

export async function deleteTask(taskId: string, projectId: string): Promise<Result> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(taskId).success) return failed("delete the task");
  const { error } = await supabase.from("project_tasks").delete().eq("id", taskId);
  if (error) return failed("delete the task");
  page(projectId);
  return { ok: true };
}

/** Adds the chosen starter stages to an existing project. */
export async function addStarterTasks(projectId: string, stages: string[]): Promise<Result<{ added: number }>> {
  const { supabase } = await requireUser();
  const p = projectInput.shape.starterStages.safeParse(stages);
  if (!uuid.safeParse(projectId).success || !p.success || !p.data?.length) return { ok: false, error: "Pick at least one stage." };
  const { data: last } = await supabase.from("project_tasks").select("position").eq("project_id", projectId).order("position", { ascending: false }).limit(1);
  const tasks = buildStarterTasks(p.data, (last?.[0]?.position ?? -1) + 1);
  const { error } = await supabase.from("project_tasks").insert(tasks.map((t) => ({ ...t, project_id: projectId })));
  if (error) return failed("add the starter tasks");
  page(projectId);
  return { ok: true, added: tasks.length };
}

// ------------------------------------------------------------------ milestones
export async function createMilestone(projectId: string, input: unknown): Promise<Result> {
  const { supabase } = await requireUser();
  const p = milestoneInput.safeParse(input);
  if (!uuid.safeParse(projectId).success) return failed("add the milestone");
  if (!p.success) return bad(p.error);
  const { error } = await supabase.from("project_milestones").insert({ project_id: projectId, title: p.data.title, due_date: p.data.due_date, done: p.data.done ?? false });
  if (error) return failed("add the milestone");
  page(projectId);
  return { ok: true };
}

export async function updateMilestone(milestoneId: string, projectId: string, input: unknown): Promise<Result> {
  const { supabase } = await requireUser();
  const p = milestoneInput.partial().safeParse(input);
  if (!uuid.safeParse(milestoneId).success) return failed("save the milestone");
  if (!p.success) return bad(p.error);
  const { error } = await supabase.from("project_milestones").update(p.data).eq("id", milestoneId);
  if (error) return failed("save the milestone");
  page(projectId);
  return { ok: true };
}

export async function deleteMilestone(milestoneId: string, projectId: string): Promise<Result> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(milestoneId).success) return failed("delete the milestone");
  const { error } = await supabase.from("project_milestones").delete().eq("id", milestoneId);
  if (error) return failed("delete the milestone");
  page(projectId);
  return { ok: true };
}

// ------------------------------------------------------------------ files
/** Registers an object the browser already uploaded; re-validates everything the client claims. */
export async function registerFile(input: unknown): Promise<Result> {
  const { user, supabase } = await requireUser();
  const p = fileInput.safeParse(input);
  if (!p.success) return { ok: false, error: "The file details are invalid." };
  const f = p.data;
  const rule = ALLOWED_UPLOADS[f.mime as keyof typeof ALLOWED_UPLOADS];
  if (!rule) return { ok: false, error: "This file type is not supported." };
  if (f.size > rule.max) return { ok: false, error: "The file is too large." };
  const folder = `${user.id}/projects/${f.projectId}/`;
  if (!f.path.startsWith(folder) || !/^[\w.-]+$/.test(f.path.slice(folder.length))) return { ok: false, error: "Invalid storage path." };
  const registered = await supabase.from("project_files").select("id").eq("project_id", f.projectId).eq("storage_path", f.path).maybeSingle();
  if (registered.error) return failed("check the file");
  if (registered.data) return { ok: true };
  const { data: object } = await supabase.storage.from(BUCKET).info(f.path);
  if (!object || object.size !== f.size || object.contentType !== f.mime) return { ok: false, error: "The uploaded file does not match the file details." };
  const safeName = safeFileName(f.name).slice(0, 200);
  const { error } = await supabase.from("project_files").insert({
    project_id: f.projectId, storage_path: f.path, name: safeName, mime: f.mime, size_bytes: f.size, kind: f.kind,
  });
  if (error && error.code !== "23505") return failed("save the file");
  await supabase.rpc("refresh_storage_usage");
  page(f.projectId, "/files");
  return { ok: true };
}

export async function renameFile(fileId: string, projectId: string, name: string): Promise<Result> {
  const { supabase } = await requireUser();
  const n = z.string().trim().min(1).max(200).safeParse(name);
  if (!uuid.safeParse(fileId).success || !n.success) return { ok: false, error: "Enter a name up to 200 characters." };
  const safeName = safeFileName(n.data).slice(0, 200);
  const { error } = await supabase.from("project_files").update({ name: safeName }).eq("id", fileId);
  if (error) return failed("rename the file");
  page(projectId, "/files");
  return { ok: true };
}

export async function deleteFile(fileId: string, projectId: string): Promise<Result> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(fileId).success) return failed("delete the file");
  const { data: row } = await supabase.from("project_files").select("storage_path").eq("id", fileId).eq("project_id", projectId).maybeSingle();
  if (!row) return { ok: false, error: "File not found." };
  const { error } = await supabase.from("project_files").delete().eq("id", fileId).eq("project_id", projectId);
  if (error) return failed("delete the file");
  await supabase.storage.from(BUCKET).remove([row.storage_path]).catch(() => null);
  await supabase.rpc("refresh_storage_usage");
  page(projectId, "/files");
  return { ok: true };
}

// ------------------------------------------------------------------ notes
export async function createNote(projectId: string): Promise<Result<{ note: { id: string; title: string; body: string; updated_at: string } }>> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(projectId).success) return failed("create the note");
  const { data, error } = await supabase.from("project_notes").insert({ project_id: projectId, title: "Untitled note" }).select("id,title,body,updated_at").single();
  if (error || !data) return failed("create the note");
  return { ok: true, note: data };
}

/** Autosave target: deliberately does not revalidate, so typing never re-renders the page. */
export async function saveNote(noteId: string, input: unknown, expectedUpdatedAt?: string): Promise<Result<{ updated_at: string }>> {
  const { user, supabase } = await requireUser();
  const p = noteInput.safeParse(input);
  if (!uuid.safeParse(noteId).success) return failed("save the note");
  if (!p.success) return bad(p.error);
  if (expectedUpdatedAt !== undefined && !z.iso.datetime({ offset: true }).safeParse(expectedUpdatedAt).success) return failed("save the note");
  let query = supabase.from("project_notes").update(p.data).eq("id", noteId).eq("user_id", user.id);
  if (expectedUpdatedAt) query = query.eq("updated_at", expectedUpdatedAt);
  const { data, error } = await query.select("updated_at").maybeSingle();
  if (error) return failed("save the note");
  if (!data) return expectedUpdatedAt
    ? { ok: false, error: "This note changed elsewhere or was deleted. Reload it before saving." }
    : failed("save the note");
  return { ok: true, updated_at: data.updated_at };
}

export async function deleteNote(noteId: string): Promise<Result> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(noteId).success) return failed("delete the note");
  const { error } = await supabase.from("project_notes").delete().eq("id", noteId);
  if (error) return failed("delete the note");
  return { ok: true };
}

// ------------------------------------------------------------------ feedback
export async function createFeedback(projectId: string, input: unknown): Promise<Result> {
  const { supabase } = await requireUser();
  const p = feedbackInput.safeParse(input);
  if (!uuid.safeParse(projectId).success) return failed("add the feedback");
  if (!p.success) return bad(p.error);
  const { error } = await supabase.from("project_feedback").insert({ project_id: projectId, ...p.data });
  if (error) return failed("add the feedback");
  page(projectId, "/feedback");
  page(projectId);
  return { ok: true };
}

export async function updateFeedback(feedbackId: string, projectId: string, input: unknown): Promise<Result> {
  const { supabase } = await requireUser();
  const p = feedbackInput.partial().safeParse(input);
  if (!uuid.safeParse(feedbackId).success) return failed("save the feedback");
  if (!p.success) return bad(p.error);
  const { error } = await supabase.from("project_feedback").update(p.data).eq("id", feedbackId);
  if (error) return failed("save the feedback");
  page(projectId, "/feedback");
  page(projectId);
  return { ok: true };
}

export async function deleteFeedback(feedbackId: string, projectId: string): Promise<Result> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(feedbackId).success) return failed("delete the feedback");
  const { error } = await supabase.from("project_feedback").delete().eq("id", feedbackId);
  if (error) return failed("delete the feedback");
  page(projectId, "/feedback");
  page(projectId);
  return { ok: true };
}

// ------------------------------------------------------------------ specifications
export async function saveSpec(input: unknown): Promise<Result> {
  const { supabase } = await requireUser();
  const p = specInput.safeParse(input);
  if (!p.success) return bad(p.error);
  const s = p.data;
  const fields = { label: s.label, category: s.category, value: parseSpecValue(s.value), unit: s.unit, source: s.source };

  if (s.id) {
    const { data: row } = await supabase.from("project_specs").select("provenance,protected").eq("id", s.id).maybeSingle();
    if (!row) return { ok: false, error: "Specification not found." };
    if (row.protected) return { ok: false, error: "This specification is protected. Remove protection to edit it." };
    // Confirmed stays confirmed; a pending row keeps its provenance until the user confirms it.
    const { error } = await supabase.from("project_specs").update({ ...fields, protected: s.protected }).eq("id", s.id);
    if (error) return failed("save the specification");
  } else {
    const { error } = await supabase.from("project_specs").insert({ project_id: s.projectId, key: slugifyKey(s.label), provenance: s.provenance, protected: s.protected, ...fields });
    if (error) return { ok: false, error: error.code === "23505" ? "A specification with this label already exists. Edit it instead." : "Could not add the specification. Try again." };
  }
  page(s.projectId, "/specifications");
  return { ok: true };
}

export async function confirmSpec(specId: string, projectId: string): Promise<Result> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(specId).success) return failed("confirm the specification");
  const { error } = await supabase.from("project_specs").update({ provenance: "confirmed" }).eq("id", specId);
  if (error) return failed("confirm the specification");
  page(projectId, "/specifications");
  return { ok: true };
}

export async function setSpecProtected(specId: string, projectId: string, value: boolean): Promise<Result> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(specId).success) return failed("update the specification");
  const { error } = await supabase.from("project_specs").update({ protected: value }).eq("id", specId);
  if (error) return failed("update the specification");
  page(projectId, "/specifications");
  return { ok: true };
}

export async function deleteSpec(specId: string, projectId: string): Promise<Result> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(specId).success) return failed("delete the specification");
  const { data: row } = await supabase.from("project_specs").select("protected").eq("id", specId).maybeSingle();
  if (row?.protected) return { ok: false, error: "This specification is protected. Remove protection first." };
  const { error } = await supabase.from("project_specs").delete().eq("id", specId);
  if (error) return failed("delete the specification");
  page(projectId, "/specifications");
  return { ok: true };
}
