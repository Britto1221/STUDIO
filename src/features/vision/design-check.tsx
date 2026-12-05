"use client";

import { useMemo } from "react";
import { assessDesign } from "@/lib/architecture/assess";
import type { Geometry } from "@/lib/vision/schemas";

/**
 * Whether the completed design holds together, checked by rule on the current model: developed sides, support,
 * design language, opening proportions, roof. Selecting a finding limits the next described change to its elements.
 */
export function DesignCheck({ model, onSelect }: { model: Geometry; onSelect(ids: string[]): void }) {
  const { findings, provenance } = useMemo(() => assessDesign(model), [model]);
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
              {finding.elementIds.length ? (
                <button type="button" className="text-ink-muted underline underline-offset-2 hover:text-ink" onClick={() => onSelect(finding.elementIds.slice(0, 12))}>
                  Select
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : <p className="text-xs text-ink-muted">No design issues found by these checks.</p>}
    </section>
  );
}
