"use client";

import { useMemo } from "react";
import { concept } from "@/lib/architecture/knowledge";
import { precedentSides, precedentSuggestions } from "@/lib/architecture/precedents";
import type { ConstructionPlan } from "@/lib/vision/construction-schema";
import { planPrecedents } from "@/lib/vision/develop";

const TREATMENT: Record<string, string> = {
  continue: "continues the front's bay rhythm", mirror: "mirrors the front", secondary: "a quieter secondary rhythm", plain: "left plain",
};
const term = (id: string) => concept(id)?.term ?? id;

/**
 * The completion plan in words: what the drawings settle, what Studio proposes, the design language and how
 * each undrawn side is developed. Alternatives are compiled from the same plan, so choosing one costs no request.
 */
export function DesignBrief({ plan, option, onOption }: {
  plan: ConstructionPlan; option: number | null; onOption: (index: number | null) => void;
}) {
  const design = plan.design;
  const alternatives = plan.alternatives ?? [];
  // The same deterministic retrieval the compiler uses, so what is shown is what decided the open sides.
  const precedents = useMemo(() => planPrecedents(plan), [plan]);
  const sides = { ...precedentSides(precedents), ...design?.sides };
  const present = [...(plan.concepts ?? []).map(({ concept: id }) => id), ...(design?.styles ?? [])];
  const suggestions = precedentSuggestions(precedents, present).slice(0, 4);
  if (!design && !alternatives.length) return null;
  return (
    <div className="grid gap-3 text-sm">
      {design ? (
        <div className="grid gap-2">
          <p className="text-ink">{design.intent}</p>
          <dl className="grid gap-x-4 gap-y-1 text-ink-muted sm:grid-cols-[auto_1fr]">
            {design.styles.length ? <><dt className="text-ink">Design language</dt><dd>{design.styles.map(term).join(", ")}</dd></> : null}
            {design.principles.length ? <><dt className="text-ink">Principles</dt><dd>{design.principles.map(term).join(", ")}</dd></> : null}
            {design.confirmed.length ? <><dt className="text-ink">From the drawings</dt><dd>{design.confirmed.join("; ")}</dd></> : null}
            {design.missing.length ? <><dt className="text-ink">Proposed by Studio</dt><dd>{design.missing.join("; ")}</dd></> : null}
            {(["left", "right", "rear"] as const).filter((side) => plan.references.every((ref) => ref.side !== side)).map((side) => (
              <span key={side} className="contents"><dt className="text-ink capitalize">{side} side</dt><dd>{TREATMENT[sides[side] ?? "continue"]}{!design.sides?.[side] && sides[side] ? " (after the precedents below)" : ""}</dd></span>
            ))}
            <dt className="text-ink">Roof</dt><dd>{design.roofStrategy}</dd>
            <dt className="text-ink">Materials</dt><dd>{design.materialStrategy}</dd>
          </dl>
          {precedents.length ? (
            <div className="grid gap-1">
              <p className="text-ink">Precedents consulted</p>
              <ul className="grid gap-1 text-ink-muted">
                {precedents.map(({ precedent, reasons }) => (
                  <li key={precedent.id}>
                    <span className="text-ink">{precedent.name}</span>, {precedent.place}, {precedent.built} <span className="num">(Wikidata {precedent.wikidata})</span>
                    <span className="block">{precedent.strategies[0].strategy} Matched on {reasons.join("; ")}.</span>
                  </li>
                ))}
              </ul>
              {suggestions.length ? (
                <p className="text-ink-muted">These precedents also use {suggestions.map(({ concept: id, from }) => `${term(id)} (${from.join(", ")})`).join("; ")}. Studio does not add them unless you ask.</p>
              ) : null}
            </div>
          ) : null}
          <p className="text-ink-muted">Developed sides are design proposals marked as such in the model, not reconstructions of unseen elevations.</p>
        </div>
      ) : null}
      {alternatives.length ? (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-ink">Options</legend>
          {[null, ...alternatives.map((_, index) => index)].map((index) => (
            <label key={index ?? "default"} className="flex items-start gap-2">
              <input type="radio" name="design-option" className="mt-1 accent-accent" checked={option === index} onChange={() => onOption(index)} />
              <span>
                <span className="text-ink">{index === null ? "Default" : alternatives[index].name}</span>
                {index !== null ? <span className="block text-ink-muted">{alternatives[index].rationale}</span> : null}
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}
    </div>
  );
}
