"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/misc";
import type { Geometry } from "@/lib/vision/schemas";
import { listProjectModelRevisions, restoreProjectModelRevision } from "./actions";

type Revision = { id: string; label: string; savedAt: string };

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/**
 * Earlier saved versions of the project's reviewed model. Restoring one is an ordinary guarded save on the server:
 * confirmed architecture the current model holds is listed and needs the user's agreement, and the model being
 * replaced is kept as a revision, so a restore can itself be undone.
 */
export function RevisionHistory({ projectId, current, onRestore }: {
  projectId: string;
  current: { updatedAt: string };
  onRestore(geometry: Geometry, updatedAt: string): void;
}) {
  const [revisions, setRevisions] = useState<Revision[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function load() {
    setBusy(true);
    setMessage("");
    try {
      setRevisions(await listProjectModelRevisions(projectId));
    } catch {
      setMessage("The earlier versions could not be loaded.");
    } finally {
      setBusy(false);
    }
  }

  async function restore(revision: Revision) {
    if (!window.confirm(`Restore the reviewed model saved ${when(revision.savedAt)}? The current model is kept as an earlier version.`)) return;
    setBusy(true);
    setMessage("");
    try {
      let result = await restoreProjectModelRevision(revision.id, current.updatedAt);
      if (!result.ok && result.lost?.length) {
        if (!window.confirm(`This restores a model without confirmed architecture the current one holds (${result.lost.join(", ")}). Remove it?`)) {
          setMessage("Nothing was restored.");
          return;
        }
        result = await restoreProjectModelRevision(revision.id, current.updatedAt, result.lost);
      }
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      onRestore(result.geometry, result.updatedAt);
      setRevisions(await listProjectModelRevisions(projectId));
      setMessage("Restored. The restored model is now the reviewed model for this project.");
    } catch {
      setMessage("The earlier version could not be restored. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="revision-history" className="grid gap-3 rounded-lg border border-line bg-raised p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="revision-history" className="text-sm font-medium text-ink">Earlier versions</h3>
        {revisions === null ? (
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => void load()}>Show earlier versions</Button>
        ) : (
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => void load()}>Refresh</Button>
        )}
      </div>
      {message ? <Notice>{message}</Notice> : null}
      {revisions === null ? null : revisions.length === 0 ? (
        <p className="text-xs text-ink-muted">No earlier versions yet. A version is kept each time the reviewed model is replaced.</p>
      ) : (
        <ol className="grid gap-2">
          {revisions.map((revision) => (
            <li key={revision.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-ink">{revision.label} · {when(revision.savedAt)}</span>
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void restore(revision)}>Restore this version</Button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
