"use client";

import { useState } from "react";
import { MessageSquareText, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Badge, EmptyState, Notice, Panel, PanelHeader } from "@/components/ui/misc";
import type { ProjectFeedback } from "@/types/db";
import { createFeedback, deleteFeedback, updateFeedback } from "../actions";
import { toIso } from "../helpers";
import { ConfirmButton, PriorityBadge } from "./bits";
import { Dialog } from "./dialog";
import { useRun } from "./use-run";

const statuses = { open: "Open", in_progress: "In progress", resolved: "Resolved" } as const;
const dateLabel = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function FeedbackPanel({ projectId, feedback }: { projectId: string; feedback: ProjectFeedback[] }) {
  const [editing, setEditing] = useState<ProjectFeedback | "new" | null>(null);
  const [filter, setFilter] = useState<"all" | ProjectFeedback["status"]>("all");
  const [error, setError] = useState("");
  const selected = editing === "new" ? null : editing;
  const { run, pending } = useRun();
  const records = filter === "all" ? feedback : feedback.filter((item) => item.status === filter);
  const close = () => { setEditing(null); setError(""); };

  return (
    <Panel>
      <PanelHeader title="Faculty corrections" action={
        <Button variant="primary" size="sm" disabled={pending} onClick={() => setEditing("new")}>
          <Plus aria-hidden />Record feedback
        </Button>
      } />
      {feedback.length > 0 && (
        <div className="flex items-center justify-between gap-4 border-b border-line px-4 py-3">
          <Field label="Status" className="min-w-36">
            {(id) => <Select id={id} value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}>
              <option value="all">All statuses</option>
              {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Select>}
          </Field>
          <p role="status" className="num self-end pb-2 text-xs text-ink-muted">{records.length} {records.length === 1 ? "correction" : "corrections"}</p>
        </div>
      )}
      {records.length ? (
        <ul className="divide-y divide-line">
          {records.map((record) => {
            const day = record.feedback_date.slice(0, 10);
            const date = new Date(day);
            return (
            <li key={record.id} className="grid gap-4 p-4 md:grid-cols-[minmax(0,1fr)_auto]">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {Number.isNaN(date.getTime()) ? <span className="text-xs text-ink-muted">Date unavailable</span> : (
                    <time dateTime={day} className="num text-xs text-ink-muted">{dateLabel.format(date)}</time>
                  )}
                  <Badge tone={record.status === "resolved" ? "accent" : record.status === "in_progress" ? "warn" : "neutral"}>{statuses[record.status]}</Badge>
                  <PriorityBadge priority={record.priority} />
                </div>
                <h3 className="mt-2 break-words text-sm font-semibold text-ink">{record.related_to || "Project review"}</h3>
                {record.given_by && <p className="mt-0.5 break-words text-xs text-ink-muted">{record.given_by}</p>}
                <p className="mt-2 max-w-[74ch] whitespace-pre-wrap break-words text-sm text-ink-muted">{record.feedback}</p>
                {record.required_correction && (
                  <div className="mt-3 max-w-[74ch] border-l-2 border-accent/40 pl-3">
                    <p className="text-xs font-semibold text-ink">Required correction</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{record.required_correction}</p>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-start gap-1">
                <Button size="sm" disabled={pending} onClick={() => {
                  const wasResolved = record.status === "resolved";
                  run(() => updateFeedback(record.id, projectId, { status: wasResolved ? "open" : "resolved" }),
                    { ok: wasResolved ? "Correction reopened" : "Correction resolved" });
                }}>{record.status === "resolved" ? "Reopen" : "Mark resolved"}</Button>
                <Button size="sm" variant="ghost" disabled={pending} onClick={() => setEditing(record)}>Edit</Button>
                <ConfirmButton label="Delete" confirmLabel="Delete correction" disabled={pending}
                  onConfirm={() => run(() => deleteFeedback(record.id, projectId), { ok: "Correction deleted" })} />
              </div>
            </li>
            );
          })}
        </ul>
      ) : <EmptyState icon={<MessageSquareText />} title={feedback.length ? "No corrections match this status" : "No faculty feedback yet"}
        body={feedback.length ? "Select another status to see other corrections." : "Record a studio review and track the changes it calls for."} />}

      <Dialog open={editing !== null} onClose={close} title={selected ? "Edit correction" : "Record faculty feedback"}>
        <form className="grid gap-3" onSubmit={(event) => {
          event.preventDefault();
          setError("");
          const fields = new FormData(event.currentTarget);
          const data = Object.fromEntries(fields);
          run(() => selected ? updateFeedback(selected.id, projectId, data) : createFeedback(projectId, data),
            { ok: selected ? "Correction updated" : "Feedback recorded", onOk: close, onError: setError });
        }}>
          {error && <Notice tone="danger">{error}</Notice>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Review date">{(id) => <Input id={id} type="date" name="feedback_date" defaultValue={selected?.feedback_date.slice(0, 10) ?? toIso(new Date())} required />}</Field>
            <Field label="Faculty or reviewer">{(id) => <Input id={id} name="given_by" maxLength={120} defaultValue={selected?.given_by ?? ""} />}</Field>
          </div>
          <Field label="Related drawing or project">{(id) => <Input id={id} name="related_to" maxLength={200} defaultValue={selected?.related_to ?? ""} placeholder="For example, ground-floor plan" />}</Field>
          <Field label="Feedback">{(id) => <Textarea id={id} name="feedback" maxLength={4000} defaultValue={selected?.feedback} required />}</Field>
          <Field label="Required correction">{(id) => <Textarea id={id} name="required_correction" maxLength={4000} defaultValue={selected?.required_correction ?? ""} />}</Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Priority">{(id) => <Select id={id} name="priority" defaultValue={selected?.priority ?? "normal"}>
              <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option>
            </Select>}</Field>
            <Field label="Status">{(id) => <Select id={id} name="status" defaultValue={selected?.status ?? "open"}>
              {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Select>}</Field>
          </div>
          <Button className="justify-self-start" variant="primary" type="submit" disabled={pending}>
            {pending ? "Saving…" : selected ? "Save correction" : "Record feedback"}
          </Button>
        </form>
      </Dialog>
    </Panel>
  );
}
