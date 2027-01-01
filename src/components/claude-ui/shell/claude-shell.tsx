"use client";

import type { ReactNode } from "react";
import { Menu, X } from "lucide-react";
import "../theme/tokens.css";

export interface ClaudeShellProps {
  sidebar: ReactNode;
  header?: ReactNode;
  children: ReactNode;
  artifactPanel?: ReactNode;
  sidebarCollapsed: boolean;
  mobileSidebarOpen: boolean;
  onToggleMobileSidebar: () => void;
  artifactOpen?: boolean;
  artifactFullscreen?: boolean;
  artifactWidthPct?: number;
  onResizeArtifact?: (nextPct: number) => void;
}

export function ClaudeShell({
  sidebar,
  header,
  children,
  artifactPanel,
  sidebarCollapsed,
  mobileSidebarOpen,
  onToggleMobileSidebar,
  artifactOpen = false,
  artifactFullscreen = false,
  artifactWidthPct = 48,
  onResizeArtifact,
}: ClaudeShellProps) {
  const clampedWidth = Math.max(30, Math.min(68, artifactWidthPct));

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!onResizeArtifact) return;
    event.preventDefault();
    const container = event.currentTarget.parentElement;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const onMove = (move: PointerEvent) => {
      const pct = ((rect.right - move.clientX) / rect.width) * 100;
      onResizeArtifact(Math.max(30, Math.min(68, pct)));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div
      className="claude-ui-root flex h-[100dvh] w-full overflow-hidden bg-[var(--c-bg-app)] text-[var(--c-text)]"
      data-testid="claude-ui-shell"
    >
      {/* Desktop Sidebar */}
      <aside
        className="hidden shrink-0 flex-col border-r border-[var(--c-border)] bg-[var(--c-bg-sidebar)] transition-[width] duration-200 ease-[var(--c-ease)] md:flex"
        style={{ width: sidebarCollapsed ? "var(--c-sidebar-collapsed-w)" : "var(--c-sidebar-w)" }}
        aria-label="Primary navigation"
      >
        {sidebar}
      </aside>

      {/* Mobile Drawer */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/30 backdrop-blur-[1px]"
            onClick={onToggleMobileSidebar}
            aria-hidden="true"
          />
          <aside
            className="relative z-50 flex h-full w-[280px] flex-col bg-[var(--c-bg-sidebar)] shadow-xl"
            aria-label="Mobile navigation"
          >
            <button
              type="button"
              onClick={onToggleMobileSidebar}
              aria-label="Close sidebar"
              className="absolute right-2.5 top-3 flex size-8 items-center justify-center rounded-lg text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-hover)]"
            >
              <X className="size-4" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex min-w-0 flex-1 overflow-hidden">
        {!artifactFullscreen && (
          <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <header className="flex h-12 shrink-0 items-center gap-2 px-3">
              <button
                type="button"
                onClick={onToggleMobileSidebar}
                aria-label="Open navigation menu"
                className="flex size-8 items-center justify-center rounded-lg text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-hover)] md:hidden"
              >
                <Menu className="size-4" />
              </button>
              <div className="flex min-w-0 flex-1 items-center justify-between gap-2">{header}</div>
            </header>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
          </main>
        )}

        {artifactOpen && artifactPanel && !artifactFullscreen && onResizeArtifact && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize artifact panel"
            aria-valuemin={30}
            aria-valuemax={68}
            aria-valuenow={Math.round(clampedWidth)}
            tabIndex={0}
            onPointerDown={startResize}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") onResizeArtifact(Math.min(68, clampedWidth + 2));
              if (e.key === "ArrowRight") onResizeArtifact(Math.max(30, clampedWidth - 2));
            }}
            className="hidden w-1.5 shrink-0 cursor-col-resize bg-transparent transition-colors hover:bg-[var(--c-accent)]/35 focus-visible:bg-[var(--c-accent)]/50 focus-visible:outline-none md:block"
          />
        )}

        {artifactOpen && artifactPanel && (
          <section
            className="flex h-full min-w-0 flex-col border-l border-[var(--c-border)] bg-[var(--c-bg-surface)] transition-[width] duration-200 ease-[var(--c-ease)]"
            style={{ width: artifactFullscreen ? "100%" : `${clampedWidth}%` }}
            aria-label="Artifact panel"
            data-testid="claude-artifact-split"
          >
            {artifactPanel}
          </section>
        )}
      </div>
    </div>
  );
}
