"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import type { AnswerValue, Answers, ClarifyQuestion, VisionPlan } from "@/lib/vision/schemas";

// Plain-language labels. The planner's vocabulary (scope, stage, source) stays internal.
const SCOPE_LABEL: Record<string, string> = {
  concept_text: "a conceptual model from your description",
  base_model: "a base model of the building",
  plan_drawing: "a model from the plan",
  elevation: "a model from the elevations",
  section: "a model from the section",
  interior: "an interior view",
  complete_building: "a complete building model",
  element_edit: "a change to an existing element",
};
const STAGE_LABEL: Record<string, string> = {
  footprint: "the outline",
  floorLayout: "the floor layout",
  verticalGeometry: "the heights",
  openings: "doors and windows",
  facades: "the façades",
  roof: "the roof",
  materials: "the materials",
  reviewed: "a final review",
};

/** Skip and Suggest are answers in their own right. Anything else is a value. */
const SKIP: AnswerValue = { kind: "unknown" };
const SUGGEST: AnswerValue = { kind: "decide" };

/**
 * The conversation's questions. The state is the answer store: an answer is written once, persisted with the
 * session and mapped to canonical facts on reconstruction. Re-planned on every change, with no Gemini call.
 */
export function PlanPanel({ plan, answers, onAnswer, onDelegate }: {
  plan: VisionPlan;
  answers: Answers;
  onAnswer(id: string, value: AnswerValue | undefined): void;
  /** Answers each question with "let Studio decide", in one update. */
  onDelegate(ids: string[]): void;
}) {
  const missing = plan.blocking.map((stage) => STAGE_LABEL[stage] ?? stage);
  // Delegating hands every open question that allows it to Studio, which proposes and marks the result as proposed.
  const open = plan.questions.filter((question) => !answers[question.id] && question.choices.includes("suggest"));

  return (
    <section aria-labelledby="understanding-heading" className="grid gap-4">
      <div className="grid gap-1">
        <h2 id="understanding-heading" className="text-sm font-medium text-ink">Understanding</h2>
        <p className="text-sm text-ink">
          I can build {SCOPE_LABEL[plan.scope] ?? plan.scope}.
          {plan.ready ? " The references are enough to start." : missing.length ? ` I still need ${missing.join(", ")}.` : ""}
        </p>
        {plan.contradictions.length ? (
          <ul className="grid list-disc gap-1 pl-5 text-sm text-clay">
            {plan.contradictions.map((item, index) => <li key={`${item.kind}-${index}`}>{item.message}</li>)}
          </ul>
        ) : null}
      </div>

      {plan.questions.length ? (
        <div className="grid gap-3" aria-label="Questions">
          {plan.questions.map((question) => (
            <PlanQuestion key={question.id} question={question} answer={answers[question.id]}
              onChange={(value) => onAnswer(question.id, value)} />
          ))}
          {open.length > 1 ? (
            <Button size="sm" variant="secondary" className="justify-self-start" onClick={() => onDelegate(open.map(({ id }) => id))}>
              Let Studio complete the rest
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function PlanQuestion({ question, answer, onChange }: {
  question: ClarifyQuestion;
  answer?: AnswerValue;
  onChange: (value: AnswerValue | undefined) => void;
}) {
  const id = useId();
  const offers = (choice: ClarifyQuestion["choices"][number]) => question.choices.includes(choice);
  const text = answer?.kind === "value" && typeof answer.value === "string" ? answer.value : "";
  const number = answer?.kind === "measurement" ? String(answer.value) : answer?.kind === "value" && typeof answer.value === "number" ? String(answer.value) : "";
  const isYes = answer?.kind === "value" && answer.value === true;
  const isNo = answer?.kind === "value" && answer.value === false;

  return (
    <fieldset className="grid gap-2 rounded-lg border border-line bg-raised p-3">
      <legend id={id} className="max-w-full px-1 text-sm font-medium text-ink">{question.text}</legend>
      <p className="text-sm text-ink-muted">{question.reason}</p>

      {question.control === "yes_no" ? (
        <div className="flex flex-wrap gap-2" role="group" aria-labelledby={id}>
          <Button size="sm" aria-pressed={isYes} onClick={() => onChange({ kind: "value", value: true })}>Yes</Button>
          <Button size="sm" aria-pressed={isNo} onClick={() => onChange({ kind: "value", value: false })}>No</Button>
        </div>
      ) : question.control === "choice" && question.options?.length ? (
        <Select aria-labelledby={id} value={text} onChange={(e) => onChange(e.target.value ? { kind: "value", value: e.target.value } : undefined)}>
          <option value="">Choose an option</option>
          {question.options.map((option) => <option key={option} value={option}>{option}</option>)}
        </Select>
      ) : question.control === "measurement" ? (
        <div className="grid grid-cols-[1fr_auto] items-center gap-2">
          <Input aria-labelledby={id} type="number" min="0" step="any" value={number}
            onChange={(e) => {
              const value = e.target.valueAsNumber;
              onChange(Number.isFinite(value) && value > 0 ? { kind: "measurement", value, unit: "m" } : undefined);
            }} />
          <span className="text-sm text-ink-muted">m</span>
        </div>
      ) : question.control === "number" ? (
        <Input aria-labelledby={id} type="number" step="any" value={number}
          onChange={(e) => onChange(Number.isFinite(e.target.valueAsNumber) ? { kind: "value", value: e.target.valueAsNumber } : undefined)} />
      ) : (
        <Input aria-labelledby={id} type="text" maxLength={300} value={text}
          onChange={(e) => onChange(e.target.value.trim() ? { kind: "value", value: e.target.value } : undefined)} />
      )}

      <div className="flex flex-wrap items-center gap-2">
        {offers("skip") ? <Button size="sm" variant="ghost" aria-pressed={answer?.kind === "unknown"} onClick={() => onChange(SKIP)}>Skip</Button> : null}
        {offers("suggest") ? <Button size="sm" variant="ghost" aria-pressed={answer?.kind === "decide"} onClick={() => onChange(SUGGEST)}>Suggest one</Button> : null}
        {offers("upload") && question.upload ? (
          <p className="text-sm text-ink-muted">
            A {question.upload.view} drawing{question.upload.side ? ` of the ${question.upload.side} side` : ""} would answer this. Add it to the references above.
          </p>
        ) : null}
      </div>
    </fieldset>
  );
}
