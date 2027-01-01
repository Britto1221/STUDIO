"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Brain, Cpu, Gauge, Palette, Search, Settings, User } from "lucide-react";

export interface ClaudeSettingsSection {
  id: "general" | "appearance" | "models" | "memory" | "usage" | "account";
  label: string;
  content: ReactNode;
}

export interface ClaudeSettingsShellProps {
  sections: ClaudeSettingsSection[];
  defaultSection?: ClaudeSettingsSection["id"];
}

const SECTION_ICON = {
  general: Settings,
  appearance: Palette,
  models: Cpu,
  memory: Brain,
  usage: Gauge,
  account: User,
} as const;

export function ClaudeSettingsShell({ sections, defaultSection }: ClaudeSettingsShellProps) {
  const [activeId, setActiveId] = useState<ClaudeSettingsSection["id"]>(
    defaultSection ?? sections[0]?.id ?? "general",
  );
  const [query, setQuery] = useState("");

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? sections.filter((s) => s.label.toLowerCase().includes(q)) : sections;
  }, [sections, query]);

  const current = sections.find((s) => s.id === activeId) ?? sections[0];

  return (
    <div
      className="claude-ui-root mx-auto w-full max-w-[960px] px-4 py-6 text-[var(--c-text)] md:px-6 md:py-8"
      data-testid="claude-settings-shell"
    >
      <div className="grid grid-cols-1 overflow-hidden rounded-[16px] border border-[var(--c-border)] bg-[var(--c-bg-surface)] md:min-h-[560px] md:grid-cols-[232px_1fr]">
        <aside className="flex flex-col border-b border-[var(--c-border)] bg-[var(--c-bg-sidebar)] p-3 md:border-b-0 md:border-r">
          <h1 className="mb-2.5 px-2 text-[15px] font-semibold tracking-[-0.01em] text-[var(--c-text)]">
            Settings
          </h1>
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--c-text-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              aria-label="Search settings"
              className="h-8 w-full rounded-lg border border-[var(--c-border)] bg-[var(--c-bg-surface)] pl-8 pr-2.5 text-[12.5px] text-[var(--c-text)] placeholder:text-[var(--c-text-muted)] focus:border-[var(--c-border-strong)] focus:outline-none"
            />
          </div>
          <nav aria-label="Settings sections" className="flex flex-row gap-1 overflow-x-auto md:flex-col">
            {filteredSections.map((section) => {
              const Icon = SECTION_ICON[section.id];
              const active = section.id === current?.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => setActiveId(section.id)}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-8 shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] transition-colors ${
                    active
                      ? "bg-[var(--c-bg-active)] font-medium text-[var(--c-text)]"
                      : "text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)]"
                  }`}
                >
                  <Icon className="size-4 shrink-0" strokeWidth={active ? 2 : 1.75} />
                  <span>{section.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="min-w-0 p-5 md:p-7">
          {current && (
            <>
              <h2 className="mb-5 text-[18px] font-medium tracking-[-0.015em] text-[var(--c-text)]">
                {current.label}
              </h2>
              <div className="space-y-4">{current.content}</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
