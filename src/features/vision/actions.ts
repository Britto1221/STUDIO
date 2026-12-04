"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { BUCKET, listAllObjects, removeObjects, signedUrl } from "@/lib/storage";
import { ALLOWED_UPLOADS } from "@/lib/security/file-signature";
import { validateGeometry } from "@/lib/geometry/validate";
import { preserveConfirmed } from "@/lib/model/canonical";
import { projectSpecRows } from "@/lib/vision/answers";
import type { Analysis, Answers } from "@/lib/vision/schemas";
import { PROJECT_GEOMETRY_KEY } from "@/lib/vision/deliverables";
import { Geometry, MAX_SOURCES, SketchModel, VerificationReport } from "@/lib/vision/schemas";
import { verifyAgainstReference, overlayFor } from "@/lib/geometry/verify";
import { assetInput, versionInput, visionInput, type VisionAsset, type VisionVersion } from "./session";

async function ownedSession(id: string) {
  if (!z.uuid().safeParse(id).success) throw new Error("Invalid Vision session.");
  const { user, supabase } = await requireUser();
  const { data, error } = await supabase.from("vision_sessions").select("id,project_id").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (error || !data) throw new Error("Vision session unavailable.");
  return { user, supabase, projectId: data.project_id as string | null };
}

type Supabase = Awaited<ReturnType<typeof requireUser>>["supabase"];
export type ModelWriteResult =
  | { ok: true; updatedAt: string; revision: number; geometry: Geometry }
  | { ok: false; message: string; lost?: string[] };

/**
 * The one write path for the reviewed project model, used by saving and by restoring a revision. The stored
 * model this write replaces (identified by its `updated_at` version) must keep its confirmed elements unless
 * the caller lists them in `removed`. The database trigger keeps the replaced model as a revision.
 */
async function writeProjectModel(supabase: Supabase, userId: string, projectId: string, model: Geometry, version: string | undefined, removed: string[]): Promise<ModelWriteResult> {
  const models = supabase.from("project_specs");
  let previousRevision = 0;
  if (version) {
    const { data: current } = await models.select("value").eq("project_id", projectId).eq("user_id", userId)
      .eq("key", PROJECT_GEOMETRY_KEY).eq("updated_at", version).maybeSingle();
    if (!current) return { ok: false as const, message: "The project model could not be saved. Reload before replacing a shared model." };
    const stored = Geometry.safeParse(current.value);
    if (stored.success) {
      previousRevision = stored.data.revision ?? 0;
      const check = preserveConfirmed(stored.data, model, removed);
      if (!check.ok) {
        return {
          ok: false as const, lost: check.lost,
          message: `Saving would remove confirmed architecture (${check.lost.join(", ")}). Confirm the removal to continue.`,
        };
      }
    }
  }
  const next = { ...model, revision: previousRevision + 1 };
  const fields = {
    label: "Reviewed reference model", category: "Geometry", value: next,
    provenance: "confirmed", source: "Reviewed in Vision", protected: true,
  };
  const { data, error } = version
    ? await models.update(fields).eq("project_id", projectId).eq("user_id", userId)
      .eq("key", PROJECT_GEOMETRY_KEY).eq("updated_at", version).select("updated_at").maybeSingle()
    : await models.insert({ ...fields, user_id: userId, project_id: projectId, key: PROJECT_GEOMETRY_KEY }).select("updated_at").single();
  if (!data || error) return { ok: false as const, message: "The project model could not be saved. Reload before replacing a shared model." };
  revalidatePath("/app/projects/" + projectId + "/specifications");
  return { ok: true as const, updatedAt: String(data.updated_at), revision: next.revision, geometry: next };
}

export async function saveReviewedProjectModel(id: string, geometry: unknown, version?: string, removals?: unknown): Promise<ModelWriteResult> {
  const { user, supabase, projectId } = await ownedSession(id);
  const parsed = Geometry.safeParse(geometry);
  const removed = z.array(z.string().max(80)).max(200).safeParse(removals ?? []);
  if (!projectId || !parsed.success || !removed.success || !validateGeometry(parsed.data).ok) {
    return { ok: false as const, message: "A linked project and a valid reviewed model are required." };
  }
  if (version && !z.iso.datetime({ offset: true }).safeParse(version).success) {
    return { ok: false as const, message: "Reload to see the current project model." };
  }
  return writeProjectModel(supabase, user.id, projectId, parsed.data, version, removed.data);
}

/**
 * Checks a model against the references of one Vision session. The reference sketch and its aspect come from the
 * studio, which holds the unsaved drawing. The check is deterministic and changes nothing; it runs only for the
 * signed-in owner of the session, and it is not an AI request, so it does not use the AI budget.
 */
