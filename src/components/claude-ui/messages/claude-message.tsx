"use client";

import { useState, type ReactNode } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  RotateCcw,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  Wrench,
} from "lucide-react";

export interface ClaudeMessageProps {
  role: "user" | "assistant";
  content: ReactNode;
  copyText?: string;
  progressLabel?: string;
  thinkingSummary?: string;
  toolActivity?: Array<{ name: string; status: "running" | "ok" | "error" }>;
  citations?: Array<{ title: string; url: string }>;
  timestamp?: string;
  streaming?: boolean;
  error?: string | null;
  onRegenerate?: () => void;
  onSpeak?: () => void;
  onFeedback?: (rating: "up" | "down") => void;
}

export function ClaudeEmptyGreeting({ name = "there" }: { name?: string }) {
  return (
    <div className="flex flex-col items-center justify-center px-4 pb-7 pt-12 text-center" data-testid="claude-empty-greeting">
      <div className="inline-flex items-center gap-3">
        <span
          aria-hidden="true"
          className="inline-flex size-8 items-center justify-center text-[28px] leading-none text-[var(--c-accent)]"
        >
          ✦
        </span>
        <h1 className="font-display text-[28px] font-normal leading-tight tracking-[-0.025em] text-[var(--c-text)] sm:text-[36px]">
          Good to see you, {name}
        </h1>
      </div>
    </div>
  );
}

