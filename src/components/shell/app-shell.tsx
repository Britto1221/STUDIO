"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { PanelLeftClose, PanelLeftOpen, Search, LogOut } from "lucide-react";
import { NAV, SETTINGS_NAV, isActive } from "./nav";
import { CommandPalette, openCommandPalette } from "./command-palette";
import { cn } from "@/lib/utils";

/** Studio K wordmark: a K drawn on a 3x3 grid, the plan-view of the name. */
function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6">
      <rect x="2.5" y="2.5" width="19" height="19" rx="1.5" strokeOpacity="0.35" />
      <path d="M8 6v12M8 12.5 16 6M10.6 10.6 16 18" strokeLinecap="square" />
    </svg>
  );
}

export function AppShell({ displayName, signOut, children }: {
  displayName: string;
  signOut: () => Promise<void>;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    // Restoring a persisted UI preference after mount; the first paint uses the default.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsed(localStorage.getItem("sk-sidebar") === "collapsed");
  }, []);
  const toggle = () => {
    setCollapsed((c) => {
      localStorage.setItem("sk-sidebar", c ? "open" : "collapsed");
      return !c;
    });
  };

  const items = [...NAV, SETTINGS_NAV];

  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-raised focus:px-3 focus:py-2">
        Skip to content
      </a>

      {/* Desktop / tablet sidebar */}
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-canvas md:flex",
          "transition-[width] duration-200 ease-[var(--ease-out)]",
          collapsed ? "w-[60px]" : "w-[216px]",
        )}
      >
        <div className={cn("flex h-14 items-center gap-2.5 px-4", collapsed && "justify-center px-0")}>
          <Mark className="size-6 shrink-0 text-ink" />
          {!collapsed && <span className="font-display text-[19px] tracking-[-0.01em]">Studio K</span>}
        </div>

        <button
          type="button"
          onClick={openCommandPalette}
          className={cn(
            "mx-3 mb-3 flex h-9 items-center gap-2 rounded-md border border-line bg-raised px-2.5 text-sm text-ink-faint hover:border-line-strong",
            collapsed && "mx-auto w-9 justify-center px-0",
          )}
          aria-label="Search and jump (Ctrl K)"
        >
          <Search className="size-4 shrink-0" />
          {!collapsed && (
            <>
              <span className="flex-1 text-left">Jump to…</span>
              <kbd className="rounded-sm border border-line px-1 text-[10px] text-ink-faint">Ctrl K</kbd>
            </>
          )}
        </button>

        <nav aria-label="Primary" className="flex flex-1 flex-col gap-0.5 px-2">
          {items.map(({ href, label, icon: Icon, ...rest }) => {
            const active = isActive(pathname, href, "exact" in rest ? rest.exact : false);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                title={collapsed ? label : undefined}
                className={cn(
                  "group relative flex h-9 items-center gap-3 rounded-md px-2.5 text-sm transition-colors duration-150",
                  active ? "bg-surface font-medium text-ink" : "text-ink-muted hover:bg-surface/60 hover:text-ink",
                  collapsed && "justify-center px-0",
                  href === SETTINGS_NAV.href && "mt-auto",
                )}
              >
                {active && <span aria-hidden className="absolute -left-2 top-2 bottom-2 w-[2px] rounded-full bg-accent" />}
                <Icon className="size-[18px] shrink-0" strokeWidth={1.75} />
                {!collapsed && label}
              </Link>
            );
          })}
        </nav>

        <div className={cn("flex items-center gap-2 border-t border-line p-3", collapsed && "flex-col")}>
          {!collapsed && <span className="min-w-0 flex-1 truncate text-sm text-ink-muted">{displayName}</span>}
          <form action={signOut}>
            <button type="submit" className="flex size-8 items-center justify-center rounded-md text-ink-faint hover:bg-surface hover:text-ink" aria-label="Sign out" title="Sign out">
              <LogOut className="size-4" />
            </button>
          </form>
          <button type="button" onClick={toggle} className="flex size-8 items-center justify-center rounded-md text-ink-faint hover:bg-surface hover:text-ink" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile app bar */}
        <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/90 pt-[env(safe-area-inset-top)] backdrop-blur-md md:hidden">
          <div className="flex h-14 items-center justify-between pl-4 pr-1.5">
            <Link href="/app" className="flex items-center gap-2" aria-label="Studio K home">
              <Mark className="size-6 text-ink" />
              <span className="font-display text-[19px] tracking-[-0.01em]">Studio K</span>
            </Link>
            <div className="flex items-center">
              <button type="button" onClick={openCommandPalette} className="flex size-11 items-center justify-center rounded-full text-ink-muted active:bg-surface" aria-label="Search and jump">
                <Search className="size-5" strokeWidth={1.75} />
              </button>
              <Link href={SETTINGS_NAV.href} aria-current={isActive(pathname, SETTINGS_NAV.href, false) ? "page" : undefined}
                className="flex size-11 items-center justify-center rounded-full text-ink-muted active:bg-surface aria-[current=page]:text-ink" aria-label="Settings">
                <SETTINGS_NAV.icon className="size-5" strokeWidth={1.75} />
              </Link>
            </div>
          </div>
        </header>

        <main id="main" className="flex-1 px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-5 md:px-8 md:pb-10 md:pt-7">
          {children}
        </main>

        {/* Mobile tab bar */}
        <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line/70 bg-canvas/90 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden">
          {NAV.map(({ href, label, icon: Icon, ...rest }) => {
            const active = isActive(pathname, href, "exact" in rest ? rest.exact : false);
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined}
                className={cn("group flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium", active ? "text-ink" : "text-ink-faint")}>
                <span className={cn("flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200 ease-[var(--ease-out)]",
                  active ? "bg-accent-soft text-accent" : "group-active:bg-surface")}>
                  <Icon className="size-[21px]" strokeWidth={active ? 2 : 1.6} />
                </span>
                {label}
              </Link>
            );
          })}
        </nav>
      </div>
      <CommandPalette />
    </div>
  );
}
