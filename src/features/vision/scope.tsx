"use client";

import { Field, Select, Textarea } from "@/components/ui/field";
import { type Analysis, type Annotation, type ElementIntent } from "@/lib/vision/schemas";

export function proposedAnnotations(analysis: Analysis): Annotation[] {
  return analysis.elements.flatMap((element) => {
    if (element.suggestedIntent === "unspecified") return [];
    const r = element.region;
    return [{
      id: element.id, elementId: element.id, shape: "rect" as const,
      points: r ? [[r.x, r.y], [Math.min(1, r.x + r.w), Math.min(1, r.y + r.h)]] : [[0, 0], [0, 0]],
      label: element.label, intent: element.suggestedIntent,
      dimension: null, note: "", hidden: !r,
    }];
  });
}

function replaceTextAnnotations(items: Annotation[], intent: "preserve" | "modify", text: string) {
  const remaining = items.filter((item) => item.elementId || !item.id.startsWith(`text-${intent}-`));
  return [
    ...remaining,
    ...text.split("\n").slice(0, 20).map((label, index): Annotation => ({
      id: `text-${intent}-${index}`, label: label.slice(0, 120),
      shape: "rect", points: [[0, 0], [0, 0]], elementId: null, intent, note: "", dimension: null, hidden: true,
    })),
  ];
}

export function Scope({ analysis, annotations, onChange }: {
  analysis?: Analysis;
  annotations: Annotation[];
  onChange(items: Annotation[]): void;
}) {
  // An element linked across references appears once per reference; it is one element to keep or change.
  const elements = (analysis?.elements ?? []).filter((element, index, all) => all.findIndex((other) => other.id === element.id) === index);
  const initial = (intent: string) => annotations.filter((item) => item.id.startsWith(`text-${intent}-`)).map((item) => item.label).join("\n");
  function setIntent(element: (typeof elements)[number], intent: ElementIntent) {
    const current = annotations.find((item) => item.elementId === element.id);
    const r = element.region;
    const next: Annotation = current ? { ...current, intent } : {
      id: element.id, elementId: element.id, label: element.label, shape: "rect",
      points: r ? [[r.x, r.y], [Math.min(1, r.x + r.w), Math.min(1, r.y + r.h)]] : [[0, 0], [0, 0]],
      intent, note: "", dimension: null, hidden: !r,
    };
    onChange([...annotations.filter((item) => item.id !== next.id), next]);
  }

  return (
    <div className="grid gap-4">
      {elements.length ? (
        <ul className="max-h-72 divide-y divide-line overflow-auto rounded-md border border-line">
          {elements.map((element) => (
            <li key={element.id} className="grid items-center gap-2 px-3 py-2 sm:grid-cols-[1fr_10rem]">
              <div>
                <p className="text-sm font-medium text-ink">{element.label}</p>
                {element.evidence ? <p className="text-xs text-ink-muted">{element.evidence}</p> : null}
              </div>
              <Select aria-label={`Treatment of ${element.label}`}
                value={annotations.find((item) => item.elementId === element.id)?.intent ?? "unspecified"}
                onChange={(e) => setIntent(element, e.target.value as ElementIntent)}>
                <option value="preserve">Preserve</option><option value="modify">Editable</option><option value="unspecified">Unspecified</option>
              </Select>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Protect these elements" hint="One per line. Include any dimensions you have confirmed.">
          {(id, hint) => <Textarea id={id} aria-describedby={hint} value={initial("preserve")} maxLength={2400} onChange={(e) => onChange(replaceTextAnnotations(annotations, "preserve", e.target.value))} />}
        </Field>
        <Field label="Allow changes to these elements" hint="One per line.">
          {(id, hint) => <Textarea id={id} aria-describedby={hint} value={initial("modify")} maxLength={2400} onChange={(e) => onChange(replaceTextAnnotations(annotations, "modify", e.target.value))} />}
        </Field>
      </div>
    </div>
  );
}
