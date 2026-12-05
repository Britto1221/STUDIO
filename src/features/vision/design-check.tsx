"use client";

import { useMemo, useState } from "react";
import { assessDesign, type DesignFinding } from "@/lib/architecture/assess";
import { applyOperations } from "@/lib/model/operations";
import type { Geometry } from "@/lib/vision/schemas";

/**
 * Whether the completed design holds together, checked by rule on the current model: developed sides, support,
 * design language, opening proportions, roof, façade articulation. Selecting a finding limits the next described change
 * to its elements. A façade finding may carry a bounded fix: the same validated set_facade operations the change
 * assistant applies, shown before they are applied and never offered against a confirmed façade.
 */
export function DesignCheck({ model, onSelect, onApply }: { model: Geometry; onSelect(ids: string[]): void; onApply?(next: Geometry, summary: string): void }) {
  const { findings, provenance } = useMemo(() => assessDesign(model), [model]);
  const [refusal, setRefusal] = useState<string | null>(null);
  const apply = (finding: DesignFinding) => {
    if (!finding.fix?.length || !onApply) return;
    const result = applyOperations(model, finding.fix);
    if (!result.ok) { setRefusal(result.refusals[0]?.message ?? "The change was refused."); return; }
    setRefusal(null);
    onApply(result.model, result.applied.map(({ summary }) => summary).join(" "));
  };
  return (
    <section aria-labelledby="design-check" className="grid gap-3 rounded-lg border border-line bg-raised p-4">
      <h3 id="design-check" className="text-sm font-medium text-ink">Design check</h3>
      <p className="text-xs text-ink-muted">
        <span className="num">{provenance.drawn}</span> elements drawn in the references, <span className="num">{provenance.confirmed}</span> confirmed,{" "}
        <span className="num">{provenance.inferred}</span> inferred or repeated, <span className="num">{provenance.proposed}</span> proposed by Studio to complete the design.
        Proposed and inferred parts are design decisions, not a survey of the building.
      </p>
      {findings.length ? (
        <ul className="grid gap-2">
          {findings.map((finding, index) => (
            <li key={`${finding.kind}-${index}`} className="flex flex-wrap items-start justify-between gap-2 text-xs">
              <span className={finding.level === "issue" ? "text-clay" : "text-ink"}>{finding.message}</span>
              <span className="flex gap-3">
                {finding.elementIds.length ? (
                  <button type="button" className="text-ink-muted underline underline-offset-2 hover:text-ink" onClick={() => onSelect(finding.elementIds.slice(0, 12))}>
                    Select
                  </button>
                ) : null}
                {finding.fix?.length && onApply ? (
                  <button type="button" className="text-ink-muted underline underline-offset-2 hover:text-ink" onClick={() => apply(finding)}
                    title={finding.fix.map((op) => `${op.facadeField}: ${op.option ?? op.value ?? op.flag}`).join(", ")}>
                    Apply {finding.fix.map((op) => `${op.facadeField} ${op.option ?? op.value ?? op.flag}`).join(", ")}
                  </button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : <p className="text-xs text-ink-muted">No design issues found by these checks.</p>}
      {refusal ? <p role="status" className="text-xs text-clay">{refusal}</p> : null}
    </section>
  );
}
