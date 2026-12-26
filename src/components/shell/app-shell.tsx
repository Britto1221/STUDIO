"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  BookOpen,
  Box,
  LogOut,
  Menu,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { ConversationRow } from "@/types/db";
import { cn } from "@/lib/utils";
import { CommandPalette, openCommandPalette } from "./command-palette";
import { isActive, NAV, SETTINGS_NAV } from "./nav";
import { Mark } from "./mark";

const SECONDARY_LINKS = [
  { href: "/app/creations", label: "Creations", icon: Box },
  { href: "/app/references", label: "References", icon: BookOpen },
] as const;

type SidebarProps = {
  isMobile?: boolean;
  collapsed: boolean;
  pathname: string;
  activeConversationId?: string;
  recentChats: ConversationSummary[];
  displayName: string;
  signOut: () => Promise<void>;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onDeleteConversation: (id: string) => void;
  onRenameConversation: (conversation: ConversationSummary) => void;
};

type ConversationSummary = Pick<ConversationRow, "id" | "title">;

function SidebarContent({
  isMobile = false,
  collapsed,
  pathname,
  activeConversationId,
  recentChats,
  displayName,
  signOut,
  onToggleCollapse,
  onCloseMobile,
  onDeleteConversation,
  onRenameConversation,
}: SidebarProps) {
  const compact = !isMobile && collapsed;
  const allNavItems = [
    ...NAV,
    ...SECONDARY_LINKS,
  ];

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto">
      <div className={cn("flex h-16 shrink-0 items-center px-3", compact ? "justify-center" : "justify-between")}>
        {!compact ? (
          <Link href="/app" onClick={onCloseMobile} className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-surface">
            <Mark className="size-5 text-ink" />
            <span className="font-display text-[19px] font-medium tracking-[-0.01em] text-ink">Studio</span>
          </Link>
        ) : null}
        {isMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            className="flex size-9 items-center justify-center rounded-full text-ink-muted hover:bg-surface"
            aria-label="Close navigation menu"
          >
            <X className="size-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="flex size-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface hover:text-ink"
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </button>
        )}
      </div>

      <div className="space-y-1.5 px-2.5">
        <Link
          href="/app"
          onClick={onCloseMobile}
          className={cn(
              "flex min-h-10 items-center gap-2.5 rounded-lg border border-line bg-raised px-3 py-2 text-[13px] font-medium text-ink hover:bg-matcha/45",
            compact && "justify-center px-0",
          )}
          aria-label={compact ? "New conversation" : undefined}
          title={compact ? "New conversation" : undefined}
        >
          <MessageSquarePlus className="size-4 shrink-0 text-accent" />
          {!compact ? <span>New chat</span> : null}
        </Link>

        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            openCommandPalette();
          }}
          className={cn(
            "flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-[13px] text-ink-muted transition-colors hover:bg-surface hover:text-ink",
            compact && "justify-center px-0",
          )}
          aria-label="Search workspace and chats"
        >
          <span className="flex items-center gap-2.5">
            <Search className="size-4 shrink-0" />
            {!compact ? <span>Search</span> : null}
          </span>
        </button>
      </div>

      <nav aria-label="Workspace navigation" className="mt-3 space-y-0.5 px-2.5">
        {allNavItems.map(({ href, label, icon: Icon, ...rest }) => {
          const active = isActive(pathname, href, "exact" in rest ? rest.exact : false) && !(href === "/app" && activeConversationId);
          return (
            <Link
              key={href}
              href={href}
              onClick={onCloseMobile}
              aria-current={active ? "page" : undefined}
              aria-label={compact ? label : undefined}
              title={compact ? label : undefined}
              className={cn(
                "flex min-h-9 items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition-colors max-md:min-h-11",
                compact && "justify-center px-0",
                active
                  ? "bg-matcha/70 font-medium text-ink"
                  : "text-ink-muted hover:bg-surface hover:text-ink",
              )}
            >
              <Icon className="size-4 shrink-0" strokeWidth={active ? 2 : 1.75} />
              {!compact ? <span>{label}</span> : null}
            </Link>
          );
        })}
      </nav>

      {!compact && recentChats.length > 0 ? (
        <div className="mt-5 flex min-h-24 flex-1 flex-col px-2.5">
          <p className="mb-1.5 px-3 text-xs font-medium text-ink-muted">
            Recent chats
          </p>
          <ul className="flex-1 space-y-0.5 overflow-y-auto pr-0.5">
            {recentChats.map((conv) => {
              const selected = pathname === "/app" && activeConversationId === conv.id;
              return (
                <li key={conv.id} className="group flex items-center gap-1">
                  <Link
                    href={`/app?c=${conv.id}`}
                    onClick={onCloseMobile}
                    aria-current={selected ? "page" : undefined}
                    className={cn(
                      "flex-1 truncate rounded-lg px-3 py-1.5 text-[12px] transition-colors",
                      selected ? "bg-matcha font-medium text-ink" : "text-ink-muted hover:bg-raised hover:text-ink",
                    )}
                    title={conv.title}
                  >
                    {conv.title}
                  </Link>
                  <button
                    type="button"
                    onClick={() => onRenameConversation(conv)}
                    aria-label={`Rename conversation ${conv.title}`}
                    className="flex size-8 shrink-0 items-center justify-center rounded text-ink-muted hover:bg-raised hover:text-ink max-md:size-10"
                  >
                    <Pencil className="size-3.5" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteConversation(conv.id)}
                    aria-label={`Delete conversation ${conv.title}`}
                    className="flex size-8 shrink-0 items-center justify-center rounded text-ink-muted hover:bg-raised hover:text-danger max-md:size-10"
                  >
                    <Trash2 className="size-3" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div className="flex-1" />
      )}

      <div className="shrink-0 space-y-2 border-t border-line px-3 py-3">
        <Link href={SETTINGS_NAV.href} onClick={onCloseMobile}
          aria-current={isActive(pathname, SETTINGS_NAV.href) ? "page" : undefined}
          aria-label={compact ? SETTINGS_NAV.label : undefined} title={compact ? SETTINGS_NAV.label : undefined}
          className={cn("flex min-h-9 items-center gap-2 rounded-lg px-2 text-[13px] text-ink-muted hover:bg-raised hover:text-ink aria-[current=page]:bg-matcha aria-[current=page]:text-ink", compact && "justify-center")}>
          <SETTINGS_NAV.icon className="size-4 shrink-0" aria-hidden />
          {!compact ? SETTINGS_NAV.label : null}
        </Link>
        {!compact ? (
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[12px] font-medium text-ink-muted">{displayName}</span>
            <form action={signOut}>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] text-ink-muted hover:bg-surface hover:text-ink"
                aria-label="Sign out"
              >
                <LogOut className="size-3.5" />
                <span>Sign out</span>
              </button>
            </form>
          </div>
        ) : (
          <form action={signOut} className="flex justify-center">
            <button
              type="submit"
              className="flex size-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface hover:text-ink"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="size-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export function AppShell({
  displayName,
  signOut,
  conversations = [],
  children,
}: {
  displayName: string;
  signOut: () => Promise<void>;
  conversations?: ConversationRow[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeConversationId = searchParams?.get("c") ?? undefined;

  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [deletedIds, setDeletedIds] = useState<Set<string>>(() => new Set());
  const [createdChats, setCreatedChats] = useState<ConversationSummary[]>([]);
  const [renamedChats, setRenamedChats] = useState<Record<string, string>>({});
  const [renameTarget, setRenameTarget] = useState<ConversationSummary | null>(null);
  const [renamePending, setRenamePending] = useState(false);
  const [renameError, setRenameError] = useState("");
  const drawerRef = useRef<HTMLDialogElement>(null);
  const renameRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    try { setCollapsed(localStorage.getItem("sk-sidebar") === "collapsed"); } catch { /* Storage can be unavailable. */ }
  }, []);

  useEffect(() => {
    const viewport = window.matchMedia("(min-width: 48rem)");
    const onResize = () => { if (viewport.matches) drawerRef.current?.close(); };
    const onCreated = (event: Event) => {
      const conversation = (event as CustomEvent<ConversationSummary>).detail;
      event.preventDefault();
      setCreatedChats((previous) => [conversation, ...previous.filter(({ id }) => id !== conversation.id)].slice(0, 24));
      router.replace(`/app?c=${encodeURIComponent(conversation.id)}`, { scroll: false });
    };
    viewport.addEventListener("change", onResize);
    window.addEventListener("studio:conversation-created", onCreated);
    return () => {
      viewport.removeEventListener("change", onResize);
      window.removeEventListener("studio:conversation-created", onCreated);
    };
  }, [router]);

  useEffect(() => {
    if (renameTarget && !renameRef.current?.open) renameRef.current?.showModal();
  }, [renameTarget]);

  const toggleSidebar = () => {
    try { localStorage.setItem("sk-sidebar", collapsed ? "open" : "collapsed"); } catch { /* Storage can be unavailable. */ }
    setCollapsed(!collapsed);
  };

  function openRename(conversation: ConversationSummary) {
    setRenameError("");
    setRenameTarget(conversation);
  }

  async function renameConversation(formData: FormData) {
    if (!renameTarget || renamePending) return;
    const title = String(formData.get("title") ?? "").trim();
    if (!title) { setRenameError("Enter a conversation name."); return; }
    setRenamePending(true);
    setRenameError("");
    try {
      const response = await fetch("/api/conversations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: renameTarget.id, title }),
      });
      const result = await response.json() as { conversation?: ConversationSummary };
      if (!response.ok || !result.conversation) throw new Error("Rename failed");
      setRenamedChats((previous) => ({ ...previous, [renameTarget.id]: title }));
      renameRef.current?.close();
    } catch {
      setRenameError("Could not rename this conversation. Please try again.");
    } finally {
      setRenamePending(false);
    }
  }

  async function handleDeleteConversation(id: string) {
    if (!window.confirm("Delete this conversation? This cannot be undone.")) return;
    try {
      const response = await fetch(`/api/conversations?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const result = await response.json() as { ok?: boolean };
      if (!response.ok || !result.ok) throw new Error("Delete failed");
      setDeletedIds((prev) => new Set(prev).add(id));
      if (activeConversationId === id) router.push("/app");
    } catch {
      toast.error("Could not delete this conversation. Please try again.");
    }
  }

  const knownIds = new Set(conversations.map(({ id }) => id));
  const visibleChats = [...createdChats.filter(({ id }) => !knownIds.has(id)), ...conversations]
    .filter(({ id }) => !deletedIds.has(id)).slice(0, 24)
    .map((chat) => ({ ...chat, title: renamedChats[chat.id] ?? chat.title }));
  const isChatRoute = pathname === "/app";

  return (
    <div className={cn("flex min-h-dvh bg-canvas text-ink", isChatRoute && "chat-shell")}>
      {/* Desktop collapsible sidebar */}
      <aside
        aria-label="Workspace sidebar"
        className={cn(
          "hidden shrink-0 border-r border-line bg-surface transition-[width] duration-200 ease-[var(--ease-out)] md:sticky md:top-0 md:flex md:h-dvh md:flex-col",
          collapsed ? "md:w-16" : "md:w-60",
        )}
      >
        <SidebarContent
          collapsed={collapsed}
          pathname={pathname}
          activeConversationId={activeConversationId}
          recentChats={visibleChats}
          displayName={displayName}
          signOut={signOut}
          onToggleCollapse={toggleSidebar}
          onCloseMobile={() => drawerRef.current?.close()}
          onDeleteConversation={handleDeleteConversation}
          onRenameConversation={openRename}
        />
      </aside>

      {/* Mobile drawer overlay */}
      <dialog ref={drawerRef} id="studio-navigation" aria-label="Navigation menu"
        onClose={() => setDrawerOpen(false)}
        onClick={(event) => { if (event.target === event.currentTarget) drawerRef.current?.close(); }}
        className="studio-drawer fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-72 max-w-[88vw] border-r border-line bg-surface text-ink backdrop:bg-black/35 md:hidden">
          <aside aria-label="Mobile workspace drawer" className="h-full">
            <SidebarContent
              isMobile
              collapsed={false}
              pathname={pathname}
              activeConversationId={activeConversationId}
              recentChats={visibleChats}
              displayName={displayName}
              signOut={signOut}
              onToggleCollapse={toggleSidebar}
              onCloseMobile={() => drawerRef.current?.close()}
              onDeleteConversation={handleDeleteConversation}
              onRenameConversation={openRename}
            />
          </aside>
      </dialog>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Minimal mobile header (replaces old bottom tab bar so chat composer owns the bottom cleanly) */}
        <header className="studio-mobile-bar sticky top-0 z-30 flex min-h-14 shrink-0 items-center justify-between border-b border-line bg-canvas md:hidden">
          <button
            type="button"
            onClick={() => { drawerRef.current?.showModal(); setDrawerOpen(true); }}
            aria-label="Open navigation menu"
            aria-controls="studio-navigation"
            aria-expanded={drawerOpen}
            className="flex size-11 items-center justify-center rounded-lg text-ink hover:bg-surface"
          >
            <Menu className="size-5" />
          </button>

          <Link href="/app" className="flex items-center gap-1.5" aria-label="Studio home">
            <Mark className="size-5 text-ink" />
            <span className="font-display text-[18px] font-medium tracking-[-0.01em]">Studio</span>
          </Link>

          <Link
            href="/app"
            aria-label="New conversation"
            className="flex size-10 items-center justify-center rounded-full text-ink hover:bg-surface"
          >
            <MessageSquarePlus className="size-5" />
          </Link>
        </header>

        <main
          id="main"
          className={cn(
            "flex-1",
            isChatRoute ? "flex min-h-0 min-w-0 flex-col pb-16 md:pb-0" : "px-4 py-5 pb-20 md:px-8 md:py-7 md:pb-10",
          )}
        >
          {children}
        </main>

        <nav
          aria-label="Mobile primary navigation"
          className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-line bg-canvas/95 px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur md:hidden"
        >
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(pathname, item.href, "exact" in item ? item.exact : undefined);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-label={item.label}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-[44px] min-w-[64px] items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium transition-colors",
                  active ? "bg-surface text-ink" : "text-ink-muted hover:text-ink",
                )}
              >
                <Icon className="size-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
      <dialog ref={renameRef} aria-label="Rename conversation"
        onClose={() => setRenameTarget(null)}
        onCancel={(event) => { if (renamePending) event.preventDefault(); }}
        className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border border-line bg-raised p-5 text-ink backdrop:bg-black/35">
        {renameTarget ? (
          <form action={renameConversation} className="space-y-4">
            <h2 className="font-display text-xl">Rename conversation</h2>
            <label className="block text-sm">
              Conversation name
              <input name="title" autoFocus required maxLength={160} defaultValue={renameTarget.title}
                className="mt-2 w-full rounded-lg border border-line-strong bg-canvas px-3 py-2" />
            </label>
            {renameError ? <p role="alert" className="text-sm text-danger">{renameError}</p> : null}
            <div className="flex justify-end gap-2">
              <button type="button" disabled={renamePending} onClick={() => renameRef.current?.close()} className="min-h-10 rounded-lg px-3 text-sm hover:bg-surface">Cancel</button>
              <button type="submit" disabled={renamePending} className="min-h-10 rounded-lg bg-accent px-3 text-sm text-accent-ink disabled:opacity-60">{renamePending ? "Saving…" : "Save name"}</button>
            </div>
          </form>
        ) : null}
      </dialog>
      <CommandPalette />
    </div>
  );
}
