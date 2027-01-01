"use client";

import { ArrowDown } from "lucide-react";

export interface ClaudeJumpToLatestProps {
  visible: boolean;
  streaming?: boolean;
  onJump: (fromKeyboard: boolean) => void;
}

/**
 * Independently implemented floating jump-to-latest control anchored on the
 * top edge of the composer dock (zero-height wrapper + bottom fade gradient).
 */
export function ClaudeJumpToLatest({
  visible,
  streaming = false,
  onJump,
}: ClaudeJumpToLatestProps) {
  return (
    <div className="relative h-0" data-testid="claude-jump-holder">
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[var(--c-bg-app)] to-transparent transition-[opacity,visibility] duration-150 ease-out motion-reduce:transition-none ${
          visible ? "visible opacity-100" : "invisible opacity-0"
        }`}
      />
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-5 z-10 flex justify-center transition-[opacity,visibility,transform] duration-150 ease-out motion-reduce:transition-none ${
          visible ? "visible translate-y-0 opacity-100" : "invisible translate-y-1 opacity-0"
        }`}
      >
        <button
          type="button"
          onClick={(e) => onJump(e.detail === 0)}
          aria-label={streaming ? "Jump to live response" : "Jump to latest message"}
          data-testid="claude-jump-to-latest"
          tabIndex={visible ? 0 : -1}
          className="pointer-events-auto relative flex size-8 items-center justify-center rounded-full border border-[var(--c-border-strong)] bg-[var(--c-bg-surface)] text-[var(--c-text-secondary)] shadow-md transition-colors hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--c-accent)]"
        >
          <ArrowDown className="size-4" strokeWidth={1.75} />
          {streaming && (
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -top-0.5 size-2 animate-pulse rounded-full bg-[var(--c-accent)]"
            />
          )}
        </button>
      </div>
    </div>
  );
}
