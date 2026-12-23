"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/misc";
import { checkFile } from "@/lib/security/file-signature";
import { storagePaths, uploadObject, removeObjects } from "@/lib/storage";
import { supabaseBrowser } from "@/lib/supabase/client";
import { PROJECT_STATUSES, type Project } from "@/types/db";
import { createProject, setProjectCover, updateProject } from "../actions";
import { STARTER_STAGE_NAMES } from "../helpers";
import { STATUS_LABEL } from "./bits";
import { useRun } from "./use-run";

type Props = { userId: string; project?: Project; defaultStarter?: boolean; onDone?: () => void };

export function ProjectForm({ userId, project, defaultStarter, onDone }: Props) {
  const router = useRouter();
  const { pending, run } = useRun();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [props, setProps] = useState(Object.entries(project?.custom_properties ?? {}).map(([key, value]) => ({ key, value })));
  const [starter, setStarter] = useState<string[]>(defaultStarter ? STARTER_STAGE_NAMES : []);
  const [showStages, setShowStages] = useState(false);
  const [cover, setCover] = useState<File | null>(null);
  const working = pending || busy;

  async function uploadCover(projectId: string) {
    if (!cover) return null;
    const check = await checkFile(cover);
    if (!check.ok || !check.mime.startsWith("image/")) throw new Error(check.ok ? "The cover must be an image." : check.reason);
    const sb = supabaseBrowser();
    const path = storagePaths.projectFile(userId, projectId, cover.name);
    await uploadObject(sb, path, cover, check.mime);
    const r = await setProjectCover(projectId, path);
    if (!r.ok) {
      await removeObjects(sb, [path]);
      throw new Error(r.error);
    }
    if (project?.cover_path) await removeObjects(sb, [project.cover_path]);
    void sb.rpc("refresh_storage_usage");
    return path;
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? "");
    const input = {
      name: get("name"), description: get("description"), typology: get("typology"), location: get("location"),
      semester: get("semester"), subject: get("subject"), concept: get("concept"), site_area_m2: get("site_area_m2"),
      start_date: get("start_date"), submission_date: get("submission_date"), status: get("status"),
      custom_properties: props, ...(project ? {} : { starterStages: starter }),
    };
    run(
      async () => {
        const r = project
          ? await updateProject(project.id, input).then((result) => result.ok ? { ...result, id: project.id, warning: undefined } : result)
          : await createProject(input);
        if (!r.ok) return r;
        const pid = r.id;
        setBusy(true);
        let warning: string | undefined;
        try {
          await uploadCover(pid);
        } catch (err) {
          warning = `Saved, but the cover was not uploaded: ${err instanceof Error ? err.message : "upload failed"}`;
        } finally {
          setBusy(false);
        }
        return warning ? { ...r, warning } : r;
      },
      {
        ok: project ? "Project saved" : "Project created",
        onError: setError,
        onOk: (r) => {
          const warning = r.warning;
          if (warning) toast.warning(warning);
          if (project) {
            onDone?.();
            router.refresh();
          } else router.push(`/app/projects/${r.id}`);
        },
      },
    );
  }

  const d = project;
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Field label="Name">{(id) => <Input id={id} name="name" required maxLength={160} defaultValue={d?.name} autoFocus />}</Field>
      <Field label="Description">{(id) => <Textarea id={id} name="description" maxLength={4000} defaultValue={d?.description ?? ""} className="min-h-20" />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Typology">{(id) => <Input id={id} name="typology" maxLength={120} defaultValue={d?.typology ?? ""} placeholder="Library, housing, museum" />}</Field>
        <Field label="Location">{(id) => <Input id={id} name="location" maxLength={200} defaultValue={d?.location ?? ""} />}</Field>
        <Field label="Semester">{(id) => <Input id={id} name="semester" maxLength={40} defaultValue={d?.semester ?? ""} placeholder="e.g. 7" />}</Field>
        <Field label="Subject">{(id) => <Input id={id} name="subject" maxLength={120} defaultValue={d?.subject ?? ""} placeholder="e.g. Architectural Design VII" />}</Field>
        <Field label="Site area (m²)">{(id) => <Input id={id} name="site_area_m2" type="number" min={0} step="any" inputMode="decimal" defaultValue={d?.site_area_m2 ?? ""} />}</Field>
        <Field label="Status">
          {(id) => (
            <Select id={id} name="status" defaultValue={d?.status ?? "active"}>
              {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Start date">{(id) => <Input id={id} name="start_date" type="date" defaultValue={d?.start_date ?? ""} />}</Field>
        <Field label="Submission date">{(id) => <Input id={id} name="submission_date" type="date" defaultValue={d?.submission_date ?? ""} />}</Field>
      </div>
      <Field label="Design concept">{(id) => <Textarea id={id} name="concept" maxLength={4000} defaultValue={d?.concept ?? ""} className="min-h-20" />}</Field>
      <Field label="Cover image" hint="PNG, JPEG or WebP." error={null}>
        {(id, describedBy) => (
          <input id={id} aria-describedby={describedBy} type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setCover(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-ink-muted file:mr-3 file:h-10 file:rounded-md file:border file:border-line file:bg-raised file:px-3 file:text-sm file:font-medium file:text-ink" />
        )}
      </Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[13px] font-medium text-ink">Custom properties</legend>
        {props.map((p, i) => (
          <div key={i} className="flex gap-2">
            <Input aria-label="Property name" placeholder="Name" value={p.key} maxLength={60} onChange={(e) => setProps(props.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))} />
            <Input aria-label="Property value" placeholder="Value" value={p.value} maxLength={300} onChange={(e) => setProps(props.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
            <Button variant="ghost" size="icon" aria-label="Remove property" onClick={() => setProps(props.filter((_, j) => j !== i))}><X /></Button>
          </div>
        ))}
        <div><Button size="sm" onClick={() => setProps([...props, { key: "", value: "" }])} disabled={props.length >= 30}><Plus />Add property</Button></div>
      </fieldset>

      {!project ? (
        <fieldset className="rounded-md border border-line p-3">
          <label className="flex min-h-10 items-center gap-2 text-sm font-medium text-ink">
            <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={starter.length > 0}
              onChange={(e) => { setStarter(e.target.checked ? STARTER_STAGE_NAMES : []); setShowStages(e.target.checked); }} />
            Add starter workflow
          </label>
          <p className="text-xs text-ink-muted">Adds editable tasks grouped by design stage. Choose the stages you need.</p>
          {starter.length > 0 || showStages ? (
            <div className="mt-2 grid gap-x-4 sm:grid-cols-2">
              {STARTER_STAGE_NAMES.map((s) => (
                <label key={s} className="flex min-h-10 items-center gap-2 text-sm text-ink">
                  <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={starter.includes(s)}
                    onChange={(e) => setStarter(e.target.checked ? [...starter, s] : starter.filter((x) => x !== s))} />
                  {s}
                </label>
              ))}
            </div>
          ) : null}
        </fieldset>
      ) : null}

      <div className="flex justify-end gap-2">
        {onDone ? <Button onClick={onDone} disabled={working}>Cancel</Button> : null}
        <Button type="submit" variant="primary" disabled={working}>{working ? "Saving..." : project ? "Save changes" : "Create project"}</Button>
      </div>
    </form>
  );
}
