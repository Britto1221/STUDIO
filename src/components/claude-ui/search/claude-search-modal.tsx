"use client";

import { useEffect, useMemo, useState } from "react";
import { Box, CornerDownLeft, FolderKanban, MessageSquare, Search, X } from "lucide-react";

export type SearchItemKind = "artifact" | "chat" | "project";

export interface ClaudeSearchItem {
  id: string;
  title: string;
  kind: SearchItemKind;
  subtitle?: string;
  updatedAt?: string;
  previewText?: string;
}

export interface ClaudeSearchModalProps {
  open: boolean;
  items: ClaudeSearchItem[];
  onClose: () => void;
  onSelect: (item: ClaudeSearchItem) => void;
}

const TABS: Array<{ id: "all" | SearchItemKind; label: string }> = [
  { id: "all", label: "All" },
  { id: "artifact", label: "Artifacts" },
  { id: "chat", label: "Chats" },
  { id: "project", label: "Projects" },
];

export function ClaudeSearchModal({ open, items, onClose, onSelect }: ClaudeSearchModalProps) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"all" | SearchItemKind>("all");
  const [activeIndex, setActiveIndex] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (tab !== "all" && item.kind !== tab) return false;
      if (!q) return true;
      return item.title.toLowerCase().includes(q) || (item.subtitle ?? "").toLowerCase().includes(q);
    });
  }, [items, query, tab]);

  const safeIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : -1;
  const activeItem = safeIndex >= 0 ? filtered[safeIndex] : null;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown" && filtered.length > 0) {
        e.preventDefault();
        setActiveIndex((i) => (i + 1) % filtered.length);
      } else if (e.key === "ArrowUp" && filtered.length > 0) {
        e.preventDefault();
        setActiveIndex((i) => (i - 1 + filtered.length) % filtered.length);
      } else if (e.key === "Enter" && activeItem) {
        e.preventDefault();
        onSelect(activeItem);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, filtered, activeItem, onClose, onSelect]);

  if (!open) return null;

  const KindIcon = ({ kind }: { kind: SearchItemKind }) =>
    kind === "artifact" ? (
      <Box className="size-4 shrink-0 text-[var(--c-text-muted)]" />
    ) : kind === "project" ? (
      <FolderKanban className="size-4 shrink-0 text-[var(--c-text-muted)]" />
    ) : (
      <MessageSquare className="size-4 shrink-0 text-[var(--c-text-muted)]" />
    );

  return (
    <div
      className="claude-ui-root fixed inset-0 z-50 flex items-start justify-center bg-black/55 px-4 pt-[12vh] backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Search workspace"
      data-testid="claude-search-modal"
    >
      <div className="flex w-full max-w-[780px] flex-col overflow-hidden rounded-[16px] border border-[var(--c-border-strong)] bg-[var(--c-bg-surface)] text-[var(--c-text)] shadow-2xl">
        {/* Search Input */}
        <div className="flex items-center gap-2.5 border-b border-[var(--c-border)] px-4 py-3">
          <Search className="size-4 shrink-0 text-[var(--c-text-muted)]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Search"
            aria-label="Search"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-[var(--c-text)] placeholder:text-[var(--c-text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="flex size-7 items-center justify-center rounded-lg text-[var(--c-text-muted)] hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)]"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1 border-b border-[var(--c-border)] px-4 py-2">
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setActiveIndex(0);
                }}
                aria-pressed={active}
                className={`rounded-md px-2.5 py-1 text-[12.5px] transition-colors ${
                  active
                    ? "bg-[var(--c-bg-active)] font-medium text-[var(--c-text)]"
                    : "text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)]"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Results + Right Preview Card */}
        <div className="grid max-h-[360px] min-h-[220px] grid-cols-1 md:grid-cols-[1fr_240px]">
          <div className="overflow-y-auto p-2">
            {filtered.length === 0 ? (
              <p className="px-3 py-8 text-center text-[13px] text-[var(--c-text-muted)]">No matching items found.</p>
            ) : (
              filtered.map((item, idx) => {
                const selected = idx === safeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => onSelect(item)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[13.5px] transition-colors ${
                      selected
                        ? "bg-[var(--c-bg-active)] text-[var(--c-text)]"
                        : "text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-hover)]"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <KindIcon kind={item.kind} />
                      <span className="truncate">{item.title}</span>
                    </span>
                    {selected ? (
                      <CornerDownLeft className="size-3.5 shrink-0 text-[var(--c-text-muted)]" />
                    ) : (
                      item.updatedAt && <span className="shrink-0 text-[11px] text-[var(--c-text-muted)]">{item.updatedAt}</span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          <div className="hidden border-l border-[var(--c-border)] bg-[var(--c-bg-sidebar)] p-4 md:flex md:flex-col md:justify-center">
            {activeItem ? (
              <div className="space-y-2">
                <div className="flex h-28 items-center justify-center rounded-xl border border-[var(--c-border)] bg-[var(--c-bg-surface)] text-[12px] text-[var(--c-text-muted)]">
                  {activeItem.previewText ?? activeItem.kind}
                </div>
                <p className="truncate text-[13px] font-medium text-[var(--c-text)]">{activeItem.title}</p>
                <p className="text-[11.5px] text-[var(--c-text-muted)]">
                  {activeItem.subtitle ?? activeItem.kind}
                  {activeItem.updatedAt ? ` · ${activeItem.updatedAt}` : ""}
                </p>
              </div>
            ) : (
              <p className="text-center text-[12px] text-[var(--c-text-muted)]">Select an item to preview</p>
            )}
          </div>
        </div>

        {/* Keyboard Legend Footer */}
        <div className="flex flex-wrap items-center gap-4 border-t border-[var(--c-border)] bg-[var(--c-bg-sidebar)] px-4 py-2 text-[11.5px] text-[var(--c-text-muted)]">
          <span>
            Close <kbd className="rounded border border-[var(--c-border)] px-1 py-0.5 text-[10.5px]">Esc</kbd>
          </span>
          <span>
            Navigate <kbd className="rounded border border-[var(--c-border)] px-1 py-0.5 text-[10.5px]">↑</kbd>{" "}
            <kbd className="rounded border border-[var(--c-border)] px-1 py-0.5 text-[10.5px]">↓</kbd>
          </span>
          <span>
            Open <kbd className="rounded border border-[var(--c-border)] px-1 py-0.5 text-[10.5px]">↵</kbd>
          </span>
        </div>
      </div>
    </div>
  );
}
