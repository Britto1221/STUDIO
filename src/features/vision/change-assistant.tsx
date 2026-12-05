"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/misc";
import { applyOperations, interpretRequest, type ModelOperation, type OperationResult, type OperationPlan } from "@/lib/model/operations";
import type { Geometry } from "@/lib/vision/schemas";
import { AAT_ATTRIBUTION, aatFor, conceptsForForm } from "@/lib/architecture/knowledge";
import { visionRequest } from "./browser";

type Preview = {
  request: string;
  plan: OperationPlan;
  operations: ModelOperation[];
  result: OperationResult;
  selection: string[];
  point?: PickedPoint;
};

export type PickedPoint = { elementId: string; coordinates: [number, number, number] };

/** What a change can be limited to: storeys, rooms, curves, stairs, pergolas and forms, by name. */
function selectable(model: Geometry, selection: string[]) {
  const curves = [...new Set(model.walls.flatMap((wall) => (wall.curveId ? [wall.curveId] : [])))];
  const chosen = new Set(selection);
  return [
    ...(model.levels ?? []).map((level) => ({ id: level.id, label: `Storey · ${level.name}` })),
    ...(model.rooms ?? []).map((room) => ({ id: room.id, label: `Room · ${room.label}${(model.levels?.length ?? 0) > 1 ? ` (${model.levels!.find((level) => level.id === room.levelId)?.name ?? room.levelId})` : ""}` })),
    ...curves.map((id) => ({ id, label: `Curve · ${id.replace(/.curve$/, "").replace(/[._-]/g, " ")}` })),
    ...(model.stairs ?? []).map((stair) => ({ id: stair.id, label: `Stair · ${stair.label}` })),
    ...(model.pergolas ?? []).map((item) => ({ id: item.id, label: `Pergola · ${item.label}` })),
    ...(model.forms ?? []).map((form) => ({ id: form.id, label: `Form · ${form.label}` })),
    ...(model.assemblies ?? []).map(({ id, label }) => ({ id, label: `Assembly · ${label}` })),
    ...(model.slabs ?? []).map(({ id, label, role }) => ({ id, label: `${role === "roof" ? "Roof" : "Slab"} · ${label}` })),
    ...(model.columns ?? []).map(({ id }) => ({ id, label: `Column · ${id}` })),
    ...model.walls.map(({ id }) => ({ id, label: `Wall · ${id}` })),
    ...model.openings.map(({ id, kind }) => ({ id, label: `${kind[0].toUpperCase()}${kind.slice(1)} · ${id}` })),
  ].sort((a, b) => Number(chosen.has(b.id)) - Number(chosen.has(a.id))).slice(0, 200);
}

/**
 * Plain-language changes to the reviewed model. The model proposes operations; they are validated, previewed here,
 * and applied only as one atomic change. A change to confirmed architecture needs its own tick, and the server
 * already refused any acknowledgement the model wrote.
 */
