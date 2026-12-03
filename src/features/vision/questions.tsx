"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { LengthUnit, Region, type AnswerValue, type Question } from "@/lib/vision/schemas";

export function ClarificationQuestion({ question, answer, onChange }: {
  question: Question;
  answer?: AnswerValue;
  onChange: (value: AnswerValue) => void;
}) {
  const id = useId();
  const { label, control, options } = question;
  const value = answer?.kind === "value" ? answer.value : "";
  const text = typeof value === "string" || typeof value === "number" ? value : "";
  const set = (next: string | number | boolean | string[]) => onChange({ kind: "value", value: next });
  const unit = answer?.kind === "measurement" ? answer.unit : question.unit ?? "m";
  const region = answer?.kind === "region" ? answer.region : { x: 0, y: 0, w: 0.5, h: 0.5 };
  const low = question.min ?? 0;
  const high = question.max !== null && question.max > low ? question.max : low + 100;
  return (
    <fieldset className="grid gap-2 rounded-md border border-line p-3">
      <legend id={id} className="max-w-full px-1 text-sm font-medium text-ink">{label}</legend>
      {question.explanation ? <p className="text-sm text-ink-muted">{question.explanation}</p> : null}
      {control === "textarea" ? (
        <Textarea aria-labelledby={id} value={text} maxLength={2000} onChange={(e) => set(e.target.value)} />
      ) : control === "measurement" ? (
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Input aria-labelledby={id} type="number" min="0" step="any"
            value={answer?.kind === "measurement" ? answer.value : ""}
            onChange={(e) => {
              if (e.target.valueAsNumber > 0) onChange({ kind: "measurement", value: e.target.valueAsNumber, unit });
              else onChange({ kind: "unknown" });
            }} />
          <Select aria-label="Measurement unit" value={unit} onChange={(e) => {
            if (answer?.kind === "measurement") onChange({ ...answer, unit: LengthUnit.parse(e.target.value) });
          }}>
            {LengthUnit.options.map((item) => <option key={item}>{item}</option>)}
          </Select>
        </div>
      ) : control === "multi_select" || control === "palette" ? (
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {options.length ? options.map((item) => {
            const selected = Array.isArray(value) ? value : [];
            return <label key={item.value} className="flex min-h-10 items-center gap-2 text-sm">
              <input type="checkbox" checked={selected.includes(item.value)} onChange={(e) =>
                set(e.target.checked ? [...selected, item.value] : selected.filter((term) => term !== item.value))} />
              {item.label}
            </label>;
          }) : <Input aria-labelledby={id} value={text} maxLength={120} placeholder="Enter colours or choices" onChange={(e) => set(e.target.value)} />}
        </div>
      ) : (control === "single_select" || control === "material") && options.length ? (
        <>
          <Select aria-labelledby={id} value={options.some((item) => item.value === text) ? text : text ? "__custom" : ""} onChange={(e) => set(e.target.value)}>
            <option value="">Choose an option</option>
            {options.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            <option value="__custom">Custom answer</option>
          </Select>
          {text && !options.some((item) => item.value === text) ? <Input aria-label="Custom answer" value={text === "__custom" ? "" : text} maxLength={120} onChange={(e) => set(e.target.value || "__custom")} /> : null}
        </>
      ) : control === "yes_no" || control === "checkbox" || control === "toggle" ? (
        <Select aria-labelledby={id} value={typeof value === "boolean" ? String(value) : ""} onChange={(e) => e.target.value ? set(e.target.value === "true") : onChange({ kind: "unknown" })}>
          <option value="">Choose an answer</option><option value="true">Yes</option><option value="false">No</option>
        </Select>
      ) : control === "region" ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(["x", "y", "w", "h"] as const).map((key, index) => (
            <Field key={key} label={["Left (%)", "Top (%)", "Width (%)", "Height (%)"][index]}>
              {(fieldId) => <Input id={fieldId} type="number" min={0} max={100} step={1} defaultValue={Math.round(region[key] * 100)}
                onBlur={(e) => {
                  const next = Region.safeParse({ ...region, [key]: e.target.valueAsNumber / 100 });
                  e.target.setCustomValidity(next.success ? "" : "Keep all edges within the image.");
                  if (next.success) onChange({ kind: "region", region: next.data });
                  else e.target.reportValidity();
                }} />}
            </Field>
          ))}
        </div>
      ) : control === "colour" ? (
        <Input aria-labelledby={id} type="color" value={typeof text === "string" && /^#[a-f\d]{6}$/i.test(text) ? text : "#777777"} onChange={(e) => set(e.target.value)} />
      ) : control === "slider" ? (
        <div className="flex items-center gap-3">
          <input className="min-h-10 grow" aria-labelledby={id} type="range" min={low} max={high} step={question.step ?? 1} value={typeof text === "number" ? text : low} onChange={(e) => set(e.target.valueAsNumber)} />
          <output className="num text-sm">{text === "" ? low : text}</output>
        </div>
      ) : (
        <Input aria-labelledby={id} type={control === "number" ? "number" : "text"} value={text} maxLength={200} step={question.step ?? "any"}
          min={question.min ?? undefined} max={question.max ?? undefined} onChange={(e) =>
            set(control === "number" && Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : e.target.value)} />
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" aria-pressed={answer?.kind === "unknown"} onClick={() => onChange({ kind: "unknown" })}>Unspecified</Button>
        {!(["dimensions", "geometry", "walls", "doors", "windows", "ceiling"].includes(question.category)) ? (
          <Button size="sm" aria-pressed={answer?.kind === "decide"} onClick={() => onChange({ kind: "decide" })}>Decide for me</Button>
        ) : null}
      </div>
    </fieldset>
  );
}
