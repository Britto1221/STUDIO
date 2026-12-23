"use client";

import Link from "next/link";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { ArrowLeft, Calculator, Copy, History, Link2, RotateCcw, Save, Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { EmptyState, Notice, PageHeader, Panel, PanelHeader } from "@/components/ui/misc";
import { fmt, type CalcResult, type Value } from "@/lib/calc/types";
import { DIMS, formatImperialOutput, UNIT_LABEL } from "@/lib/calc/units";
import { saveCalculation, setCalculatorFavourite } from "./actions";
import { currentFields, fieldInitial, fieldUnit, FORMS, runCalculator, type Field as Spec, type Fields, type UnitSystem } from "./forms";
import type { CalculatorMeta } from "./registry";

export type SavedCalculation = { id: string; fields: Fields; label: string | null; projectId: string | null; result?: CalcResult };

function controlId(key: string) { return `measure-field-${key}`; }

function CalculatorField({ field, stored, system, onChange, error }: {
  field: Spec; stored: Fields; system: UnitSystem; onChange(name: string, value: string): void; error?: string;
}) {
  const value = stored[field.key] ?? fieldInitial(field, system);
  const unitKey = `${field.key}Unit`;
  const defaultUnit = fieldUnit(field, system);
  const unit = stored[unitKey] ?? defaultUnit;
  const dimension = "dimension" in field ? field.dimension : undefined;
  const options = dimension ? Object.keys(DIMS[dimension].units) : [];
  const label = `${field.label}${field.optional && field.type !== "rows" ? " (optional)" : ""}`;
  return (
    <div id={controlId(field.key)} tabIndex={error ? -1 : undefined} className={field.type === "rows" ? "sm:col-span-2" : undefined}>
      <Field label={label} hint={field.hint} error={error}>
        {(id, describedBy) => {
          const common = { id, name: field.key, value, "aria-describedby": describedBy, "aria-invalid": error ? true as const : undefined,
            onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => onChange(field.key, event.target.value) };
          if (field.type === "choice") return <Select {...common}>{field.options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</Select>;
          const input = field.type === "rows" ? <Textarea {...common} spellCheck={false} maxLength={14000} rows={4} />
            : <Input {...common} type={field.type === "number" ? "number" : "text"} step={field.type === "number" ? "any" : undefined}
              inputMode={field.type === "number" ? "decimal" : undefined} maxLength={field.type === "text" ? 80 : undefined} />;
          const units = unit && options.length > 0 ? <Select aria-label={`${field.label} unit`} className="w-[6.25rem] shrink-0"
            value={unit} onChange={(event) => {
              onChange(field.key, value);
              onChange(unitKey, event.target.value);
            }}>
            {options.map((option) => <option key={option} value={option}>{UNIT_LABEL[option]}</option>)}
          </Select> : null;
          if (field.type === "rows") return <div className="space-y-2">{input}{units}</div>;
          return <div className="flex min-w-0 items-center gap-2">
            {input}{units}
            {field.type === "number" && field.suffix ? <span className="shrink-0 text-xs text-ink-muted">{field.suffix}</span> : null}
          </div>;
        }}
      </Field>
    </div>
  );
}

const METRIC_REFERENCE_ONLY_SLUGS = new Set(["length", "area-units", "volume-units", "sheet-size", "print-resolution", "cad-units"]);

function formatNum(value: number, precision: string, fallbackDp = 3) {
  return precision === "auto"
    ? fmt(value, Number.isInteger(value) ? 0 : fallbackDp)
    : value.toLocaleString("en-GB", { maximumFractionDigits: Number(precision) });
}

function resultText(item: Value, precision: string, showImperial = false) {
  if (typeof item.value === "string") return item.value;
  const display = formatNum(item.value, precision, item.precision ?? 3);
  const metricText = `${display}${item.unit ? ` ${item.unit}` : ""}`;
  if (showImperial && !/\((?:ft³|in)\)$/i.test(item.label)) {
    const converted = formatImperialOutput(item.value, item.unit, (n) => formatNum(n, precision, 2), metricText);
    if (converted) return converted;
  }
  return metricText;
}

export function Workbench({ calculator, system: preferredSystem, favourite, projects, initial, projectId }: {
  calculator: CalculatorMeta; system: UnitSystem; favourite: boolean;
  projects: { id: string; name: string }[]; initial?: SavedCalculation; projectId?: string;
}) {
  const config = FORMS[calculator.slug]!;
  const [stored, setStored] = useState<Fields>(initial?.fields ?? {});
  const system = stored.unitSystem === "imperial" || stored.unitSystem === "metric" ? stored.unitSystem : preferredSystem;
  const [outcome, setOutcome] = useState(() => {
    if (!initial) return undefined;
    const current = runCalculator(calculator.slug, initial.fields, system);
    if (!initial.result) return current;
    const { values } = initial.result;
    const sameValues = current.ok && current.result.values.length === values.length && current.result.values.every((value, i) =>
      value.label === values[i].label && value.value === values[i].value && value.unit === values[i].unit);
    return { ok: true as const, result: { ...initial.result, diagram: sameValues ? current.result.diagram : undefined } };
  });
  const [precision, setPrecision] = useState("auto");
  const [isFavourite, setFavourite] = useState(favourite);
  const [label, setLabel] = useState(initial?.label ?? "");
  const [selectedProject, setSelectedProject] = useState(projectId ?? initial?.projectId ?? "");
  const [saved, setSaved] = useState(initial ? { id: initial.id, projectId: initial.projectId } : undefined);
  const [pending, transition] = useTransition();
  const [favouritePending, favouriteTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [saveError, setSaveError] = useState("");
  const errorsRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const fields = currentFields(config, stored, system);
  const result = outcome?.ok ? outcome.result : undefined;
  const invalid = outcome && !outcome.ok ? outcome : undefined;
  const showImperialOutputs = system === "imperial" && !METRIC_REFERENCE_ONLY_SLUGS.has(calculator.slug);

  function change(key: string, value: string) {
    setStored((previous) => ({ ...previous, [key]: value }));
    setSaved(undefined);
    setOutcome(undefined);
    setMessage("");
    setSaveError("");
  }

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = runCalculator(calculator.slug, stored, system);
    setOutcome(next);
    requestAnimationFrame(() => (next.ok ? resultRef : errorsRef).current?.focus());
  }

  function reset() {
    setStored({});
    setOutcome(undefined);
    setPrecision("auto");
    setLabel("");
    setSelectedProject(projectId ?? "");
    setSaved(undefined);
    setMessage("");
    setSaveError("");
  }

  function persist(attach: boolean) {
    if (!result) return;
    setSaveError("");
    setMessage("");
    transition(async () => {
      try {
        const selected = attach ? selectedProject : null;
        const inputs = Object.fromEntries(fields.flatMap((field) => {
          const data = [[field.key, stored[field.key] ?? fieldInitial(field, system)]];
          const unitKey = `${field.key}Unit`;
          const unit = stored[unitKey] ?? fieldUnit(field, system);
          if (unit) data.push([unitKey, unit]);
          return data;
        }));
        const response = await saveCalculation({ calculator: calculator.slug, label, inputs: { ...inputs, unitSystem: system },
          projectId: selected, entryId: saved?.id });
        if (!response.ok) return setSaveError(response.error);
        setSaved({ id: response.id, projectId: selected });
        setMessage(attach ? "Calculation attached to project and saved in history." : "Calculation saved to history.");
      } catch {
        setSaveError("Could not save the calculation. Check your connection and try again.");
      }
    });
  }

  function toggleFavourite() {
    favouriteTransition(async () => {
      try {
        const next = await setCalculatorFavourite(calculator.slug, !isFavourite);
        if (next.ok) setFavourite(!isFavourite);
        else toast.error(next.error);
      } catch { toast.error("Could not update the favourite."); }
    });
  }

  async function copy() {
    if (!result) return;
    const values = result.values.map((item) => `${item.label}: ${resultText(item, precision, showImperialOutputs)}`);
    try {
      await navigator.clipboard.writeText([calculator.name, ...values].join("\n"));
      toast.success("Results copied to clipboard.");
    } catch { toast.error("Clipboard is unavailable. Select the result text to copy it."); }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Button asChild size="sm" variant="ghost"><Link href="/app/measure"><ArrowLeft aria-hidden /> All calculators</Link></Button>
        <Button asChild size="sm" variant="ghost"><Link href="/app/measure#history"><History aria-hidden /> History</Link></Button>
      </div>
      <PageHeader title={calculator.name} description={calculator.description} actions={
        <Button aria-pressed={isFavourite} disabled={favouritePending} onClick={toggleFavourite}><Star aria-hidden className={isFavourite ? "fill-current text-accent" : ""} /> Favourite</Button>
      } />
      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel>
          <PanelHeader title="Inputs" />
          <form onSubmit={calculate} noValidate className="p-4 sm:p-5">
            {invalid ? <div className="mb-4" ref={errorsRef} tabIndex={-1}>
              <Notice tone="danger" title="Check your inputs">
                <ul className="ml-4 list-disc">
                  {invalid.errors.map((error) => {
                    const field = Object.entries(invalid.fieldErrors ?? {}).find(([, message]) => message === error)?.[0];
                    return <li key={error}>{field ? <a className="underline" href={`#${controlId(field)}`}>{error}</a> : error}</li>;
                  })}
                </ul>
              </Notice>
            </div> : null}
            <fieldset disabled={pending} className="grid min-w-0 gap-4 sm:grid-cols-2">
              {fields.map((field) => <CalculatorField key={field.key} field={field} stored={stored} system={system} onChange={change} error={invalid?.fieldErrors?.[field.key]} />)}
            </fieldset>
            <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
              <Button type="submit" variant="primary" disabled={pending}><Calculator aria-hidden /> Calculate</Button>
              <Button variant="ghost" disabled={pending} onClick={reset}><RotateCcw aria-hidden /> Reset</Button>
            </div>
          </form>
          {config.sources?.length ? <div className="space-y-1 border-t border-line px-4 py-3 text-xs text-ink-muted sm:px-5">
            <p className="font-semibold text-ink">References</p>
            <ul className="space-y-1">{config.sources.map((source) => <li key={source.href}>
              <a className="underline underline-offset-2 hover:text-accent" href={source.href} target="_blank" rel="noreferrer">{source.label}</a>
            </li>)}</ul>
          </div> : null}
        </Panel>

        <div className="min-w-0 space-y-4">
          <Panel>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
              <h2 className="text-sm font-semibold" ref={resultRef} tabIndex={-1}>Result</h2>
              {result ? <div className="flex items-center gap-2">
                <Select aria-label="Result precision" value={precision} onChange={(event) => setPrecision(event.target.value)} className="h-9 w-28">
                  <option value="auto">Auto precision</option>
                  {Array.from({ length: 7 }, (_, n) => <option key={n} value={n}>{n} decimal{n === 1 ? "" : "s"}</option>)}
                </Select>
                <Button aria-label="Copy results" size="icon-sm" onClick={copy}><Copy aria-hidden /></Button>
              </div> : null}
            </div>
            {result ? <>
              <dl className="divide-y divide-line">
                {result.values.map((item, index) => <div key={`${item.label}-${index}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 py-2.5 first:bg-accent-soft">
                  <dt className="min-w-0 break-words text-sm text-ink-muted">{item.label}</dt>
                  <dd className={`num max-w-full break-words font-semibold ${index === 0 ? "text-xl text-accent" : "text-sm text-ink"}`}>{resultText(item, precision, showImperialOutputs)}</dd>
                </div>)}
              </dl>
              {/* Only fresh markup from the calculator SVG builder is rendered. */}
              {result.diagram ? (
                <div className="border-y border-line bg-canvas">
                  <div className="drafting-grid flex justify-center overflow-hidden px-2 text-ink" dangerouslySetInnerHTML={{ __html: result.diagram }} />
                  {showImperialOutputs ? <p className="border-t border-line/70 px-4 py-1.5 text-center text-xs text-ink-muted">Diagram dimensions shown in Metric SI base units; converted imperial outputs appear above.</p> : null}
                </div>
              ) : null}
              <div className="space-y-3 px-4 py-4">
                <h3 className="text-sm font-semibold">{showImperialOutputs ? "Calculation steps (Metric SI base)" : "Calculation steps"}</h3>
                <ol className="ml-5 list-decimal space-y-2 text-sm leading-relaxed text-ink-muted">
                  {result.steps.map((step) => <li key={step} className="break-words pl-1">{step}</li>)}
                </ol>
                {result.warnings.length > 0 ? <Notice tone="warn"><ul className="space-y-1.5">{result.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></Notice> : null}
              </div>
            </> : <EmptyState icon={<Calculator aria-hidden />} title="No result yet" body="Enter your measurements and select Calculate to see the result and the formula." />}
          </Panel>
          {result ? <Panel>
            <PanelHeader title="Save calculation" />
            <div className="space-y-3 p-4">
              <Field label="Result name (optional)">{(id) => <Input id={id} maxLength={200} value={label} disabled={pending || Boolean(saved)} onChange={(event) => setLabel(event.target.value)} placeholder={calculator.name} />}</Field>
              <Button disabled={pending || Boolean(saved)} onClick={() => persist(false)}><Save aria-hidden /> {saved ? "Saved to history" : "Save to history"}</Button>
              {projects.length === 0 ? <p className="text-sm text-ink-muted"><Link href="/app/projects" className="underline underline-offset-2">Create a project</Link> to attach this calculation.</p>
                : <div className="flex flex-wrap items-end gap-2">
                  <Field label="Project" className="min-w-[9rem] flex-1">{(id) => <Select id={id} value={selectedProject} disabled={pending} onChange={(event) => setSelectedProject(event.target.value)}>
                    <option value="">Select a project</option>{projects.map((project) => <option value={project.id} key={project.id}>{project.name}</option>)}
                  </Select>}</Field>
                  <Button disabled={pending || !selectedProject || saved?.projectId === selectedProject} onClick={() => persist(true)}>
                    <Link2 aria-hidden /> {saved?.projectId === selectedProject ? "Attached to project" : "Attach to project"}
                  </Button>
                </div>}
              {saveError ? <Notice tone="danger">{saveError}</Notice> : null}
              <p role="status" className="text-sm text-accent empty:hidden">{pending ? "Working…" : message}</p>
            </div>
          </Panel> : null}
        </div>
      </div>
    </div>
  );
}