export function ClaudeMessage({
  role,
  content,
  copyText,
  progressLabel,
  thinkingSummary,
  toolActivity = [],
  citations = [],
  timestamp,
  streaming = false,
  error,
  onRegenerate,
  onSpeak,
  onFeedback,
}: ClaudeMessageProps) {
  const [copied, setCopied] = useState(false);
  const [showThinking, setShowThinking] = useState(false);
  const [feedback, setFeedback] = useState<"up" | "down" | null>(null);

  const handleCopy = () => {
    if (!copyText) return;
    void navigator.clipboard?.writeText(copyText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleFeedback = (rating: "up" | "down") => {
    const next = feedback === rating ? null : rating;
    setFeedback(next);
    if (next) onFeedback?.(next);
  };

  if (role === "user") {
    return (
      <div
        className="c-chat-column mb-1 mt-[var(--c-turn-gap,24px)] flex justify-end first:mt-0"
        data-testid="claude-user-message"
      >
        <div className="max-w-[78%] rounded-[14px] border border-[var(--c-border)] bg-[var(--c-bg-user-bubble)] px-4 py-2.5 text-[15px] leading-[1.5] text-[var(--c-text)]">
          {content}
        </div>
      </div>
    );
  }

  const showActions = !streaming && (copyText || onRegenerate || onSpeak || onFeedback || timestamp);

  return (
    <article
      className="c-chat-column group py-1 text-[15.5px] leading-[1.68] text-[var(--c-text)]"
      data-testid="claude-assistant-message"
      data-is-streaming={streaming ? "true" : "false"}
    >
      <h3 className="sr-only">{streaming ? "Assistant responding" : "Assistant response"}</h3>
      <div className="flex flex-col gap-[var(--c-assistant-gap,20px)]">
      {progressLabel && (
        <div
          className={`-my-1.5 flex h-7 items-center text-[13.5px] leading-[21px] ${streaming ? "c-progress-text font-medium" : "text-[var(--c-text-muted)]"}`}
          data-testid="claude-progress-label"
        >
          {progressLabel}
        </div>
      )}

      {thinkingSummary && (
        <div className="-my-1.5">
          <button
            type="button"
            aria-expanded={showThinking}
            onClick={() => setShowThinking((v) => !v)}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-[13.5px] leading-[21px] text-[var(--c-text-muted)] transition-colors hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)]"
          >
            {showThinking ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
            <span>Reasoning summary</span>
          </button>
          {showThinking && (
            <div className="mt-1.5 divide-y divide-[var(--c-border)] rounded-xl border border-[var(--c-border)] bg-[var(--c-bg-sidebar)] text-[13px] leading-relaxed text-[var(--c-text-secondary)]">
              <div className="px-3.5 py-2.5">{thinkingSummary}</div>
            </div>
          )}
        </div>
      )}

      {toolActivity.length > 0 && (
        <div className="-my-1.5 flex flex-wrap gap-1.5">
          {toolActivity.map((tool, idx) => (
            <span
              key={`${tool.name}-${idx}`}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] ${
                tool.status === "error"
                  ? "border-danger/30 bg-danger/10 text-danger"
                  : tool.status === "running"
                    ? "border-[var(--c-accent)]/35 bg-[var(--c-accent)]/10 text-[var(--c-accent)]"
                    : "border-[var(--c-border)] bg-[var(--c-bg-sidebar)] text-[var(--c-text-secondary)]"
              }`}
            >
              <Wrench className={`size-3 ${tool.status === "running" ? "animate-pulse" : ""}`} />
              <span>{tool.name}</span>
            </span>
          ))}
        </div>
      )}

      <div className="min-w-0 space-y-3">
        {content}
        {streaming && (
          <span
            aria-label="Streaming response"
            className="inline-block h-4 w-1.5 animate-pulse rounded-sm bg-[var(--c-accent)] align-middle"
          />
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-[13px] text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {citations.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {citations.map((c, i) => (
            <a
              key={`${c.url}-${i}`}
              href={c.url}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-[var(--c-border)] bg-[var(--c-bg-surface)] px-2.5 py-0.5 text-[11.5px] text-[var(--c-text-secondary)] hover:border-[var(--c-border-strong)] hover:text-[var(--c-text)]"
            >
              {c.title}
            </a>
          ))}
        </div>
      )}
      </div>

      {streaming ? (
        <div
          aria-hidden="true"
          data-testid="claude-actions-placeholder"
          className="invisible pointer-events-none mt-[var(--c-actions-gap,8px)] h-7"
        />
      ) : showActions ? (
        <div className="mt-[var(--c-actions-gap,8px)] flex h-7 items-center gap-0.5 text-[var(--c-text-muted)]">
          {copyText && (
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy message"
              title="Copy"
              className="flex size-7 items-center justify-center rounded-md transition-colors hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)]"
            >
              {copied ? <Check className="size-3.5" strokeWidth={1.75} /> : <Copy className="size-3.5" strokeWidth={1.75} />}
            </button>
          )}
          {onSpeak && (
            <button
              type="button"
              onClick={onSpeak}
              aria-label="Read aloud"
              title="Read aloud"
              className="flex size-7 items-center justify-center rounded-md transition-colors hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)]"
            >
              <Volume2 className="size-3.5" strokeWidth={1.75} />
            </button>
          )}
          {onFeedback && (
            <>
              <button
                type="button"
                onClick={() => handleFeedback("up")}
                aria-label="Good response"
                aria-pressed={feedback === "up"}
                title="Good response"
                className={`flex size-7 items-center justify-center rounded-md transition-colors hover:bg-[var(--c-bg-hover)] ${
                  feedback === "up" ? "text-[var(--c-accent)]" : "hover:text-[var(--c-text)]"
                }`}
              >
                <ThumbsUp className="size-3.5" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={() => handleFeedback("down")}
                aria-label="Bad response"
                aria-pressed={feedback === "down"}
                title="Bad response"
                className={`flex size-7 items-center justify-center rounded-md transition-colors hover:bg-[var(--c-bg-hover)] ${
                  feedback === "down" ? "text-[var(--c-accent)]" : "hover:text-[var(--c-text)]"
                }`}
              >
                <ThumbsDown className="size-3.5" strokeWidth={1.75} />
              </button>
            </>
          )}
          {onRegenerate && (
            <button
              type="button"
              onClick={onRegenerate}
              aria-label="Regenerate response"
              title="Retry"
              className="flex size-7 items-center justify-center rounded-md transition-colors hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)]"
            >
              <RotateCcw className="size-3.5" strokeWidth={1.75} />
            </button>
          )}
          {timestamp && (
            <span className="ml-2 text-[11.5px] text-[var(--c-text-muted)]">{timestamp}</span>
          )}
        </div>
      ) : null}
    </article>
  );
}
