"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/misc";
import { proposeCorrections, type Basis, type Overlay, type VerificationReport } from "@/lib/geometry/verify";
import { applyOperations, type ModelOperation } from "@/lib/model/operations";
import type { Geometry, SketchModel } from "@/lib/vision/schemas";
import { checkReviewedModel } from "./actions";

type Check = { report: VerificationReport; overlay: Overlay; model: Geometry };

const BASIS_LABEL: Record<Basis, string> = {
  observed: "drawn in the reference",
  confirmed: "confirmed by you",
  inferred: "inferred, not confirmed",
  proposed: "proposed",
};

const pct = (value: number | null) => value === null ? "not measured" : `${Math.round(value * 100)}%`;

/**
 * Compares the reviewed model with the reference drawing, shows where the two disagree, and proposes removals for
 * walls the drawing does not show. Proposals are applied only when the user asks, through the same atomic operations
 * as a described change, so a confirmed wall still needs its own agreement.
 */
export function ModelCheck({ sessionId, model, sketch, aspect, imageUrl, imageWidth, imageHeight, onApply }: {
  sessionId: string;
  model: Geometry;
  sketch: SketchModel;
  aspect: number;
  imageUrl?: string;
  imageWidth: number;
  imageHeight: number;
  onApply(next: Geometry, summary: string): void;
}) {
  const [check, setCheck] = useState<Check | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showOverlay, setShowOverlay] = useState(true);
  const [includeConfirmed, setIncludeConfirmed] = useState(false);

  async function run() {
    setBusy(true);
    setError("");
    try {
      const result = await checkReviewedModel(sessionId, model, sketch, aspect);
      if (!result.ok) {
        setCheck(null);
        setError(result.message);
        return;
      }
      setCheck({ report: result.report, overlay: result.overlay, model });
    } catch {
      setError("The check could not run. The model has not been changed.");
    } finally {
      setBusy(false);
    }
  }

  // A check describes one model. Once the model changes, the result is shown as stale until the check runs again.
  const stale = check ? check.model !== model : false;
  const shown = check && !stale ? check : null;
  const proposals = shown ? proposeCorrections(shown.report.findings) : [];
  const provenanceOf = (id: string) => model.walls.find((wall) => wall.id === id)?.provenance;
  const confirmedProposals = proposals.filter((item) => provenanceOf(item.finding.elementId ?? "") === "confirmed");
  const uncertainCount = model.walls.filter((wall) => wall.provenance !== "confirmed").length;

  function applyProposals() {
    const picked = proposals.filter((item) => includeConfirmed || !confirmedProposals.includes(item));
    if (!picked.length) return;
    const confirmedIds = new Set(confirmedProposals.map((item) => item.finding.elementId));
    const operations = picked.map((item) => {
      const op = item.operation;
      return confirmedIds.has(item.finding.elementId) ? ({ ...op, acknowledge: true } as ModelOperation) : op;
    });
    const result = applyOperations(model, operations);
    if (!result.ok) {
      setError(result.refusals[0]?.message ?? "The corrections could not be applied. Nothing was changed.");
      return;
    }
    setCheck(null);
    setError("");
    onApply(result.model, `Removed ${picked.length} wall${picked.length === 1 ? "" : "s"} the reference does not show.`);
  }

  const m = shown?.report.metrics;
  const aspectRatio = imageWidth && imageHeight ? `${imageWidth} / ${imageHeight}` : "4 / 3";

  return (
    <section aria-labelledby="model-check" className="grid gap-3 rounded-lg border border-line bg-raised p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="model-check" className="text-sm font-medium text-ink">Check against the extracted plan</h3>
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run()}>
          {busy ? "Checking…" : shown ? "Check again" : "Run the check"}
        </Button>
      </div>
      <p className="text-xs text-ink-muted">
        The check compares the model with Studio’s extracted plan. Use the source drawing to judge whether that plan is accurate.
        {" "}{uncertainCount} of {model.walls.length} walls still need confirmation.
      </p>
      {stale ? <Notice tone="warn">The model has changed since the last check. Run the check again to see the current result.</Notice> : null}
      {error ? <Notice tone="warn">{error}</Notice> : null}

      {shown && m ? (
        <div className="grid gap-3">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-3">
            <div><dt className="text-ink-faint">Footprint overlap</dt><dd className="num text-ink">{pct(m.footprintIou)}</dd></div>
            <div><dt className="text-ink-faint">Proportion ratio</dt><dd className="num text-ink">{m.proportionRatio === null ? "not measured" : m.proportionRatio.toFixed(2)}</dd></div>
            <div><dt className="text-ink-faint">Reference walls covered</dt><dd className="num text-ink">{pct(m.wallCoverage)}</dd></div>
            <div><dt className="text-ink-faint">Walls not in the drawing</dt><dd className="num text-ink">{pct(m.unsupportedWallShare)}</dd></div>
            <div><dt className="text-ink-faint">Openings matched</dt><dd className="num text-ink">{m.openingsMatched ?? "not measured"}</dd></div>
            <div><dt className="text-ink-faint">Stairs matched</dt><dd className="num text-ink">{m.stairsMatched ?? "not measured"}</dd></div>
          </dl>

          {imageUrl ? (
            <div className="grid gap-2">
              <label className="flex items-center gap-2 text-xs text-ink">
                <input type="checkbox" checked={showOverlay} onChange={(event) => setShowOverlay(event.target.checked)} />
                Show the model over the reference
              </label>
              {showOverlay ? (
                <div className="relative w-full overflow-hidden rounded-md border border-line bg-canvas" style={{ aspectRatio }}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a private object URL from this session, not a remote image */}
                  <img src={imageUrl} alt="" className="absolute inset-0 h-full w-full object-contain" />
                  <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-label="Reference outlines and model walls" role="img">
                    {shown.overlay.references.map((item) => (
                      <polygon key={item.id} points={item.points.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" vectorEffect="non-scaling-stroke"
                        strokeWidth={item.flagged ? 3 : 1.5} strokeDasharray={item.flagged ? "6 4" : undefined}
                        className={item.flagged ? "stroke-clay" : "stroke-ink-muted"} />
                    ))}
                    {shown.overlay.walls.map((wall) => (
                      <polyline key={wall.id} points={(wall.points ?? [wall.a, wall.b]).map(([x, y]) => `${x},${y}`).join(" ")} fill="none" vectorEffect="non-scaling-stroke"
                        strokeWidth={wall.flagged ? 3 : 2} className={wall.flagged ? "stroke-clay" : "stroke-accent"} />
                    ))}
                  </svg>
                </div>
              ) : null}
              <p className="text-xs text-ink-muted">Blue lines are model walls. Grey outlines are reference rooms. Red marks what the check found unsupported or missing.</p>
            </div>
          ) : null}

          {shown.report.findings.length ? (
            <ul className="grid gap-2">
              {shown.report.findings.map((finding, index) => (
                <li key={`${finding.kind}-${finding.elementId ?? finding.label}-${index}`} className="grid gap-0.5 text-xs">
                  <span className="text-ink">{finding.label}: {finding.detail}</span>
                  <span className="text-ink-faint">Basis: {BASIS_LABEL[finding.basis]}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-ink-muted">The model agrees with the extracted plan on these checks.</p>
          )}
          {shown.report.notes.map((note) => <p key={note} className="text-xs text-ink-faint">{note}</p>)}

          {proposals.length ? (
            <div className="grid gap-2 border-t border-line pt-3">
              <p className="text-sm text-ink">{proposals.length} correction{proposals.length === 1 ? "" : "s"} proposed: remove walls the drawing does not show.</p>
              {confirmedProposals.length ? (
                <label className="flex items-start gap-2 text-xs text-ink">
                  <input type="checkbox" className="mt-0.5" checked={includeConfirmed} onChange={(event) => setIncludeConfirmed(event.target.checked)} />
                  <span>Include {confirmedProposals.length} confirmed wall{confirmedProposals.length === 1 ? "" : "s"}. I confirm removing them.</span>
                </label>
              ) : null}
              <Button size="sm" className="justify-self-start" disabled={!proposals.some((item) => includeConfirmed || !confirmedProposals.includes(item))}
                onClick={applyProposals}>Apply the corrections</Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
