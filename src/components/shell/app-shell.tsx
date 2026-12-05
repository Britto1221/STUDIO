"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BookOpen,
  Box,
  LogOut,
  Menu,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { ConversationRow } from "@/types/db";
import { cn } from "@/lib/utils";
import { CommandPalette, openCommandPalette } from "./command-palette";
import { isActive, NAV, SETTINGS_NAV } from "./nav";

/** Studio mark: a door and its swing, as drawn in plan. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d="M6 19V5" strokeLinecap="round" />
      <path d="M6 5a14 14 0 0 1 14 14" strokeOpacity="0.55" />
      <path d="M3.5 19H20" strokeLinecap="round" />
    </svg>
  );
}

const SECONDARY_LINKS = [
  { href: "/app/creations", label: "Creations", icon: Box },
  { href: "/app/references", label: "References", icon: BookOpen },
] as const;

type SidebarProps = {
  isMobile?: boolean;
  collapsed: boolean;
  pathname: string;
  activeConversationId?: string;
  recentChats: ConversationRow[];
  displayName: string;
  signOut: () => Promise<void>;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onDeleteConversation: (id: string) => void;
};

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
}: SidebarProps) {
  const compact = !isMobile && collapsed;
  const allNavItems = [
    { href: "/app", label: "Chat", icon: NAV[0].icon, exact: true },
    ...SECONDARY_LINKS,
    ...NAV.slice(1),
    SETTINGS_NAV,
  ];

  return (
    <div className="flex h-full flex-col">
      <div className={cn("flex h-14 items-center px-3", compact ? "justify-center" : "justify-between")}>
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
            "flex items-center gap-2.5 rounded-xl border border-line bg-raised px-3 py-2 text-[13px] font-medium text-ink shadow-2xs transition-colors hover:bg-matcha/45",
            compact && "justify-center px-0",
          )}
          title="New conversation"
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
          {!compact ? (
            <kbd className="rounded bg-surface px-1.5 py-0.5 font-sans text-[10px] text-ink-faint">⌘K</kbd>
          ) : null}
        </button>
      </div>

      <nav aria-label="Workspace navigation" className="mt-3 space-y-0.5 px-2.5">
        {allNavItems.map(({ href, label, icon: Icon, ...rest }) => {
          const active = isActive(pathname, href, "exact" in rest ? rest.exact : false);
          return (
            <Link
              key={href}
              href={href}
              onClick={onCloseMobile}
              aria-current={active ? "page" : undefined}
              title={compact ? label : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] transition-colors",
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
        <div className="mt-5 flex min-h-0 flex-1 flex-col px-2.5">
          <p className="mb-1.5 px-3 text-[11px] font-medium tracking-wide text-ink-faint uppercase">
            Recent chats
          </p>
          <ul className="flex-1 space-y-0.5 overflow-y-auto pr-0.5">
            {recentChats.slice(0, 18).map((conv) => {
              const selected = pathname === "/app" && activeConversationId === conv.id;
              return (
                <li key={conv.id} className="group flex items-center gap-1">
                  <Link
                    href={`/app?c=${conv.id}`}
                    onClick={onCloseMobile}
                    className={cn(
                      "flex-1 truncate rounded-lg px-3 py-1.5 text-[12px] transition-colors",
                      selected ? "bg-surface font-medium text-ink" : "text-ink-muted hover:bg-surface/70 hover:text-ink",
                    )}
                    title={conv.title}
                  >
                    {conv.title}
                  </Link>
                  <button
                    type="button"
                    onClick={() => onDeleteConversation(conv.id)}
                    aria-label={`Delete conversation ${conv.title}`}
                    className={cn("size-8 shrink-0 items-center justify-center rounded text-ink-faint hover:text-danger", isMobile ? "flex" : "hidden group-hover:flex group-focus-within:flex")}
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

      <div className="border-t border-line/70 px-3 py-3">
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
                <span>Out</span>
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

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsed(localStorage.getItem("sk-sidebar") === "collapsed");
  }, []);

  const toggleSidebar = () => {
    setCollapsed((c) => {
      localStorage.setItem("sk-sidebar", c ? "open" : "collapsed");
      return !c;
    });
  };

  async function handleDeleteConversation(id: string) {
    if (!window.confirm("Delete this conversation? This cannot be undone.")) return;
    try {
      const response = await fetch(`/api/conversations?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const result = await response.json() as { ok?: boolean };
      if (!response.ok || !result.ok) throw new Error("Delete failed");
      setDeletedIds((prev) => new Set(prev).add(id));
      if (activeConversationId === id) router.push("/app");
    } catch {
      window.alert("Could not delete this conversation. Please try again.");
    }
  }

  const visibleChats = conversations.filter((c) => !deletedIds.has(c.id));
  const isChatRoute = pathname === "/app";

  return (
    <div className="flex min-h-dvh bg-canvas text-ink">
      {/* Desktop collapsible sidebar */}
      <aside
        aria-label="Workspace sidebar"
        className={cn(
          "hidden shrink-0 border-r border-line/80 bg-surface/55 transition-[width] duration-200 ease-[var(--ease-out)] md:sticky md:top-0 md:flex md:h-dvh md:flex-col",
          collapsed ? "md:w-[68px]" : "md:w-[252px]",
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
          onCloseMobile={() => setDrawerOpen(false)}
          onDeleteConversation={handleDeleteConversation}
        />
      </aside>

      {/* Mobile drawer overlay */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/30 backdrop-blur-[1px]"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside
            aria-label="Mobile workspace drawer"
            className="relative z-10 flex h-dvh w-[280px] max-w-[85vw] flex-col border-r border-line bg-canvas shadow-xl"
          >
            <SidebarContent
              isMobile
              collapsed={false}
              pathname={pathname}
              activeConversationId={activeConversationId}
              recentChats={visibleChats}
              displayName={displayName}
              signOut={signOut}
              onToggleCollapse={toggleSidebar}
              onCloseMobile={() => setDrawerOpen(false)}
              onDeleteConversation={handleDeleteConversation}
            />
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Minimal mobile header (replaces old bottom tab bar so chat composer owns the bottom cleanly) */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line/70 bg-canvas/92 px-3 backdrop-blur-md md:hidden">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation menu"
            className="flex size-10 items-center justify-center rounded-full text-ink hover:bg-surface"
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
            isChatRoute ? "px-0 py-0" : "px-4 py-5 pb-10 md:px-8 md:py-7",
          )}
        >
          {children}
        </main>
      </div>
      <CommandPalette />
    </div>
  );
}