export function ChangeAssistant({ sessionId, model, onApply, selection, pickedPoint, onSelectionChange }: {
  sessionId: string;
  model: Geometry;
  onApply(next: Geometry, summary: string): void;
  selection: string[];
  pickedPoint?: PickedPoint;
  onSelectionChange(ids: string[]): void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirmProtected, setConfirmProtected] = useState(false);
  const options = selectable(model, selection);
  const chosen = selection.filter((id) => options.some((option) => option.id === id)).slice(0, 12);
  const point = pickedPoint && chosen.includes(pickedPoint.elementId) ? pickedPoint : undefined;
  const previewCurrent = preview?.selection.join() === chosen.join() && preview?.point === point;
  // What the selected elements are called, from the knowledge library: no request needed.
  const named = (model.forms ?? []).filter(({ id }) => chosen.includes(id)).slice(0, 3)
    .flatMap((form) => conceptsForForm(form).slice(0, 1).map((item) => ({ form, item })));

  async function propose() {
    const request = text.trim();
    if (!request) return;
    setBusy(true);
    setError("");
    setConfirmProtected(false);
    try {
      const plan = await visionRequest<OperationPlan>("edit", { sessionId, model, request, ...(chosen.length ? { selection: chosen } : {}),
        ...(point ? { point } : {}) });
      const interpreted = await interpretRequest(model, request, async () => plan);
      if (!interpreted.ok) {
        setPreview(null);
        setError(interpreted.message);
        return;
      }
      setPreview({ request, plan, operations: interpreted.operations, result: applyOperations(model, interpreted.operations, { selection: chosen }),
        selection: chosen, point });
    } catch (failure) {
      setPreview(null);
      setError(failure instanceof Error ? failure.message : "The change could not be prepared. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  }

  // Only the operations the preview marked as protected get the acknowledgement, and only once the user ticks it.
  const protectedIndexes = preview && !preview.result.ok
    ? preview.result.refusals.filter((refusal) => refusal.needsConfirmation).map((refusal) => refusal.index) : [];
  const blocking = preview && !preview.result.ok ? preview.result.refusals.filter((refusal) => !refusal.needsConfirmation) : [];
  const canApply = Boolean(preview && previewCurrent) && (preview?.result.ok ?? (protectedIndexes.length > 0 && blocking.length === 0 && confirmProtected));

  function apply() {
    if (!preview || !previewCurrent) return;
    const acknowledged = preview.operations.map((op, index) =>
      protectedIndexes.includes(index) ? ({ ...op, acknowledge: true } as ModelOperation) : op);
    const result = applyOperations(model, acknowledged, { selection: preview.selection });
    if (!result.ok) {
      setError(result.refusals[0]?.message ?? "The change could not be applied. Nothing was changed.");
      return;
    }
    const summary = result.applied.map((item) => item.summary).join(" ") || "No change was made.";
    setPreview(null);
    setText("");
    setError("");
    setConfirmProtected(false);
    onApply(result.model, summary);
  }

  return (
    <section aria-labelledby="change-assistant" className="grid gap-3 rounded-lg border border-line bg-raised p-4">
      <h3 id="change-assistant" className="text-sm font-medium text-ink">Describe a change</h3>
      <p className="text-xs text-ink-muted">
        Say what to change in your own words, for example “make the first floor 0.3 m higher”, “change this arch to ogee” or “add a chhatri on each corner”.
        You see the change before it is made, and nothing else in the model moves.
      </p>
      {options.length ? (
        <label className="grid gap-1 text-xs text-ink-muted">
          Limit the change to (optional, up to 12)
          <select multiple size={Math.min(6, options.length)} aria-label="Limit the change to" disabled={busy}
            className="rounded-md border border-line bg-raised px-2 py-1 text-sm text-ink" value={chosen}
            onChange={(event) => { onSelectionChange([...event.target.selectedOptions].map((option) => option.value).slice(0, 12)); setPreview(null); }}>
            {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>
      ) : null}
      {named.length ? (
        <dl className="grid gap-1 text-xs">
          {named.map(({ form, item }) => (
            <div key={form.id}>
              <dt className="text-ink">{form.label}: {item.term}</dt>
              <dd className="text-ink-muted">{item.definition}{aatFor(item.id) ? <span className="block">Getty AAT: {aatFor(item.id)!.label} <span className="num">({aatFor(item.id)!.aat})</span></span> : null}</dd>
            </div>
          ))}
          {named.some(({ item }) => aatFor(item.id)) ? <p className="text-ink-muted">{AAT_ATTRIBUTION}</p> : null}
        </dl>
      ) : null}
      <Textarea aria-label="Describe the change" value={text} maxLength={600} rows={2} disabled={busy}
        onChange={(event) => { setText(event.target.value); setPreview(null); }} />
      <Button size="sm" className="justify-self-start" disabled={busy || !text.trim()} onClick={() => void propose()}>
        {busy ? "Preparing the change…" : "Preview the change"}
      </Button>
      {error ? <Notice tone="warn">{error}</Notice> : null}

      {preview && !previewCurrent ? <p className="text-xs text-ink-muted">Selection changed. Preview the change again.</p> : null}
      {preview && previewCurrent ? (
        <div className="grid gap-3 border-t border-line pt-3">
          <p className="text-sm text-ink">{preview.plan.summary || "Proposed change"}</p>
          {preview.result.ok ? (
            <ul className="grid list-disc gap-0.5 pl-5 text-xs text-ink-muted">
              {preview.result.applied.map((item) => <li key={item.index}>{item.summary}</li>)}
            </ul>
          ) : (
            <ul className="grid list-disc gap-0.5 pl-5 text-xs text-clay">
              {preview.result.refusals.map((refusal) => <li key={refusal.index}>{refusal.message}</li>)}
            </ul>
          )}
          {preview.plan.unsupported.length ? (
            <Notice title="Not part of this model yet">
              <ul className="grid list-disc gap-0.5 pl-5">
                {preview.plan.unsupported.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </Notice>
          ) : null}
          {protectedIndexes.length > 0 && blocking.length === 0 ? (
            <label className="flex items-start gap-2 text-xs text-ink">
              <input type="checkbox" className="mt-0.5" checked={confirmProtected} onChange={(event) => setConfirmProtected(event.target.checked)} />
              <span>This changes confirmed architecture. I confirm the change.</span>
            </label>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" disabled={!canApply} onClick={apply}>Apply the change</Button>
            <Button size="sm" variant="secondary" onClick={() => { setPreview(null); setConfirmProtected(false); }}>Discard</Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
