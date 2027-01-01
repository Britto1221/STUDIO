"use client";

export interface RecentArtifactCardItem {
  id: string;
  title: string;
  updatedAt: string;
  previewLabel?: string;
}

export interface ClaudeRecentArtifactsProps {
  items: RecentArtifactCardItem[];
  onOpen: (id: string) => void;
  onViewAll?: () => void;
}

export function ClaudeRecentArtifacts({ items, onOpen, onViewAll }: ClaudeRecentArtifactsProps) {
  if (items.length === 0) return null;

  return (
    <div className="mx-auto mt-8 w-full max-w-[var(--c-composer-max-w)] px-4" data-testid="claude-recent-artifacts">
      <div className="mb-2.5 flex items-center justify-between px-0.5 text-[12.5px] text-[var(--c-text-muted)]">
        <span>Recent artifacts</span>
        {onViewAll && (
          <button
            type="button"
            onClick={onViewAll}
            className="transition-colors hover:text-[var(--c-text)]"
          >
            View all
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {items.slice(0, 3).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onOpen(item.id)}
            className="flex flex-col rounded-[12px] border border-[var(--c-border)] bg-[var(--c-bg-surface)] p-2.5 text-left transition-colors hover:border-[var(--c-border-strong)]"
          >
            <div className="mb-2.5 flex h-[92px] w-full items-center justify-center rounded-[8px] border border-[var(--c-border)] bg-[var(--c-bg-sidebar)] text-[11px] text-[var(--c-text-muted)]">
              {item.previewLabel ?? "Artifact"}
            </div>
            <div className="flex items-center justify-between gap-2 px-0.5 text-[12.5px]">
              <span className="truncate text-[var(--c-text)]">{item.title}</span>
              <span className="shrink-0 text-[11px] text-[var(--c-text-muted)]">{item.updatedAt}</span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
