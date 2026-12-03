"use client";

import { useState } from "react";
import { Archive, ArchiveRestore, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/misc";
import type { Project } from "@/types/db";
import { deleteProject, setProjectArchived } from "../actions";
import { Dialog } from "./dialog";
import { ProjectForm } from "./project-form";
import { useRun } from "./use-run";

export function ProjectActions({ userId, project }: { userId: string; project: Project }) {
  const { pending, run } = useRun();
  const [edit, setEdit] = useState(false);
  const [del, setDel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const archived = project.status === "archived";
  return (
    <>
      <Button onClick={() => setEdit(true)}><Pencil />Edit properties</Button>
      <Button disabled={pending} onClick={() => run(() => setProjectArchived(project.id, !archived), { ok: archived ? "Project restored" : "Project archived" })}>
        {archived ? <ArchiveRestore /> : <Archive />}{archived ? "Restore" : "Archive"}
      </Button>
      <Button variant="danger" onClick={() => { setError(null); setDel(true); }}><Trash2 />Delete</Button>

      <Dialog open={edit} onClose={() => setEdit(false)} title="Edit properties" className="w-[min(46rem,calc(100vw-1.5rem))]">
        <ProjectForm userId={userId} project={project} onDone={() => setEdit(false)} />
      </Dialog>
      <Dialog open={del} onClose={() => setDel(false)} title={`Delete "${project.name}"?`}>
        <div className="flex flex-col gap-4">
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <p className="text-sm text-ink-muted">
            This permanently deletes the project with its tasks, milestones, notes, feedback, specifications and uploaded files. Attached calculator results and
            Vision sessions are kept and detached from the project. This cannot be undone. Archive the project instead if you may need it later.
          </p>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setDel(false)}>Cancel</Button>
            <Button variant="danger" disabled={pending} onClick={() => run(() => deleteProject(project.id), { onError: setError })}>{pending ? "Deleting..." : "Delete permanently"}</Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
