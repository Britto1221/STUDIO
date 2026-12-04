"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/misc";
import { applyOperations, interpretRequest, type ModelOperation, type OperationResult, type OperationPlan } from "@/lib/model/operations";
import type { Geometry } from "@/lib/vision/schemas";
import { visionRequest } from "./browser";

type Preview = {
  request: string;
  plan: OperationPlan;
  operations: ModelOperation[];
  result: OperationResult;
};

/**
 * Plain-language changes to the reviewed model. The model proposes operations; they are validated, previewed here,
 * and applied only as one atomic change. A change to confirmed architecture needs its own tick, and the server
 * already refused any acknowledgement the model wrote.
 */
export function ChangeAssistant({ sessionId, model, onApply }: {
  sessionId: string;
  model: Geometry;
  onApply(next: Geometry, summary: string): void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirmProtected, setConfirmProtected] = useState(false);

  async function propose() {
    const request = text.trim();
    if (!request) return;
    setBusy(true);
    setError("");
    setConfirmProtected(false);
    try {
      const plan = await visionRequest<OperationPlan>("edit", { sessionId, model, request });
      const interpreted = await interpretRequest(model, request, async () => plan);
      if (!interpreted.ok) {
        setPreview(null);
        setError(interpreted.message);
        return;
      }
      setPreview({ request, plan, operations: interpreted.operations, result: applyOperations(model, interpreted.operations) });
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
  const canApply = Boolean(preview) && (preview?.result.ok ?? (protectedIndexes.length > 0 && blocking.length === 0 && confirmProtected));

  function apply() {
    if (!preview) return;
    const acknowledged = preview.operations.map((op, index) =>
      protectedIndexes.includes(index) ? ({ ...op, acknowledge: true } as ModelOperation) : op);
    const result = applyOperations(model, acknowledged);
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
        Say what to change in your own words, for example “make the first floor 0.3 m higher” or “change the classroom walls to brick”.
        You see the change before it is made, and nothing else in the model moves.
      </p>
      <Textarea aria-label="Describe the change" value={text} maxLength={600} rows={2} disabled={busy}
        onChange={(event) => { setText(event.target.value); setPreview(null); }} />
      <Button size="sm" className="justify-self-start" disabled={busy || !text.trim()} onClick={() => void propose()}>
        {busy ? "Preparing the change…" : "Preview the change"}
      </Button>
      {error ? <Notice tone="warn">{error}</Notice> : null}

      {preview ? (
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