export async function checkReviewedModel(id: string, geometry: unknown, sketch: unknown, aspect: unknown) {
  await ownedSession(id);
  const model = Geometry.safeParse(geometry);
  const reference = SketchModel.safeParse(sketch);
  const ratio = z.number().positive().max(20).safeParse(aspect);
  if (!model.success || !reference.success || !ratio.success) {
    return { ok: false as const, message: "The model and the reference drawing must both be readable before they can be checked." };
  }
  const report = verifyAgainstReference(model.data, reference.data, ratio.data);
  return { ok: true as const, report, overlay: overlayFor(model.data, reference.data, ratio.data, report) };
}

/** Earlier saved versions of a project's reviewed model, newest first. Only the owner's rows are returned. */
export async function listProjectModelRevisions(projectId: string) {
  if (!z.uuid().safeParse(projectId).success) return [];
  const { user, supabase } = await requireUser();
  const { data } = await supabase.from("project_model_revisions").select("id,label,saved_at")
    .eq("project_id", projectId).eq("user_id", user.id).order("created_at", { ascending: false }).limit(20);
  return (data ?? []).map((row) => ({ id: String(row.id), label: String(row.label), savedAt: String(row.saved_at) }));
}

/**
 * Restores an earlier revision as the current reviewed model. It is an ordinary guarded write, so confirmed
 * architecture the current model holds is not dropped silently, and the model it replaces becomes a revision too.
 */
export async function restoreProjectModelRevision(revisionId: string, version: string, removals?: unknown): Promise<ModelWriteResult> {
  if (!z.uuid().safeParse(revisionId).success || !z.iso.datetime({ offset: true }).safeParse(version).success) {
    return { ok: false as const, message: "Reload to see the current project model." };
  }
  const removed = z.array(z.string().max(80)).max(200).safeParse(removals ?? []);
  if (!removed.success) return { ok: false as const, message: "Reload to see the current project model." };
  const { user, supabase } = await requireUser();
  const { data: revision } = await supabase.from("project_model_revisions").select("project_id,geometry")
    .eq("id", revisionId).eq("user_id", user.id).maybeSingle();
  if (!revision) return { ok: false as const, message: "That earlier version is not available." };
  const parsed = Geometry.safeParse(revision.geometry);
  if (!parsed.success || !validateGeometry(parsed.data).ok) return { ok: false as const, message: "That earlier version can no longer be read." };
  return writeProjectModel(supabase, user.id, String(revision.project_id), parsed.data, version, removed.data);
}

export async function createVisionSession(form: FormData) {
  const { user, supabase } = await requireUser();
  const input = z.object({
    title: z.string().trim().min(1).max(160),
    projectId: z.uuid().nullable(),
  }).parse({ title: form.get("title"), projectId: form.get("projectId") || null });
  const id = randomUUID();
  const { error } = await supabase.from("vision_sessions").insert({
    id, user_id: user.id, title: input.title, project_id: input.projectId,
    task_mode: "custom", depth: "guided", state: { target: "chatgpt" },
  });
  if (error) throw new Error("Could not create your Vision session.");
  revalidatePath("/app/vision");
  redirect(`/app/vision/${id}`);
}

/**
 * Answers given in a project's session become project facts, so a later session does not ask again. Only keys
 * the project does not hold yet are written; an existing confirmed value is never overwritten here.
 */
async function keepAnswersInProject(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
  userId: string,
  projectId: string,
  analysis: Analysis,
  answers: Answers,
  instruction: string,
) {
  const { data, error } = await supabase.from("project_specs").select("key,value,unit,provenance,source").eq("project_id", projectId).eq("user_id", userId);
  if (error) return;
  const rows = projectSpecRows(analysis, answers, instruction, (data ?? []).map((row) => ({
    key: String(row.key), value: row.value, unit: row.unit ?? null, provenance: String(row.provenance), source: row.source ?? null,
  })));
  if (rows.length) await supabase.from("project_specs").upsert(rows.map((row) => ({ ...row, user_id: userId, project_id: projectId })), { onConflict: "project_id,key", ignoreDuplicates: true });
}

export async function saveVisionSession(id: string, input: unknown, updatedAt: string) {
  const { user, supabase } = await ownedSession(id);
  const parsed = visionInput.safeParse(input);
  if (!parsed.success || !z.iso.datetime({ offset: true }).safeParse(updatedAt).success) {
    return { ok: false as const, message: "The Vision session contains invalid data." };
  }
  const d = parsed.data;
  const { data, error } = await supabase.from("vision_sessions").update({
    title: d.title, project_id: d.projectId, instruction: d.instruction,
    stage: d.stage, task_mode: d.mode, depth: d.depth, state: d.state,
  }).eq("id", id).eq("user_id", user.id).eq("updated_at", updatedAt).select("updated_at").maybeSingle();
  if (error) return { ok: false as const, message: "Could not save this session. Your browser draft is still available." };
  if (!data) return { ok: false as const, message: "This session changed in another tab. Reload to review the saved version." };
  if (d.projectId && d.state.analysis && d.state.answers && Object.keys(d.state.answers).length) {
    await keepAnswersInProject(supabase, user.id, d.projectId, d.state.analysis, d.state.answers, d.instruction);
  }
  return { ok: true as const, updatedAt: data.updated_at as string };
}

