"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ArrowUp, AudioLines, Mic, Plus, Square, X } from "lucide-react";
import { escapeAction, idleEscapeBlurs, isComposingEvent } from "./composer-keys";

export interface ClaudeComposerAttachment {
  id: string;
  name: string;
}

export interface ClaudeComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop?: () => void;
  onAttach?: () => void;
  onDropFiles?: (files: FileList) => void;
  onRemoveAttachment?: (id: string) => void;
  onVoiceDictate?: () => void;
  onVoiceMode?: () => void;
  voiceActive?: boolean;
  attachments?: ClaudeComposerAttachment[];
  projectSelector?: ReactNode;
  modelSelector?: ReactNode;
  footerNote?: string;
  variant?: "home" | "compact";
  streaming?: boolean;
  disabled?: boolean;
  placeholder?: string;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
}

export function ClaudeComposer({
  value,
  onChange,
  onSubmit,
  onStop,
  onAttach,
  onDropFiles,
  onRemoveAttachment,
  onVoiceDictate,
  onVoiceMode,
  voiceActive = false,
  attachments = [],
  projectSelector,
  modelSelector,
  footerNote,
  variant = "home",
  streaming = false,
  disabled = false,
  placeholder,
  inputRef,
}: ClaudeComposerProps) {
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = inputRef ?? internalRef;
  const [dragActive, setDragActive] = useState(false);
  const stopLatchedRef = useRef(false);
  useEffect(() => {
    if (!streaming) stopLatchedRef.current = false;
  }, [streaming]);
  const hasContent = value.trim().length > 0 || attachments.length > 0;
  const canSend = !disabled && !streaming && hasContent;
  const isCompact = variant === "compact";
  const resolvedPlaceholder = placeholder ?? (isCompact ? "Reply" : "How can I help you today?");

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape") {
      const action = escapeAction({
        event: e,
        running: streaming,
        stopLatched: stopLatchedRef.current,
      });
      if (action === "swallow") {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (action === "stop") {
        e.preventDefault();
        stopLatchedRef.current = true;
        onStop?.();
        return;
      }
      if (idleEscapeBlurs({ event: e, running: streaming })) {
        e.currentTarget.blur();
      }
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      if (isComposingEvent(e)) return;
      e.preventDefault();
      if (canSend) onSubmit();
    }
  };

  const handleInput = (next: string) => {
    onChange(next);
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(200, Math.max(isCompact ? 28 : 48, el.scrollHeight))}px`;
  };

  return (
    <div className="c-composer-zone pb-3 pt-1">
      <div
        onDragOver={(e) => {
          if (!onDropFiles || disabled) return;
          e.preventDefault();
          if (!dragActive) setDragActive(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setDragActive(false);
        }}
        onDrop={(e) => {
          if (!onDropFiles || disabled) return;
          e.preventDefault();
          setDragActive(false);
          if (e.dataTransfer.files?.length) onDropFiles(e.dataTransfer.files);
        }}
        className={`relative flex flex-col border bg-[var(--c-bg-surface)] shadow-[var(--c-shadow-composer)] transition-colors focus-within:border-[var(--c-border-strong)] ${
          dragActive ? "border-[var(--c-accent)] ring-2 ring-[var(--c-accent)]/25" : "border-[var(--c-border)]"
        } ${
          isCompact ? "rounded-[18px] px-3 py-2" : "rounded-[20px] px-4 pb-2.5 pt-3.5"
        }`}
        data-testid="claude-composer"
      >
        {dragActive && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-[inherit] bg-[var(--c-bg-surface)]/92 text-[13px] font-medium text-[var(--c-accent)]">
            Drop files to attach
          </div>
        )}
        {attachments.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {attachments.map((att) => (
              <span
                key={att.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--c-border)] bg-[var(--c-bg-sidebar)] px-2.5 py-1 text-[12px] text-[var(--c-text-secondary)]"
              >
                <span className="max-w-[160px] truncate">{att.name}</span>
                {onRemoveAttachment && (
                  <button
                    type="button"
                    aria-label={`Remove ${att.name}`}
                    onClick={() => onRemoveAttachment(att.id)}
                    className="rounded p-0.5 hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)]"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </span>
            ))}
          </div>
        )}

        {isCompact ? (
          <div className="flex items-center gap-2">
            {onAttach && (
              <button
                type="button"
                onClick={onAttach}
                disabled={disabled}
                aria-label="Attach files"
                className="flex size-8 shrink-0 items-center justify-center rounded-lg text-[var(--c-text-secondary)] transition-colors hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)] disabled:opacity-50"
              >
                <Plus className="size-[18px]" strokeWidth={1.75} />
              </button>
            )}
            <textarea
              ref={textareaRef}
              rows={1}
              value={value}
              disabled={disabled}
              onChange={(e) => handleInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={resolvedPlaceholder}
              aria-label="Message input"
              className="max-h-[200px] min-h-[28px] w-full resize-none bg-transparent py-1 text-[14.5px] leading-[1.45] text-[var(--c-text)] placeholder:text-[var(--c-text-muted)] focus:outline-none disabled:opacity-60"
            />
            <div className="flex shrink-0 items-center gap-1">
              {!hasContent && !streaming && onVoiceDictate && (
                <button
                  type="button"
                  onClick={onVoiceDictate}
                  disabled={disabled}
                  aria-label={voiceActive ? "Stop voice dictation" : "Voice dictation"}
                  aria-pressed={voiceActive}
                  className={`flex size-8 items-center justify-center rounded-lg transition-colors ${
                    voiceActive
                      ? "bg-[var(--c-accent)]/15 text-[var(--c-accent)]"
                      : "text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)]"
                  } disabled:opacity-50`}
                >
                  <Mic className={`size-4 ${voiceActive ? "animate-pulse" : ""}`} strokeWidth={1.75} />
                </button>
              )}
              {!hasContent && !streaming && onVoiceMode && (
                <button
                  type="button"
                  onClick={onVoiceMode}
                  disabled={disabled}
                  aria-label="Voice mode"
                  className="flex size-8 items-center justify-center rounded-lg text-[var(--c-text-secondary)] transition-colors hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)] disabled:opacity-50"
                >
                  <AudioLines className="size-4" strokeWidth={1.75} />
                </button>
              )}
              {streaming ? (
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="Stop generation"
                  className="flex size-8 items-center justify-center rounded-lg bg-[var(--c-text)] text-[var(--c-bg-surface)] transition-opacity hover:opacity-90"
                >
                  <Square className="size-3.5 fill-current" />
                </button>
              ) : (hasContent || (!onVoiceDictate && !onVoiceMode)) && (
                <button
                  type="button"
                  onClick={onSubmit}
                  disabled={!canSend}
                  aria-label="Send message"
                  className="flex size-8 items-center justify-center rounded-lg bg-[var(--c-accent)] text-[var(--c-accent-ink)] transition-colors hover:bg-[var(--c-accent-hover)] disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <ArrowUp className="size-4" strokeWidth={2} />
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <textarea
              ref={textareaRef}
              rows={2}
              value={value}
              disabled={disabled}
              onChange={(e) => handleInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={resolvedPlaceholder}
              aria-label="Message input"
              className="min-h-[48px] w-full resize-none bg-transparent text-[15px] leading-relaxed text-[var(--c-text)] placeholder:text-[var(--c-text-muted)] focus:outline-none disabled:opacity-60"
            />

            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {onAttach && (
                  <button
                    type="button"
                    onClick={onAttach}
                    disabled={disabled}
                    aria-label="Attach files"
                    className="flex size-8 items-center justify-center rounded-lg text-[var(--c-text-secondary)] transition-colors hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)] disabled:opacity-50"
                  >
                    <Plus className="size-[18px]" strokeWidth={1.75} />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1">
                {onVoiceDictate && (
                  <button
                    type="button"
                    onClick={onVoiceDictate}
                    disabled={disabled}
                    aria-label={voiceActive ? "Stop voice dictation" : "Voice dictation"}
                    aria-pressed={voiceActive}
                    className={`flex size-8 items-center justify-center rounded-lg transition-colors ${
                      voiceActive
                        ? "bg-[var(--c-accent)]/15 text-[var(--c-accent)]"
                        : "text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)]"
                    } disabled:opacity-50`}
                  >
                    <Mic className={`size-4 ${voiceActive ? "animate-pulse" : ""}`} strokeWidth={1.75} />
                  </button>
                )}
                {onVoiceMode && !hasContent && !streaming && (
                  <button
                    type="button"
                    onClick={onVoiceMode}
                    disabled={disabled}
                    aria-label="Voice mode"
                    className="flex size-8 items-center justify-center rounded-lg text-[var(--c-text-secondary)] transition-colors hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)] disabled:opacity-50"
                  >
                    <AudioLines className="size-4" strokeWidth={1.75} />
                  </button>
                )}
                {streaming ? (
                  <button
                    type="button"
                    onClick={onStop}
                    aria-label="Stop generation"
                    className="flex size-8 items-center justify-center rounded-lg bg-[var(--c-text)] text-[var(--c-bg-surface)] transition-opacity hover:opacity-90"
                  >
                    <Square className="size-3.5 fill-current" />
                  </button>
                ) : (hasContent || (!onVoiceDictate && !onVoiceMode)) && (
                  <button
                    type="button"
                    onClick={onSubmit}
                    disabled={!canSend}
                    aria-label="Send message"
                    className="flex size-8 items-center justify-center rounded-lg bg-[var(--c-accent)] text-[var(--c-accent-ink)] transition-colors hover:bg-[var(--c-accent-hover)] disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ArrowUp className="size-4" strokeWidth={2} />
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {(projectSelector || modelSelector || footerNote) && (
        <div className="mt-2 flex items-center justify-between gap-4 px-1">
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden text-[11.5px] text-[var(--c-text-muted)]">
            {projectSelector}
            {!projectSelector && footerNote && <span className="min-w-0 truncate">{footerNote}</span>}
          </div>
          <div className="flex shrink-0 items-center gap-1 whitespace-nowrap">{modelSelector}</div>
        </div>
      )}
    </div>
  );
}
