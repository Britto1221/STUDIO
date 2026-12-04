"use client";

import { useId, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { buildVisionPlan } from "@/lib/vision/plan";
import type { Analysis, ClarifyQuestion, SpecFact } from "@/lib/vision/schemas";

const SCOPE_LABEL: Record<string, string> = {
  concept_text: "Concept from text",
  base_model: "Base model",
  plan_drawing: "Plan drawing",
  elevation: "Elevation",
  section: "Section",
  interior: "Interior",
  complete_building: "Complete building",
  element_edit: "Element edit",
};
const STAGE_LABEL: Record<string, string> = {
  footprint: "Outline",
  floorLayout: "Floor layout",
  verticalGeometry: "Heights",
  openings: "Doors and windows",
  facades: "Façades",
  roof: "Roof",
  materials: "Materials",
  reviewed: "Review",
};
const SOURCE_LABEL = { explicit: "from your wording", deliverable: "from the outputs you asked for", model: "read from the drawings", default: "default" } as const;

/** Answers that are not a value: the user chose to skip, or asked the app to decide. */
const SKIP = "unspecified";
const SUGGEST = "decide";

/**
 * The planner's view of the request: what will be built, what is missing, and up to three questions
 * specific to this building. Re-planned on the client as answers arrive, so no further Gemini call is made.
 */
export function PlanPanel({ analysis, instruction, imageCount, facts }: {
  analysis: Analysis;
  instruction: string;
  imageCount: number;
  facts: SpecFact[];
}) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const plan = useMemo(
    () => buildVisionPlan({ instruction, analysis, imageCount, facts, answers }),
    [analysis, instruction, imageCount, facts, answers],
  );
  const set = (id: string, value: string) => setAnswers((current) => ({ ...current, [id]: value }));

  return (
    <section aria-labelledby="plan-heading" className="mt-5 grid gap-4 rounded-lg border border-line bg-raised p-4">
      <header className="grid gap-1">
        <h2 id="plan-heading" className="text-sm font-medium text-ink">What Studio will build</h2>
        <p className="text-sm text-ink">
          <span className="font-medium">{SCOPE_LABEL[plan.scope] ?? plan.scope}</span>
          <span className="text-ink-muted"> · {SOURCE_LABEL[plan.scopeSource]}</span>
        </p>
        {plan.note ? <p className="text-sm text-ink-muted">{plan.note}</p> : null}
      </header>

      <div className="grid gap-1 text-sm">
        {plan.ready ? (
          <p className="text-ink">Enough evidence to start.</p>
        ) : (
          <p className="text-ink">
            Still needed: <span className="text-clay">{plan.blocking.map((stage) => STAGE_LABEL[stage] ?? stage).join(", ")}</span>
          </p>
        )}
        {!plan.proportional ? <p className="text-ink-muted">Proportions are not established from the drawing.</p> : null}
      </div>

      {plan.contradictions.length ? (
        <div className="grid gap-1 text-sm">
          <h3 className="font-medium text-clay">Conflicts in the references</h3>
          <ul className="grid list-disc gap-1 pl-5 text-ink">
            {plan.contradictions.map((item, index) => <li key={`${item.kind}-${index}`}>{item.message}</li>)}
          </ul>
        </div>
      ) : null}

      {plan.questions.length ? (
        <div className="grid gap-3">
          <h3 className="text-sm font-medium text-ink">Before I build it</h3>
          {plan.questions.map((question) => (
            <PlanQuestion key={question.id} question={question} answer={answers[question.id]} onChange={(value) => set(question.id, value)} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

function PlanQuestion({ question, answer, onChange }: {
  question: ClarifyQuestion;
  answer?: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const answered = answer !== undefined && answer !== "";
  const offers = (choice: ClarifyQuestion["choices"][number]) => question.choices.includes(choice);
  return (
    <fieldset className="grid gap-2 rounded-md border border-line p-3">
      <legend id={id} className="max-w-full px-1 text-sm font-medium text-ink">{question.text}</legend>
      <p className="text-sm text-ink-muted">{question.reason}</p>

      {question.control === "yes_no" ? (
        <div className="flex flex-wrap gap-2" role="group" aria-labelledby={id}>
          {["Yes", "No"].map((label) => (
            <Button key={label} size="sm" aria-pressed={answer === label.toLowerCase()} onClick={() => onChange(label.toLowerCase())}>{label}</Button>
          ))}
        </div>
      ) : question.control === "choice" && question.options?.length ? (
        <Select aria-labelledby={id} value={answer ?? ""} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose an option</option>
          {question.options.map((option) => <option key={option} value={option}>{option}</option>)}
        </Select>
      ) : question.control === "measurement" ? (
        <div className="grid grid-cols-[1fr_auto] items-center gap-2">
          <Input aria-labelledby={id} type="number" min="0" step="any" value={answered && answer !== SKIP && answer !== SUGGEST ? answer.split(" ")[0] : ""}
            onChange={(e) => onChange(e.target.value ? `${e.target.value} m` : "")} />
          <span className="text-sm text-ink-muted">m</span>
        </div>
      ) : question.control === "number" ? (
        <Input aria-labelledby={id} type="number" step="any" value={answered && answer !== SKIP && answer !== SUGGEST ? answer : ""}
          onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input aria-labelledby={id} type="text" maxLength={300} value={answered && answer !== SKIP && answer !== SUGGEST ? answer : ""}
          onChange={(e) => onChange(e.target.value)} />
      )}

      <div className="flex flex-wrap items-center gap-2">
        {offers("skip") ? <Button size="sm" aria-pressed={answer === SKIP} onClick={() => onChange(SKIP)}>Skip</Button> : null}
        {offers("suggest") ? <Button size="sm" aria-pressed={answer === SUGGEST} onClick={() => onChange(SUGGEST)}>Suggest one</Button> : null}
        {offers("upload") && question.upload ? (
          <p className="text-sm text-ink-muted">
            A {question.upload.view} drawing{question.upload.side ? ` of the ${question.upload.side} side` : ""} would answer this. Add it to the references above.
          </p>
        ) : null}
      </div>
    </fieldset>
  );
}
