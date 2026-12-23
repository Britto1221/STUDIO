"use client";

import { useEffect, useState } from "react";
import { Mark } from "@/components/shell/mark";

export type ChatRequestPhase =
  | "idle"
  | "submitting"
  | "processing"
  | "opening"
  | "completed"
  | "failed"
  | "cancelled";

/**
 * Derives an honest user-facing activity label strictly from real outgoing request context.
 * Never fabricates internal reasoning steps or fake percentages.
 */
export function describeChatActivity(context: {
  phase: ChatRequestPhase;
  attachmentCount?: number;
  toolPreference?: string;
  hasActiveModel?: boolean;
}): string {
  if (context.phase === "submitting") return "Sending your message…";
  if (context.phase === "opening") return "Opening saved conversation…";
  if ((context.attachmentCount ?? 0) > 0) return "Reviewing attached images and preparing a response…";
  switch (context.toolPreference) {
    case "3d":
      return "Working with your architectural model…";
    case "staircase":
    case "site-coverage":
      return "Running architectural calculation…";
    case "palette":
      return "Preparing material palette…";
    case "protect":
      return "Checking protected reference geometry…";
    case "library":
      return "Searching architectural references…";
    default:
      return context.hasActiveModel
        ? "Processing request with your active model…"
        : "Processing your request…";
  }
}

export function formatElapsed(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return `${mins}m ${rem}s`;
}

/**
 * Honest indeterminate progress card integrated into the Studio Chat transcript.
 * Uses only GPU-composited transform animation and respects prefers-reduced-motion.
 * Never renders fabricated progress percentages or timer-driven stage transitions.
 */
export function ChatProgressIndicator({
  phase,
  label,
  startedAtMs,
}: {
  phase: ChatRequestPhase;
  label: string;
  startedAtMs: number | null;
}) {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (startedAtMs === null || (phase !== "submitting" && phase !== "processing" && phase !== "opening")) {
      return;
    }
    const update = () => setElapsedSec(Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000)));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [phase, startedAtMs]);

  if (phase !== "submitting" && phase !== "processing" && phase !== "opening") return null;

  const isLongRunning = phase === "processing" && elapsedSec >= 4;
  const showBar = phase === "processing" || phase === "opening" || elapsedSec >= 1;

  return (
    <article
      data-chat-turn="assistant-progress"
      data-chat-phase={phase}
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="rise-in min-w-0 scroll-mt-5 space-y-2.5"
    >
      <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
        <span className="flex size-6 items-center justify-center rounded-md bg-matcha text-ink">
          <Mark className="size-4" />
        </span>
        <span>Studio</span>
      </div>

      <div className="max-w-md rounded-xl border border-line bg-surface/70 px-3.5 py-3 text-ink">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[14px] font-medium leading-snug text-ink">{label}</span>
          {elapsedSec >= 2 ? (
            <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-muted" aria-label={`Elapsed ${formatElapsed(elapsedSec)}`}>
              {formatElapsed(elapsedSec)}
            </span>
          ) : null}
        </div>

        {showBar ? (
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-line/80" aria-hidden="true">
            <div className="studio-progress-bar h-full w-2/5 rounded-full bg-accent/80" />
          </div>
        ) : null}

        {isLongRunning ? (
          <p className="mt-2 text-[12px] leading-snug text-ink-muted">
            Still working — complex requests can take a moment. You can use Stop to cancel.
          </p>
        ) : null}
      </div>
    </article>
  );
}
