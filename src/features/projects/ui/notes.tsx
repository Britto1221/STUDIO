"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { History, NotebookPen, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { EmptyState, Notice, Panel, PanelHeader } from "@/components/ui/misc";
import { supabaseBrowser } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { ProjectNote } from "@/types/db";
import { createNote, deleteNote, saveNote } from "../actions";
import { ConfirmButton } from "./bits";
import { Dialog } from "./dialog";
import { useRun } from "./use-run";

type Note = Pick<ProjectNote, "id" | "title" | "body" | "updated_at">;
type Draft = Pick<Note, "title" | "body">;
type Revision = { id: string; title: string; body: string; saved_at: string };

const revisionPageSize = 20;
const dateLabel = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export function NotesPanel({ projectId, initialNotes }: { projectId: string; initialNotes: Note[] }) {
  const [notes, setNotes] = useState(initialNotes);
  const [selectedId, setSelectedId] = useState(initialNotes[0]?.id ?? null);
  const [locked, setLocked] = useState(false);
  const { run, pending } = useRun();
  const current = notes.find((note) => note.id === selectedId);
  const onSaved = useCallback((note: Note) => {
    setNotes((previous) => [note, ...previous.filter((item) => item.id !== note.id)]);
  }, []);

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(15rem,0.32fr)_minmax(0,1fr)]">
      <Panel>
        <PanelHeader title="Project notes" action={
          <Button variant="primary" size="sm" disabled={locked || pending} onClick={() => run(() => createNote(projectId), {
            onOk: ({ note }) => { onSaved(note); setSelectedId(note.id); },
          })}><Plus aria-hidden />New note</Button>
        } />
        {notes.length ? (
          <ul className="divide-y divide-line">
            {notes.map((note) => (
              <li key={note.id}>
                <button type="button" aria-current={note.id === selectedId ? "true" : undefined}
                  disabled={locked && note.id !== selectedId}
                  onClick={() => setSelectedId(note.id)}
                  className={cn("w-full border-l-2 px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent disabled:opacity-60",
                    note.id === selectedId ? "border-accent bg-accent-soft" : "border-transparent hover:bg-surface")}>
                  <span className="line-clamp-2 block break-words text-sm font-medium text-ink">{note.title}</span>
                  <time dateTime={note.updated_at} className="num mt-0.5 block text-xs text-ink-muted">{dateLabel.format(new Date(note.updated_at))}</time>
                </button>
              </li>
            ))}
          </ul>
        ) : <EmptyState icon={<NotebookPen />} title="No notes yet" body="Write down study observations, ideas, and decisions for this project." />}
      </Panel>
      {current && <NoteEditor key={current.id} note={current} onSaved={onSaved} lockSelection={setLocked}
        pendingDelete={pending}
        onDelete={() => run(() => deleteNote(current.id), {
          ok: "Note deleted",
          onOk: () => {
            const remaining = notes.filter((note) => note.id !== current.id);
            setNotes(remaining);
            setSelectedId(remaining[0]?.id ?? null);
          },
        })} />}
    </div>
  );
}

