"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { Badge, Notice, Spinner } from "@/components/ui/misc";
import type { AgentSummary } from "@/lib/agent/summary";
import type { Geometry } from "@/lib/vision/schemas";

const STAGES: { key: string; label: string }[] = [
  { key: "understand", label: "Understand" },
  { key: "design", label: "Design" },
  { key: "construct", label: "Construct" },
  { key: "inspect", label: "Inspect" },
  { key: "critique", label: "Critique" },
  { key: "improve", label: "Improve" },
];

const STAGE_LABELS: Record<string, string> = {
  understand: "Understanding the drawing and brief",
  design: "Designing the spatial programme",
  construct: "Constructing the editable model",
  inspect: "Inspecting geometry and rendered views",
  critique: "Critiquing against the brief and drawing",
  improve: "Applying targeted improvements",
  complete: "Design complete",
  paused: "Paused",
};

type ActionResult = {
  ok?: boolean;
  code?: string;
  message?: string;
  error?: string;
  summary?: AgentSummary;
  geometry?: Geometry;
  lost?: string[];
};

function dollars(value: number) {
  return `$${value.toFixed(value < 0.01 && value > 0 ? 4 : 2)}`;
}

export function ArchitecturalAgent({
  sessionId,
  initialSummary,
  aiReady,
  aiBlockedReason,
  defaultBrief,
  onGeometry,
}: {
  sessionId: string;
  initialSummary: AgentSummary;
  aiReady: boolean;
  aiBlockedReason?: string | null;
  defaultBrief: string;
  onGeometry(geometry: Geometry): void;
}) {
  const [summary, setSummary] = useState(initialSummary);
  const [brief, setBrief] = useState(defaultBrief);
  const [authorizeLive, setAuthorizeLive] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [overrideConfirmed, setOverrideConfirmed] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const busy = Boolean(busyAction);

  // While a long coordinator run is in progress, read the persisted stage from the database.
  useEffect(() => {
    if (!busy) return;
    const controller = new AbortController();
    const timer = setInterval(() => {
      void fetch(`/api/agent/coordinator?sessionId=${encodeURIComponent(sessionId)}`, { signal: controller.signal, cache: "no-store" })
        .then((response) => (response.ok ? response.json() as Promise<{ summary?: AgentSummary }> : null))
        .then((data) => {
          const fresh = data?.summary;
          if (!fresh?.exists || fresh.status !== "active") return;
          setSummary((current) => ((fresh.version ?? 0) >= (current.version ?? 0) ? fresh : current));
        })
        .catch(() => {});
    }, 4000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [busy, sessionId]);

  async function send(body: Record<string, unknown>, label: string): Promise<ActionResult | null> {
    if (busy) return null;
    setBusyAction(label);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/agent/coordinator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, ...body }),
      });
      const data = await response.json().catch(() => null) as ActionResult | null;
      if (data?.summary) setSummary(data.summary);
      if (data?.geometry) onGeometry(data.geometry);
      if (!response.ok || !data?.ok) {
        setError(data?.message || data?.error || "The architectural agent request failed.");
      } else {
        setMessage(data.message ?? "Updated.");
      }
      return data;
    } catch {
      setError("Could not reach the architectural agent. Check your connection and try again.");
      return null;
    } finally {
      setBusyAction("");
    }
  }

  async function restore(revision: number) {
    const version = summary.version;
    if (!version) return;
    const first = await send({ action: "restore", revision, expectedVersion: version }, `Restoring revision ${revision}…`);
    if (first?.code === "confirmed_removal" && first.lost?.length) {
      const confirmed = window.confirm(
        `Restoring revision ${revision} would remove confirmed elements (${first.lost.join(", ")}). Confirm their removal to restore this revision.`,
      );
      if (confirmed) {
        const latest = first.summary?.version ?? summary.version ?? version;
        await send({ action: "restore", revision, expectedVersion: latest, confirmRemovals: first.lost }, `Restoring revision ${revision}…`);
      }
    }
  }

  const openQuestions = summary.questions.filter((question) => question.status === "open");
  const db = summary.databaseBudget;
  const budget = db.available
    ? { max: db.maxUsd ?? summary.budget.maxUsd, spent: db.spentUsd ?? summary.budget.spentUsd, reserved: db.reservedUsd ?? summary.budget.reservedUsd, remaining: db.remainingUsd ?? summary.budget.remainingUsd }
    : { max: summary.budget.maxUsd, spent: summary.budget.spentUsd, reserved: summary.budget.reservedUsd, remaining: summary.budget.remainingUsd };
  const budgetPercent = Math.min(100, Math.round(((budget.spent + budget.reserved) / Math.max(0.01, budget.max)) * 100));
  const reached = new Set<string>([
    ...summary.decisions.map((decision) => decision.stage),
    ...summary.revisions.map((revision) => revision.stage),
  ]);

  return (
    <section aria-labelledby="ai-architect-title" className="grid gap-3 rounded-lg border border-line bg-raised p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 id="ai-architect-title" className="font-display text-lg text-ink">AI architect</h3>
          <p className="text-xs text-ink-muted">
            One continuous design process: understand, design, construct, inspect rendered views, critique and improve.
          </p>
        </div>
        {summary.exists ? <Badge tone={summary.status === "complete" ? "accent" : summary.status === "paused" ? "warn" : "neutral"}>{STAGE_LABELS[summary.stage] ?? summary.stage}</Badge> : <Badge tone="outline">Not started</Badge>}
      </div>

      {!aiReady ? (
        <Notice tone="warn" title="Live AI architect unavailable">
          {aiBlockedReason || "Live AI is not configured on this server or AI consent is not enabled in your account."} Nothing is sent to a provider.
        </Notice>
      ) : null}

      {!summary.exists ? (
        aiReady ? (
          <div className="grid gap-3">
            <Field label="Architectural brief">{(fieldId) => (
              <Textarea id={fieldId} value={brief} maxLength={12000} rows={4} disabled={busy}
                placeholder="Describe the building, rooms, site, dimensions and priorities. State what is known and what is uncertain."
                onChange={(event) => setBrief(event.target.value)} />
            )}</Field>
            <label className="flex items-start gap-2 text-sm text-ink-muted">
              <input type="checkbox" className="mt-1 size-4" checked={authorizeLive} disabled={busy} onChange={(event) => setAuthorizeLive(event.target.checked)} />
              <span>Authorise this live AI session. The maximum spend is <strong className="text-ink">$3.00</strong>, reserved and enforced in the database before each provider call.</span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" disabled={busy || !authorizeLive || !brief.trim()} onClick={() => void send({ action: "start", brief, authorizeLive: true }, "Understanding the drawing…").then(() => setAuthorizeLive(false))}>
                Start the AI architect
              </Button>
              {busy ? <span className="flex items-center gap-2 text-sm text-ink-muted" role="status"><Spinner />{`${busyAction} This can take several minutes.`}</span> : null}
            </div>
            <p className="text-xs text-ink-muted">Upload the architectural drawing above first. The agent reads it, asks about critical missing dimensions, and never presents an assumed dimension as confirmed.</p>
          </div>
        ) : null
      ) : (
        <>
          <div className="grid gap-2" aria-label="Architectural stage progress">
            <ol className="flex flex-wrap gap-1.5">
              {STAGES.map((stage) => {
                const current = summary.stage === stage.key;
                const done = reached.has(stage.key) && !current;
                return (
                  <li key={stage.key}>
                    <Badge tone={current ? "accent" : done ? "neutral" : "outline"} aria-current={current ? "step" : undefined} data-stage={stage.key}>
                      {done ? "✓ " : ""}{stage.label}
                    </Badge>
                  </li>
                );
              })}
            </ol>
            {busy ? <div className="flex items-center gap-2 text-sm text-ink-muted" role="status"><Spinner />{busyAction} This can take several minutes.</div> : null}
            {summary.revisions[currentRevision(summary)] !== undefined ? <p className="text-xs text-ink-muted">Model revision {currentRevision(summary)} · {summary.operations.accepted} accepted operations · {summary.visualEvidence.length} rendered view{summary.visualEvidence.length === 1 ? "" : "s"} inspected at the current revision.</p> : null}
          </div>

          {summary.stopSummary ? (
            <Notice tone={summary.status === "complete" ? "accent" : summary.stopReason === "approval_required" || summary.stopReason === "missing_required_information" ? "warn" : "neutral"} title={summary.stopSummary.title}>
              {summary.stopSummary.explanation}
            </Notice>
          ) : null}
          {error ? <Notice tone="danger">{error}</Notice> : null}
          {message ? <Notice tone="accent">{message}</Notice> : null}

          <div className="grid gap-1.5 rounded-md border border-line bg-surface p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-medium text-ink">Session budget</span>
              <span className="text-ink-muted">{dollars(budget.spent)} spent · {dollars(budget.reserved)} reserved · {dollars(budget.remaining)} remaining of {dollars(budget.max)}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-line" aria-hidden><div className="h-full rounded-full bg-accent" style={{ width: `${budgetPercent}%` }} /></div>
            <p className="text-[11px] text-ink-muted">
              {db.available ? "Authoritative database ledger (PostgreSQL)" : "Local ledger view only; database ledger not available"} · charges are measured from provider usage where reported, otherwise the conservative reservation is retained.
            </p>
          </div>

          {summary.canAnswer && openQuestions.length ? (
            <div className="grid gap-3 rounded-md border border-warn/30 bg-warn-soft p-3">
              <p className="text-sm font-medium text-ink">Clarification needed before design</p>
              {openQuestions.map((question) => (
                <Field key={question.id} label={question.question}>{(fieldId) => (
                  <Textarea id={fieldId} rows={2} maxLength={500} disabled={busy} value={answers[question.id] ?? ""}
                    onChange={(event) => setAnswers((current) => ({ ...current, [question.id]: event.target.value }))} />
                )}</Field>
              ))}
              <Button variant="primary" className="justify-self-start" disabled={busy || openQuestions.some((question) => !(answers[question.id] ?? "").trim()) || !summary.version}
                onClick={() => void send({ action: "answer", expectedVersion: summary.version, answers: openQuestions.map((question) => ({ questionId: question.id, answer: (answers[question.id] ?? "").trim() })) }, "Continuing the design…")}>
                Send answers and continue
              </Button>
              {openQuestions.map((question) => <p key={`${question.id}-reason`} className="text-xs text-ink-muted">{question.question} — {question.reason}</p>)}
            </div>
          ) : null}

          {summary.pendingApproval ? (
            <div className="grid gap-2 rounded-md border border-clay/40 bg-clay-soft p-3">
              <p className="text-sm font-medium text-ink">Approval needed before changing the model</p>
              <p className="text-sm text-ink">{summary.pendingApproval.rationale}</p>
              <p className="text-xs text-ink-muted">Expected outcome: {summary.pendingApproval.expectedOutcome}</p>
              <p className="text-xs text-ink-muted">Proposed tool: {summary.pendingApproval.toolName}</p>
              {summary.pendingApproval.reasons.length ? (
                <ul className="list-disc space-y-0.5 pl-5 text-xs text-ink-muted">
                  {summary.pendingApproval.reasons.map((reason) => <li key={reason}>{reason}</li>)}
                </ul>
              ) : null}
              <details className="text-xs text-ink-muted">
                <summary className="cursor-pointer">Review proposed change details</summary>
                <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-surface p-2 text-[11px]">{summary.pendingApproval.argsPreview}</pre>
              </details>
              {summary.pendingApproval.targetsConfirmed ? (
                <label className="flex items-start gap-2 text-sm text-ink">
                  <input type="checkbox" className="mt-1 size-4" checked={overrideConfirmed} disabled={busy} onChange={(event) => setOverrideConfirmed(event.target.checked)} />
                  <span>I explicitly authorise this change to confirmed architecture.</span>
                </label>
              ) : null}
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary" disabled={busy || !summary.version || (summary.pendingApproval.targetsConfirmed && !overrideConfirmed)}
                  onClick={() => void send({ action: "approve", proposalId: summary.pendingApproval!.proposalId, expectedVersion: summary.version, confirmOverride: summary.pendingApproval!.targetsConfirmed && overrideConfirmed }, "Applying the approved improvement…")}>
                  Approve change
                </Button>
                <input type="text" className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1.5 text-sm" placeholder="Optional reason for rejecting" maxLength={400} value={rejectReason} disabled={busy} onChange={(event) => setRejectReason(event.target.value)} aria-label="Reason for rejecting the proposal" />
                <Button variant="secondary" disabled={busy || !summary.version}
                  onClick={() => void send({ action: "reject", proposalId: summary.pendingApproval!.proposalId, expectedVersion: summary.version, ...(rejectReason.trim() ? { reason: rejectReason.trim() } : {}) }, "Rejecting the proposal…")}>
                  Reject
                </Button>
              </div>
            </div>
          ) : null}

          {!busy && (summary.canResume || summary.canAuthorizeCycle) ? (
            <div className="flex flex-wrap gap-2">
              {summary.canResume ? <Button variant="primary" disabled={!summary.version} onClick={() => void send({ action: "resume", expectedVersion: summary.version }, "Resuming the AI architect…")}>Resume AI architect</Button> : null}
              {summary.canAuthorizeCycle ? <Button variant="secondary" disabled={!summary.version} onClick={() => void send({ action: "authorize_cycle", expectedVersion: summary.version }, "Running an additional review cycle…")}>Authorise one more review cycle</Button> : null}
            </div>
          ) : null}

          {summary.assumptions.length ? (
            <details className="rounded-md border border-line bg-surface p-3 text-sm">
              <summary className="cursor-pointer font-medium text-ink">Assumptions ({summary.assumptions.length}) — not confirmed facts</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-muted">
                {summary.assumptions.slice(0, 12).map((assumption) => <li key={assumption.id}>{assumption.statement} <span className="text-xs">({assumption.basis.replace(/_/g, " ")}, {assumption.confidence} confidence{assumption.impact ? ` — ${assumption.impact}` : ""})</span></li>)}
              </ul>
            </details>
          ) : null}

          {summary.observations.length ? (
            <details className="rounded-md border border-line bg-surface p-3 text-sm">
              <summary className="cursor-pointer font-medium text-ink">Drawing observations ({summary.observations.length})</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-muted">
                {summary.observations.slice(0, 16).map((observation) => <li key={observation.id}>{observation.label}{observation.value ? `: ${observation.value}${observation.unit ? ` ${observation.unit}` : ""}` : ""} <span className="text-xs">({observation.confidence} confidence, {observation.status.replace(/_/g, " ")})</span></li>)}
              </ul>
            </details>
          ) : null}

          {summary.decisions.length ? (
            <div className="grid gap-1.5">
              <p className="text-sm font-medium text-ink">Design decisions</p>
              <ul className="grid gap-1.5">
                {summary.decisions.slice(-6).reverse().map((decision) => (
                  <li key={decision.id} className="rounded-md border border-line bg-surface px-3 py-2 text-sm">
                    <p className="font-medium text-ink">{decision.title}</p>
                    <p className="text-ink-muted">{decision.explanation}</p>
                    <p className="mt-0.5 text-[11px] text-ink-faint">{decision.stage.replace(/_/g, " ")} · {decision.actor} · {decision.status}</p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {summary.findings.length ? (
            <details className="rounded-md border border-line bg-surface p-3 text-sm">
              <summary className="cursor-pointer font-medium text-ink">Inspection findings ({summary.findings.length} open)</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-muted">
                {summary.findings.slice(-12).reverse().map((finding) => <li key={finding.id}><span className="font-medium text-ink">[{finding.severity}] {finding.category.replace(/_/g, " ")}</span> — {finding.message}</li>)}
              </ul>
            </details>
          ) : null}

          {summary.revisions.length ? (
            <details className="rounded-md border border-line bg-surface p-3 text-sm" open={summary.revisions.length === 1 ? false : undefined}>
              <summary className="cursor-pointer font-medium text-ink">Revision history ({summary.revisions.length})</summary>
              <ul className="mt-2 grid gap-1.5">
                {summary.revisions.slice().reverse().map((revision) => (
                  <li key={`${revision.revision}-${revision.savedAt}`} className="flex flex-wrap items-center justify-between gap-2 rounded border border-line bg-raised px-2 py-1.5">
                    <span className="text-ink-muted">Revision {revision.revision} · {revision.summary} <span className="text-[11px] text-ink-faint">({revision.wallCount} walls, {revision.openingCount} openings, {new Date(revision.savedAt).toLocaleString()})</span></span>
                    {summary.canRestore && summary.version ? (
                      <Button size="sm" variant="secondary" disabled={busy} onClick={() => void restore(revision.revision)}>Restore</Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          {summary.visualEvidence.length ? (
            <p className="text-xs text-ink-muted">
              Rendered views inspected at the current revision: {summary.visualEvidence.map((view) => view.view).join(", ")}. Rendered previews are evidence of visible defects only, not proof of structural, code, energy, daylight or ventilation performance.
            </p>
          ) : null}

          <p className="text-[11px] text-ink-muted">
            Accepted geometry is shown in the Studio viewer. The AI architect uses Studio&apos;s existing geometry engine and never claims structural safety, building-code compliance, energy, daylight or ventilation performance without an actual calculation.
          </p>
        </>
      )}
    </section>
  );
}

function currentRevision(summary: AgentSummary): number {
  return summary.revisions.length ? summary.revisions[summary.revisions.length - 1].revision : 0;
}
