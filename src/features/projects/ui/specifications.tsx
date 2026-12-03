"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Badge, EmptyState, Notice, Panel, PanelHeader } from "@/components/ui/misc";
import type { ProjectSpec } from "@/types/db";
import { confirmSpec, deleteSpec, saveSpec, setSpecProtected } from "../actions";
import { Dialog } from "./dialog";
import { useRun } from "./use-run";

const provenanceLabels = { confirmed: "Confirmed", extracted: "From drawing", inferred: "AI-inferred", suggested: "Suggested", unknown: "Unknown" };
const formatValue = (value: unknown) => typeof value === "string" ? value : JSON.stringify(value);

export function SpecificationsPanel({ projectId, specs }: { projectId: string; specs: ProjectSpec[] }) {
  const [editing, setEditing] = useState<ProjectSpec | "new" | null>(null);
  const [error, setError] = useState("");
  const { pending, run } = useRun();
  const selected = editing === "new" ? null : editing;
  return (
    <Panel>
      <PanelHeader title="Design specifications" action={<Button variant="primary" size="sm" onClick={() => setEditing("new")}><Plus aria-hidden />Add specification</Button>} />
      {specs.length ? (
        <ul className="divide-y divide-line">
          {specs.map((spec) => <li key={spec.id} className="grid gap-2 p-4 md:grid-cols-[minmax(0,1fr)_auto]">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="break-words text-sm font-medium text-ink">{spec.label}</h3>
                <Badge tone={spec.provenance === "confirmed" ? "accent" : "neutral"}>{provenanceLabels[spec.provenance]}</Badge>
                {spec.protected ? <Badge tone="clay">Protected</Badge> : null}
              </div>
              <p className="num mt-1 break-words text-sm text-ink">{formatValue(spec.value)} {spec.unit}</p>
              <p className="mt-1 break-words text-xs text-ink-muted">{[spec.category, spec.source].filter(Boolean).join(" · ")}</p>
            </div>
            <div className="flex flex-wrap gap-1">
              {spec.provenance !== "confirmed" ? <Button size="sm" disabled={pending} onClick={() => run(() => confirmSpec(spec.id, projectId), { ok: "Specification confirmed" })}>Confirm</Button> : null}
              <Button size="sm" disabled={pending} onClick={() => run(() => setSpecProtected(spec.id, projectId, !spec.protected))}>{spec.protected ? "Remove protection" : "Protect"}</Button>
              <Button size="sm" disabled={pending || spec.protected} onClick={() => setEditing(spec)}>Edit</Button>
              <Button variant="danger" size="sm" disabled={pending || spec.protected} onClick={() => {
                if (window.confirm(`Delete “${spec.label}” from this project?`)) run(() => deleteSpec(spec.id, projectId), { ok: "Specification deleted" });
              }}>Delete</Button>
            </div>
          </li>)}
        </ul>
      ) : <EmptyState title="No specifications recorded" body="Record dimensions, materials, and protected design choices here. Vision can reuse confirmed facts in linked sessions." />}
      <div className="border-t border-line p-4">
        <Button asChild size="sm"><Link href={`/app/vision?project=${projectId}`}>Start a linked Vision session</Link></Button>
      </div>
      <Dialog open={editing !== null} onClose={() => { setEditing(null); setError(""); }} title={selected ? "Edit specification" : "Add specification"}>
        <form className="grid gap-3" onSubmit={(event) => {
          event.preventDefault();
          setError("");
          const data = new FormData(event.currentTarget);
          const value = (key: string) => String(data.get(key) ?? "");
          run(() => saveSpec({
            projectId, id: selected?.id, label: value("label"), category: value("category"), value: value("value"),
            unit: value("unit"), source: value("source"), provenance: selected?.provenance ?? value("provenance"), protected: data.has("protected"),
          }), { ok: "Specification saved", onOk: () => setEditing(null), onError: setError });
        }}>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Field label="Label">{(id) => <Input id={id} name="label" defaultValue={selected?.label} required maxLength={120} autoFocus />}</Field>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Category">{(id) => <Input id={id} name="category" defaultValue={selected?.category ?? "Geometry"} required maxLength={40} />}</Field>
            <Field label="Unit (optional)">{(id) => <Input id={id} name="unit" defaultValue={selected?.unit ?? ""} maxLength={20} />}</Field>
          </div>
          <Field label="Value">{(id) => <Textarea id={id} name="value" defaultValue={selected ? formatValue(selected.value) : ""} required maxLength={2000} />}</Field>
          <Field label="Source (optional)">{(id) => <Input id={id} name="source" defaultValue={selected?.source ?? ""} maxLength={300} />}</Field>
          {!selected ? <Field label="Provenance">{(id) => <Select id={id} name="provenance" defaultValue="confirmed">
            {Object.entries(provenanceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>}</Field> : null}
          <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" name="protected" defaultChecked={selected?.protected} />Protect against changes</label>
          <Button className="justify-self-start" variant="primary" type="submit" disabled={pending}>Save specification</Button>
        </form>
      </Dialog>
    </Panel>
  );
}
