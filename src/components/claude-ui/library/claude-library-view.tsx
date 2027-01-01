"use client";

import { useMemo, useState } from "react";
import {
  Code2,
  FileSpreadsheet,
  FileText,
  LayoutGrid,
  List,
  Palette,
  Presentation,
  Search,
  Shapes,
} from "lucide-react";

export interface ClaudeLibraryItem {
  id: string;
  title: string;
  category: "artifact" | "chat";
  typeLabel?: string;
  updatedAt: string;
  previewLabel?: string;
}

export interface ClaudeLibraryViewProps {
  items: ClaudeLibraryItem[];
  onOpenItem: (item: ClaudeLibraryItem) => void;
  onCreateType?: (kind: string) => void;
}

const CREATE_TILES = [
  { id: "docs", label: "Docs", icon: FileText, bg: "bg-[#1e3a5f] text-[#7cc4ff]" },
  { id: "slides", label: "Slides", icon: Presentation, bg: "bg-[#5a2d18] text-[#f5a97f]" },
  { id: "sheets", label: "Sheets", icon: FileSpreadsheet, bg: "bg-[#173f26] text-[#7fd99b]" },
  { id: "design", label: "Design", icon: Palette, bg: "bg-[#38275d] text-[#c4b5fd]" },
  { id: "whiteboard", label: "Whiteboard", icon: Shapes, bg: "bg-[#571d3c] text-[#f9a8d4]" },
  { id: "custom", label: "Make your own", icon: Code2, bg: "bg-[#2d2d2a] text-[#e6e4dd]" },
] as const;

export function ClaudeLibraryView({ items, onOpenItem, onCreateType }: ClaudeLibraryViewProps) {
  const [tab, setTab] = useState<"recents" | "artifacts" | "chats">("artifacts");
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (tab === "artifacts" && item.category !== "artifact") return false;
      if (tab === "chats" && item.category !== "chat") return false;
      if (!q) return true;
      return item.title.toLowerCase().includes(q) || (item.typeLabel ?? "").toLowerCase().includes(q);
    });
  }, [items, tab, query]);

  return (
    <div
      className="claude-ui-root mx-auto w-full max-w-[1040px] space-y-6 bg-[var(--c-bg-app)] px-6 py-8 text-[var(--c-text)]"
      data-testid="claude-library-view"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-[32px] font-normal tracking-[-0.02em] text-[var(--c-text)]">
          Your library
        </h1>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--c-text-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              aria-label="Search library"
              className="h-8 w-44 rounded-lg border border-[var(--c-border)] bg-[var(--c-bg-surface)] pl-8 pr-2.5 text-[12.5px] text-[var(--c-text)] placeholder:text-[var(--c-text-muted)] focus:border-[var(--c-border-strong)] focus:outline-none sm:w-56"
            />
          </div>
          <div className="inline-flex rounded-lg border border-[var(--c-border)] bg-[var(--c-bg-surface)] p-0.5">
            <button
              type="button"
              onClick={() => setLayout("grid")}
              aria-label="Grid view"
              aria-pressed={layout === "grid"}
              className={`rounded-md p-1.5 ${layout === "grid" ? "bg-[var(--c-bg-active)] text-[var(--c-text)]" : "text-[var(--c-text-muted)]"}`}
            >
              <LayoutGrid className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setLayout("list")}
              aria-label="List view"
              aria-pressed={layout === "list"}
              className={`rounded-md p-1.5 ${layout === "list" ? "bg-[var(--c-bg-active)] text-[var(--c-text)]" : "text-[var(--c-text-muted)]"}`}
            >
              <List className="size-3.5" />
            </button>
          </div>
          {onCreateType && (
            <button
              type="button"
              onClick={() => onCreateType("custom")}
              className="h-8 rounded-lg bg-[var(--c-text)] px-3 text-[12.5px] font-medium text-[var(--c-bg-app)] hover:opacity-90"
            >
              New
            </button>
          )}
        </div>
      </div>

      {/* Underline Tabs */}
      <div className="flex items-center gap-6 border-b border-[var(--c-border)] text-[13.5px]">
        {(["recents", "artifacts", "chats"] as const).map((t) => {
          const active = tab === t;
          return (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              aria-pressed={active}
              className={`border-b-2 pb-2.5 capitalize transition-colors ${
                active
                  ? "border-[var(--c-text)] font-medium text-[var(--c-text)]"
                  : "border-transparent text-[var(--c-text-secondary)] hover:text-[var(--c-text)]"
              }`}
            >
              {t}
            </button>
          );
        })}
      </div>

      {/* Make something new tiles */}
      {tab === "artifacts" && (
        <div className="space-y-3">
          <p className="text-[12.5px] text-[var(--c-text-muted)]">Make something new</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
            {CREATE_TILES.map((tile) => {
              const Icon = tile.icon;
              return (
                <button
                  key={tile.id}
                  type="button"
                  onClick={() => onCreateType?.(tile.id)}
                  className="group flex flex-col items-start gap-2 text-left"
                >
                  <div
                    className={`flex h-20 w-full items-center justify-center rounded-xl border border-white/10 transition-transform group-hover:scale-[1.02] ${tile.bg}`}
                  >
                    <Icon className="size-6" />
                  </div>
                  <span className="text-[12.5px] text-[var(--c-text-secondary)] group-hover:text-[var(--c-text)]">
                    {tile.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Grid or List Items */}
      {filtered.length === 0 ? (
        <p className="py-12 text-center text-[13.5px] text-[var(--c-text-muted)]">No library items match your filter.</p>
      ) : layout === "grid" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="claude-library-grid">
          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpenItem(item)}
              className="flex flex-col rounded-xl border border-[var(--c-border)] bg-[var(--c-bg-surface)] p-3 text-left transition-colors hover:border-[var(--c-border-strong)]"
            >
              <div className="mb-3 flex h-32 w-full items-center justify-center rounded-lg border border-[var(--c-border)] bg-[var(--c-bg-sidebar)] text-[12px] text-[var(--c-text-muted)]">
                {item.previewLabel ?? item.typeLabel ?? item.category}
              </div>
              <p className="truncate text-[13.5px] font-medium text-[var(--c-text)]">{item.title}</p>
              <p className="mt-0.5 text-[11.5px] text-[var(--c-text-muted)]">{item.updatedAt}</p>
            </button>
          ))}
        </div>
      ) : (
        <div className="divide-y divide-[var(--c-border)] rounded-xl border border-[var(--c-border)] bg-[var(--c-bg-surface)]" data-testid="claude-library-list">
          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpenItem(item)}
              className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors hover:bg-[var(--c-bg-hover)]"
            >
              <div className="min-w-0">
                <p className="truncate text-[13.5px] font-medium text-[var(--c-text)]">{item.title}</p>
                <p className="text-[11.5px] text-[var(--c-text-muted)]">
                  {item.typeLabel ?? item.category} · {item.updatedAt}
                </p>
              </div>
              <div className="flex h-10 w-16 shrink-0 items-center justify-center rounded-md border border-[var(--c-border)] bg-[var(--c-bg-sidebar)] text-[10px] text-[var(--c-text-muted)]">
                {item.previewLabel ?? "View"}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