function NoteEditor({ note, onSaved, lockSelection, pendingDelete, onDelete }: {
  note: Note;
  onSaved: (note: Note) => void;
  lockSelection: (locked: boolean) => void;
  pendingDelete: boolean;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState<Draft>({ title: note.title, body: note.body });
  const [saved, setSaved] = useState(note);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const dirty = draft.title.trim() !== saved.title || draft.body !== saved.body;
  const validTitle = Boolean(draft.title.trim());

  const persist = useCallback(async (next: Draft) => {
    const title = next.title.trim();
    if (!title || inFlight.current) return false;
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      const result = await saveNote(note.id, { title, body: next.body }, saved.updated_at);
      if (!result.ok) {
        setError(result.error);
        return false;
      }
      const snapshot = { id: note.id, title, body: next.body, updated_at: result.updated_at };
      setSaved(snapshot);
      onSaved(snapshot);
      return true;
    } catch {
      setError("The note could not be saved. Check your connection and try again.");
      return false;
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }, [note.id, onSaved, saved.updated_at]);

  useEffect(() => {
    lockSelection(dirty || saving);
  }, [dirty, saving, lockSelection]);

  useEffect(() => {
    if (!dirty || !validTitle || saving || error) return;
    const timer = window.setTimeout(() => { void persist(draft); }, 700);
    return () => window.clearTimeout(timer);
  }, [dirty, draft, error, persist, saving, validTitle]);

  useEffect(() => {
    if (!dirty) return;
    const protect = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [dirty]);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<Revision[]>([]);
  const [historyPending, setHistoryPending] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [moreHistory, setMoreHistory] = useState(false);

  async function loadHistory(offset = 0) {
    setHistoryPending(true);
    setHistoryError("");
    try {
      const { data, error } = await supabaseBrowser().from("project_note_revisions")
        .select("id,title,body,saved_at").eq("note_id", note.id)
        .order("created_at", { ascending: false }).order("id", { ascending: false })
        .range(offset, offset + revisionPageSize - 1);
      if (error) throw error;
      setHistory((previous) => offset ? [...previous, ...data] : data);
      setMoreHistory(data.length === revisionPageSize);
    } catch {
      setHistoryError("Could not load previous versions. Try again.");
    } finally {
      setHistoryPending(false);
    }
  }

  return (
    <Panel>
      <PanelHeader title="Edit note" action={
        <Button size="sm" variant="ghost" disabled={dirty || saving || pendingDelete} onClick={() => {
          setHistoryOpen(true);
          void loadHistory();
        }}><History aria-hidden />History</Button>
      } />
      <form className="grid gap-4 p-4" onSubmit={(event) => { event.preventDefault(); if (dirty) void persist(draft); }}>
        {error && <Notice tone="danger">{error}</Notice>}
        <Field label="Title" error={validTitle ? null : "A note needs a title"}>
          {(id, describedBy) => <Input id={id} aria-describedby={describedBy} aria-invalid={!validTitle} maxLength={200} required
            value={draft.title} disabled={pendingDelete} onChange={(event) => {
              setDraft((previous) => ({ ...previous, title: event.target.value })); setError("");
            }} />}
        </Field>
        <Field label="Note">
          {(id) => <Textarea id={id} className="min-h-[18rem] resize-y" value={draft.body} maxLength={20000} disabled={pendingDelete}
            onChange={(event) => { setDraft((previous) => ({ ...previous, body: event.target.value })); setError(""); }} />}
        </Field>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="text-xs text-ink-muted">
            {saving ? "Saving note…" : dirty ? "Unsaved changes" : "All changes saved"}
          </p>
          <div className="flex flex-wrap items-center gap-1">
            {error && dirty && <Button type="button" variant="ghost" size="sm" onClick={() => {
              setDraft({ title: saved.title, body: saved.body }); setError("");
            }}>Discard unsaved edits</Button>}
            <ConfirmButton label="Delete note" confirmLabel="Delete note and history" disabled={dirty || saving || pendingDelete}
              onConfirm={onDelete} />
            <Button type="submit" variant="primary" size="sm" disabled={!dirty || !validTitle || saving || pendingDelete}>Save note</Button>
          </div>
        </div>
      </form>

      <Dialog open={historyOpen} onClose={() => setHistoryOpen(false)} title="Note history">
        {historyPending && <p role="status" className="text-sm text-ink-muted">Loading previous versions…</p>}
        {historyError && <Notice tone="danger">{historyError}</Notice>}
        {error && <Notice tone="danger">{error}</Notice>}
        {!history.length && !historyPending && !historyError && <p className="text-sm text-ink-muted">Earlier saved versions will appear here.</p>}
        <div className="divide-y divide-line">
          {history.map((version) => (
            <details key={version.id} className="py-3">
              <summary className="min-h-8 cursor-pointer break-words text-sm font-medium text-ink">
                {version.title} <time dateTime={version.saved_at} className="num text-xs font-normal text-ink-muted">{dateLabel.format(new Date(version.saved_at))}</time>
              </summary>
              {version.body && <p className="mb-3 max-h-56 overflow-auto whitespace-pre-wrap break-words text-sm text-ink-muted">{version.body}</p>}
              <Button size="sm" disabled={saving || pendingDelete} onClick={() => {
                const restored = { title: version.title, body: version.body };
                void persist(restored).then((ok) => {
                  if (!ok) return;
                  setDraft(restored);
                  setHistoryOpen(false);
                });
              }}>Restore this version</Button>
            </details>
          ))}
        </div>
        {!historyPending && (moreHistory || historyError) && <Button size="sm" variant="ghost" onClick={() => {
          void loadHistory(historyError ? 0 : history.length);
        }}>{historyError ? "Retry history" : "Load older versions"}</Button>}
      </Dialog>
    </Panel>
  );
}
