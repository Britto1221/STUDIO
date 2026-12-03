"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/misc";
import type { Priority, ProjectStatus } from "@/types/db";

export const STATUS_LABEL: Record<ProjectStatus, string> = { planning: "Planning", active: "Active", review: "In review", submitted: "Submitted", archived: "Archived" };

export function StatusBadge({ status }: { status: ProjectStatus }) {
  return <Badge tone={status === "active" ? "accent" : status === "review" ? "warn" : status === "submitted" ? "clay" : "neutral"}>{STATUS_LABEL[status]}</Badge>;
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  if (priority === "normal") return null;
  return <Badge tone={priority === "high" ? "clay" : "outline"}>{priority === "high" ? "High" : "Low"}</Badge>;
}

export function ProgressBar({ done, total, pct }: { done: number; total: number; pct: number }) {
  if (total === 0) return <p className="text-xs text-ink-muted">No tasks yet</p>;
  return (
    <div>
      <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Task completion" className="h-1.5 overflow-hidden rounded-full bg-surface">
        <div className="h-full rounded-full bg-accent transition-[width] duration-200 ease-[var(--ease-out)]" style={{ width: `${pct}%` }} />
      </div>
      <p className="num mt-1 text-xs text-ink-muted">{done} of {total} tasks done</p>
    </div>
  );
}

/** Destructive button that needs a second click. */
export function ConfirmButton({ label, confirmLabel = "Confirm", onConfirm, disabled, size = "sm" }: {
  label: React.ReactNode;
  confirmLabel?: string;
  onConfirm: () => void;
  disabled?: boolean;
  size?: "sm" | "md";
}) {
  const [armed, setArmed] = useState(false);
  return armed ? (
    <span className="inline-flex gap-1">
      <Button variant="danger" size={size} disabled={disabled} onClick={() => { setArmed(false); onConfirm(); }}>{confirmLabel}</Button>
      <Button variant="ghost" size={size} onClick={() => setArmed(false)}>Cancel</Button>
    </span>
  ) : (
    <Button variant="ghost" size={size} disabled={disabled} onClick={() => setArmed(true)}>{label}</Button>
  );
}
