"use client";

import { useState } from "react";
import Image from "next/image";
import { ArrowUpRight, Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Badge, EmptyState, Panel, PanelHeader } from "@/components/ui/misc";
import { checkFile } from "@/lib/security/file-signature";
import { BUCKET, signedUrl, storagePaths, uploadObject } from "@/lib/storage";
import { supabaseBrowser } from "@/lib/supabase/client";
import { formatBytes, formatDate, safeFileName } from "@/lib/utils";
import type { ProjectFile } from "@/types/db";
import { deleteFile, registerFile, renameFile } from "../actions";
import { ConfirmButton } from "./bits";
import { Dialog } from "./dialog";
import { useRun } from "./use-run";

const kinds = ["drawing", "sketch", "render", "image", "reference", "document", "other"] as const;
type LocalFile = ProjectFile & { url: string | null };

export function ProjectFilesPanel({ userId, projectId, files }: { userId: string; projectId: string; files: LocalFile[] }) {
  const { pending, run } = useRun();
  const [active, setActive] = useState<LocalFile>();
  const [preview, setPreview] = useState<{ file: LocalFile; url: string }>();
  const [filter, setFilter] = useState("");
  const shown = filter ? files.filter((item) => item.kind === filter) : files;

  return (
    <Panel>
      <PanelHeader title="Project files" />
      <div className="grid gap-4 p-4">
        <form className="grid items-end gap-3 lg:grid-cols-[minmax(0,1fr)_14rem_auto]" onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          const file = data.get("file");
          const kind = data.get("kind");
          if (!(file instanceof File)) return;
          run(async () => {
            const check = await checkFile(file);
            if (!check.ok) return { ok: false, error: check.reason };
            const client = supabaseBrowser();
            const path = storagePaths.projectFile(userId, projectId, file.name);
            await uploadObject(client, path, file, check.mime);
            const register = () => registerFile({ projectId, path, name: safeFileName(file.name).slice(0, 200), mime: check.mime, size: file.size, kind });
            const result = await register().catch(register).catch(() => ({ ok: false as const, error: "Could not register the uploaded file." }));
            if (!result.ok) await client.storage.from(BUCKET).remove([path]).catch(() => null);
            return result;
          }, { ok: "File uploaded", onOk: () => form.reset() });
        }}>
          <Field label="File" hint="Images, PDF, DOCX, text/Markdown/CSV, JSON, or 3D models.">
            {(id, hint) => <Input id={id} aria-describedby={hint} name="file" type="file" required className="pt-2" accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,text/csv,application/json,model/gltf+json,model/gltf-binary,model/obj,.md,.docx,.txt,.csv,.json,.gltf,.glb,.obj" />}
          </Field>
          <Field label="Category">{(id) => <Select id={id} name="kind" defaultValue="drawing" className="capitalize">
            {kinds.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
          </Select>}</Field>
          <Button type="submit" variant="primary" disabled={pending}><Upload aria-hidden />Upload file</Button>
        </form>
        {files.length ? <Field label="Filter by category">{(id) => <Select id={id} value={filter} onChange={(e) => setFilter(e.target.value)} className="max-w-56 capitalize">
          <option value="">All files</option>
          {kinds.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
        </Select>}</Field> : null}
      </div>
      {shown.length ? <ul className="divide-y divide-line border-t border-line">
        {shown.map((file) => <li key={file.id} className="grid gap-2 p-4 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <p className="break-words text-sm font-medium text-ink">{file.name}</p>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <Badge className="capitalize">{file.kind}</Badge> {formatBytes(file.size_bytes)} · {formatDate(file.created_at)}
            </div>
          </div>
          <div className="flex flex-wrap gap-1">
            {file.mime.startsWith("image/") ? <Button size="sm" disabled={pending} onClick={() => run(async () => {
              const url = await signedUrl(supabaseBrowser(), file.storage_path);
              return url ? { ok: true, url } : { ok: false, error: "Could not open this private preview." };
            }, { onOk: ({ url }) => setPreview({ file, url }) })}>Preview</Button> :
              <Button size="sm" disabled={pending} onClick={() => run(async () => {
                const url = await signedUrl(supabaseBrowser(), file.storage_path);
                return url ? { ok: true, url } : { ok: false, error: "Could not open this private file." };
              }, { onOk: ({ url }) => { window.open(url, "_blank", "noopener,noreferrer"); } })}>Open <ArrowUpRight aria-hidden /></Button>}
            <Button size="sm" disabled={pending} onClick={() => run(async () => {
              const safeDownload = safeFileName(file.name);
              const { data } = await supabaseBrowser().storage.from(BUCKET).createSignedUrl(file.storage_path, 60, { download: safeDownload });
              return data ? { ok: true, url: data.signedUrl } : { ok: false, error: "Could not download this private file." };
            }, { onOk: ({ url }) => {
              const link = document.createElement("a");
              link.href = url;
              link.click();
            } })}><Download aria-hidden />Download</Button>
            <Button size="sm" disabled={pending} onClick={() => setActive(file)}>Rename</Button>
            <ConfirmButton label="Delete" confirmLabel="Confirm delete" disabled={pending}
              onConfirm={() => run(() => deleteFile(file.id, projectId), { ok: "File deleted" })} />
          </div>
        </li>)}
      </ul> : <EmptyState title={filter ? "No files in this category" : "No project files"} body={filter ? undefined : "Upload drawings, sketches, notes, or references to this private project."} />}
      <Dialog title={preview?.file.name ?? "File preview"} open={Boolean(preview)} onClose={() => setPreview(undefined)}>
        {preview ? <Image src={preview.url} alt={preview.file.name} unoptimized width={700} height={500} className="max-h-[70vh] w-full object-contain" /> : null}
      </Dialog>
      <Dialog title="Rename file" open={Boolean(active)} onClose={() => setActive(undefined)}>
        {active ? <form className="grid gap-3" onSubmit={(event) => {
          event.preventDefault();
          const name = String(new FormData(event.currentTarget).get("name") ?? "");
          run(() => renameFile(active.id, projectId, name), { ok: "File renamed", onOk: () => setActive(undefined) });
        }}>
          <Field label="File name">{(id) => <Input id={id} name="name" defaultValue={active.name} required maxLength={200} autoFocus />}</Field>
          <Button type="submit" className="justify-self-start" variant="primary" disabled={pending}>Save name</Button>
        </form> : null}
      </Dialog>
    </Panel>
  );
}
