"use client";

import { useMemo, useState } from "react";
import {
  FolderKanban,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Search,
  Settings,
  Trash2,
} from "lucide-react";

export interface ClaudeSidebarConversation {
  id: string;
  title: string;
  updatedAt: string;
  group?: "Today" | "Previous 7 days" | "Older";
}

export interface ClaudeSidebarProject {
  id: string;
  name: string;
}

export interface ClaudeSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  conversations: ClaudeSidebarConversation[];
  projects?: ClaudeSidebarProject[];
  activeConversationId?: string | null;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation?: (id: string, title: string) => void;
  onDeleteConversation?: (id: string) => void;
  onSelectProject?: (id: string) => void;
  onOpenSettings: () => void;
}

export function ClaudeSidebar({
  collapsed,
  onToggleCollapse,
  conversations,
  projects = [],
  activeConversationId,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onSelectProject,
  onOpenSettings,
}: ClaudeSidebarProps) {
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? conversations.filter((c) => c.title.toLowerCase().includes(q)) : conversations;
  }, [conversations, query]);

  const grouped = useMemo(() => {
    const buckets: Record<string, ClaudeSidebarConversation[]> = {
      Today: [],
      "Previous 7 days": [],
      Older: [],
    };
    for (const c of filtered) {
      const key = c.group ?? "Today";
      (buckets[key] ??= []).push(c);
    }
    return Object.entries(buckets).filter(([, items]) => items.length > 0);
  }, [filtered]);

  return (
    <div className="flex h-full min-h-0 flex-col px-2 py-2.5" data-testid="claude-sidebar">
      <div className={`flex items-center ${collapsed ? "justify-center" : "justify-between px-1.5"} pb-2`}>
        {!collapsed && (
          <span className="font-display text-[17px] font-medium tracking-[-0.015em] text-[var(--c-text)]">
            Studio
          </span>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="flex size-8 items-center justify-center rounded-lg text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)]"
        >
          {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
        </button>
      </div>

      <button
        type="button"
        onClick={onNewChat}
        aria-label="New chat"
        className={`mb-2 flex h-9 items-center gap-2 rounded-lg px-2 text-[13px] font-medium text-[var(--c-text)] transition-colors hover:bg-[var(--c-bg-hover)] ${
          collapsed ? "justify-center" : ""
        }`}
      >
        <span className="flex size-6 items-center justify-center rounded-full bg-[var(--c-accent)] text-[var(--c-accent-ink)]">
          <MessageSquarePlus className="size-3.5" />
        </span>
        {!collapsed && <span>New chat</span>}
      </button>

      {!collapsed && (
        <div className="relative mb-3 px-0.5">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--c-text-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats"
            aria-label="Search conversations"
            className="h-8 w-full rounded-lg border border-[var(--c-border)] bg-[var(--c-bg-surface)] pl-8 pr-2.5 text-[12.5px] text-[var(--c-text)] placeholder:text-[var(--c-text-muted)] focus:border-[var(--c-border-strong)] focus:outline-none"
          />
        </div>
      )}

      {!collapsed && (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-0.5">
          {projects.length > 0 && (
            <div>
              <p className="mb-1 px-2 text-[11px] font-medium text-[var(--c-text-muted)]">Projects</p>
              <div className="space-y-0.5">
                {projects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectProject?.(p.id)}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)]"
                  >
                    <FolderKanban className="size-3.5 shrink-0" />
                    <span className="truncate">{p.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {grouped.map(([label, items]) => (
            <div key={label}>
              <p className="mb-1 px-2 text-[11px] font-medium text-[var(--c-text-muted)]">{label}</p>
              <div className="space-y-0.5">
                {items.map((c) => {
                  const active = c.id === activeConversationId;
                  return (
                    <div
                      key={c.id}
                      className={`group flex items-center gap-1 rounded-lg px-2 py-1.5 text-[13px] transition-colors ${
                        active
                          ? "bg-[var(--c-bg-active)] font-medium text-[var(--c-text)]"
                          : "text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)]"
                      }`}
                    >
                      {editingId === c.id ? (
                        <input
                          type="text"
                          value={draftTitle}
                          autoFocus
                          onChange={(e) => setDraftTitle(e.target.value)}
                          onBlur={() => {
                            if (draftTitle.trim()) onRenameConversation?.(c.id, draftTitle.trim());
                            setEditingId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              if (draftTitle.trim()) onRenameConversation?.(c.id, draftTitle.trim());
                              setEditingId(null);
                            } else if (e.key === "Escape") {
                              setEditingId(null);
                            }
                          }}
                          className="min-w-0 flex-1 rounded bg-[var(--c-bg-surface)] px-1.5 py-0.5 text-[12.5px] text-[var(--c-text)] focus:outline-none"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelectConversation(c.id)}
                          className="min-w-0 flex-1 truncate text-left"
                        >
                          {c.title || "Untitled conversation"}
                        </button>
                      )}
                      {onRenameConversation && editingId !== c.id && (
                        <button
                          type="button"
                          aria-label={`Rename ${c.title}`}
                          onClick={() => {
                            setDraftTitle(c.title);
                            setEditingId(c.id);
                          }}
                          className="hidden rounded p-1 text-[var(--c-text-muted)] hover:text-[var(--c-text)] group-hover:flex"
                        >
                          <Pencil className="size-3" />
                        </button>
                      )}
                      {onDeleteConversation && editingId !== c.id && (
                        <button
                          type="button"
                          aria-label={`Delete ${c.title}`}
                          onClick={() => onDeleteConversation(c.id)}
                          className="hidden rounded p-1 text-[var(--c-text-muted)] hover:text-danger group-hover:flex"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {collapsed && <div className="flex-1" />}

      <button
        type="button"
        onClick={onOpenSettings}
        aria-label="Settings"
        className={`mt-2 flex h-9 items-center gap-2 rounded-lg px-2 text-[13px] text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)] ${
          collapsed ? "justify-center" : ""
        }`}
      >
        <Settings className="size-4 shrink-0" />
        {!collapsed && <span>Settings</span>}
      </button>
    </div>
  );
}
