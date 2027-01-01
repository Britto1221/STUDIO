"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export type ClaudeEffortLevel = "Low" | "Medium" | "High" | "Extra High";
export type ClaudeExecutionMode = "Manual" | "Auto";

export interface ClaudeModelOption {
  id: string;
  label: string;
  description?: string;
}

export interface ClaudeModelSelectorProps {
  models: ClaudeModelOption[];
  selectedModelId: string;
  onSelectModel: (id: string) => void;
  effort?: ClaudeEffortLevel;
  onSelectEffort?: (effort: ClaudeEffortLevel) => void;
  mode?: ClaudeExecutionMode;
  onSelectMode?: (mode: ClaudeExecutionMode) => void;
  disabled?: boolean;
}

const EFFORT_LEVELS: ClaudeEffortLevel[] = ["Low", "Medium", "High", "Extra High"];
const MODES: ClaudeExecutionMode[] = ["Manual", "Auto"];

export function ClaudeModelSelector({
  models,
  selectedModelId,
  onSelectModel,
  effort = "Medium",
  onSelectEffort,
  mode = "Manual",
  onSelectMode,
  disabled = false,
}: ClaudeModelSelectorProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = models.find((m) => m.id === selectedModelId) ?? models[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!selected) return null;

  return (
    <div ref={rootRef} className="relative inline-flex items-center" data-testid="claude-model-selector">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-[12.5px] transition-colors hover:bg-[var(--c-bg-hover)] disabled:opacity-50"
      >
        <span className="font-medium text-[var(--c-text)]">{selected.label}</span>
        {onSelectEffort && <span className="text-[var(--c-text-muted)]">{effort}</span>}
        {onSelectMode && <span className="text-[var(--c-text-secondary)]">{mode}</span>}
        <ChevronDown className="size-3 text-[var(--c-text-muted)]" />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Model selection"
          className="absolute bottom-full right-0 z-50 mb-2 w-[264px] rounded-[14px] border border-[var(--c-border-strong)] bg-[var(--c-bg-surface-elevated,var(--c-bg-surface))] p-1.5 shadow-[var(--c-shadow-popover,0_12px_32px_rgba(0,0,0,0.35))]"
        >
          <div className="px-2 pb-1 pt-1 text-[11px] font-medium text-[var(--c-text-muted)]">Model</div>
          <div className="space-y-0.5">
            {models.map((m) => {
              const active = m.id === selected.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onSelectModel(m.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-start justify-between gap-2 rounded-[10px] px-2.5 py-2 text-left transition-colors ${
                    active ? "bg-[var(--c-bg-active)]" : "hover:bg-[var(--c-bg-hover)]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-[var(--c-text)]">{m.label}</div>
                    {m.description && (
                      <div className="mt-0.5 text-[11.5px] leading-snug text-[var(--c-text-muted)]">
                        {m.description}
                      </div>
                    )}
                  </div>
                  {active && <Check className="mt-0.5 size-3.5 shrink-0 text-[var(--c-accent)]" />}
                </button>
              );
            })}
          </div>

          {onSelectEffort && (
            <div className="mt-1.5 border-t border-[var(--c-border)] px-2 pb-1.5 pt-2">
              <div className="mb-1.5 text-[11px] font-medium text-[var(--c-text-muted)]">Reasoning effort</div>
              <div className="grid grid-cols-3 gap-1 rounded-[10px] border border-[var(--c-border)] bg-[var(--c-bg-sidebar)] p-0.5">
                {EFFORT_LEVELS.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    aria-pressed={effort === lvl}
                    onClick={() => onSelectEffort(lvl)}
                    className={`rounded-[7px] py-1 text-[11.5px] font-medium transition-colors ${
                      effort === lvl
                        ? "bg-[var(--c-bg-surface)] text-[var(--c-text)] shadow-sm"
                        : "text-[var(--c-text-muted)] hover:text-[var(--c-text)]"
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
          )}

          {onSelectMode && (
            <div className="mt-1 border-t border-[var(--c-border)] px-2 pb-1.5 pt-2">
              <div className="mb-1.5 text-[11px] font-medium text-[var(--c-text-muted)]">Execution mode</div>
              <div className="grid grid-cols-2 gap-1 rounded-[10px] border border-[var(--c-border)] bg-[var(--c-bg-sidebar)] p-0.5">
                {MODES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={mode === m}
                    onClick={() => onSelectMode(m)}
                    className={`rounded-[7px] py-1 text-[11.5px] font-medium transition-colors ${
                      mode === m
                        ? "bg-[var(--c-bg-surface)] text-[var(--c-text)] shadow-sm"
                        : "text-[var(--c-text-muted)] hover:text-[var(--c-text)]"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