export async function registerVisionAsset(id: string, input: unknown): Promise<VisionAsset | null> {
  const { user, supabase } = await ownedSession(id);
  const parsed = assetInput.safeParse(input);
  if (!parsed.success) return null;
  const d = parsed.data;
  const folder = `${user.id}/vision/${id}`;
  const extension = ALLOWED_UPLOADS[d.mime].ext;
  if (d.width * d.height > 40_000_000 || !d.path.startsWith(`${folder}/`)) return null;
  const objectName = d.path.slice(folder.length + 1);
  if (!objectName.startsWith(`${d.role}-`) || !objectName.endsWith(`.${extension}`)) return null;
  if (!z.uuid().safeParse(objectName.slice(d.role.length + 1, -extension.length - 1)).success) return null;
  const bucket = supabase.storage.from(BUCKET);
  const fields = "id,role,storage_path,name,mime,size_bytes,width,height";
  const saved = await supabase.from("vision_assets").select(fields).eq("session_id", id).eq("storage_path", d.path).maybeSingle();
  if (saved.error) throw new Error("Could not verify the upload.");
  if (saved.data) return { ...saved.data, url: await signedUrl(supabase, d.path) } as VisionAsset;
  const { data: object } = await bucket.info(d.path);
  if (!object || object.size !== d.size || object.contentType !== d.mime) return null;
  const { count, error: countError } = await supabase.from("vision_assets")
    .select("id", { head: true, count: "exact" }).eq("session_id", id).eq("role", d.role);
  if (countError || (count ?? 0) >= (d.role === "source" ? MAX_SOURCES : 24)) return null;
  const { data, error } = await supabase.from("vision_assets").insert({
    user_id: user.id, session_id: id, role: d.role, storage_path: d.path, name: d.name,
    mime: d.mime, size_bytes: d.size, width: d.width, height: d.height,
  }).select(fields).single();
  if (error || !data) throw new Error("Could not register the upload.");
  await supabase.rpc("refresh_storage_usage");
  return { ...data, url: await signedUrl(supabase, d.path) } as VisionAsset;
}

export async function removeVisionAsset(id: string, assetId: string) {
  const { user, supabase } = await ownedSession(id);
  if (!z.uuid().safeParse(assetId).success) return false;
  const target = supabase.from("vision_assets");
  const { data } = await target.select("storage_path").eq("id", assetId).eq("session_id", id).maybeSingle();
  if (!data || !data.storage_path.startsWith(`${user.id}/vision/${id}/`)) return false;
  const { error: removal } = await supabase.storage.from(BUCKET).remove([data.storage_path]);
  if (removal) return false;
  const { error } = await target.delete().eq("id", assetId).eq("session_id", id);
  if (!error) await supabase.rpc("refresh_storage_usage");
  return !error;
}

export async function saveVisionVersion(id: string, input: unknown) {
  const { user, supabase } = await ownedSession(id);
  const parsed = versionInput.safeParse(input);
  if (!parsed.success || parsed.data.missing.length) return null;
  const { target, label, concise, detailed, constraints, negative, edited } = parsed.data;
  const { data, error } = await supabase.from("vision_prompt_versions").insert({
    user_id: user.id, session_id: id, target, label: label || null, concise,
    detailed, constraints_text: constraints, negative, edited,
  }).select("id,target,label,concise,detailed,constraints_text,negative,edited,created_at").single();
  return error ? null : data as VisionVersion;
}

export async function saveVisionReport(id: string, assetId: string, input: unknown) {
  const { user, supabase } = await ownedSession(id);
  const parsed = VerificationReport.safeParse(input);
  if (!parsed.success || !z.uuid().safeParse(assetId).success) return false;
  const { data } = await supabase.from("vision_assets").select("id").eq("id", assetId)
    .eq("session_id", id).eq("role", "render").maybeSingle();
  if (!data) return false;
  const { error } = await supabase.from("vision_verifications").insert({
    user_id: user.id, session_id: id, render_asset_id: assetId, report: parsed.data,
  });
  return !error;
}

export async function deleteVisionSession(id: string) {
  const { user, supabase } = await ownedSession(id);
  const prefix = `${user.id}/vision/${id}`;
  try {
    await removeObjects(supabase, await listAllObjects(supabase, prefix));
  } catch {
    return false;
  }
  const { error } = await supabase.from("vision_sessions").delete().eq("id", id).eq("user_id", user.id);
  if (error) return false;
  await supabase.rpc("refresh_storage_usage");
  revalidatePath("/app/vision");
  redirect("/app/vision");
}
