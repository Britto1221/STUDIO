"use client";

import { useState, type ReactNode } from "react";
import { Check, Code2, Copy, Eye, Maximize2, Minimize2, X } from "lucide-react";
import type { ArtifactLifecycleRecord } from "@/lib/artifacts/lifecycle";
import { resolveArtifactValidationSummary } from "../adapter/studio-ui-adapter";

/**
 * Restrictive CSP injected into sandboxed srcDoc previews (without allow-same-origin).
 * Permits inline HTML/CSS/JS/SVG, Three.js from standard CDNs, and embedded data:/blob:
 * buffers for GLTFLoader/TextureLoader while blocking all external http:/https:/ws:/wss:
 * fetches, forms, base-uri hijacking, and nested frames.
 */
export const ARTIFACT_PREVIEW_CSP =
  "default-src 'none'; script-src 'unsafe-inline' https://unpkg.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com; style-src 'unsafe-inline' https:; img-src data: blob: https:; font-src data: https:; connect-src data: blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none';";

export function withArtifactCsp(rawHtml: string): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${ARTIFACT_PREVIEW_CSP}">`;
  if (/<head[^>]*>/i.test(rawHtml)) {
    return rawHtml.replace(/<head[^>]*>/i, (match) => `${match}${meta}`);
  }
  return `<!doctype html><html><head><meta charset="utf-8">${meta}</head><body>${rawHtml}</body></html>`;
}

export interface ClaudeArtifactPanelProps {
  title: string;
  pathwayLabel?: string;
  preview?: ReactNode;
  /** Real HTML/JS/Three.js artifact source rendered inside a sandboxed iframe when preview is omitted. */
  htmlSource?: string;
  source?: string;
  onSaveSource?: (nextSource: string) => void;
  lifecycle?: ArtifactLifecycleRecord | null;
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onClose: () => void;
}

const VALIDATION_LABEL: Record<string, string> = {
  valid: "Validated",
  failed: "Validation failed",
  needs_revalidation: "Needs revalidation",
  unvalidated: "Not validated",
};

export function ClaudeArtifactPanel({
  title,
  pathwayLabel,
  preview,
  htmlSource,
  source,
  onSaveSource,
  lifecycle,
  fullscreen = false,
  onToggleFullscreen,
  onClose,
}: ClaudeArtifactPanelProps) {
  const [tab, setTab] = useState<"preview" | "source">("preview");
  const [copied, setCopied] = useState(false);
  const [draftSource, setDraftSource] = useState(source ?? "");
  const [prevSourceProp, setPrevSourceProp] = useState(source ?? "");
  if ((source ?? "") !== prevSourceProp) {
    setPrevSourceProp(source ?? "");
    setDraftSource(source ?? "");
  }

  const validation = resolveArtifactValidationSummary(lifecycle);
  const effectiveStatus = validation.status;

  const handleCopy = () => {
    if (!source) return;
    void navigator.clipboard?.writeText(source);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--c-bg-surface)]" data-testid="claude-artifact-panel">
      <div className="flex h-[var(--c-header-h,45px)] shrink-0 items-center justify-between gap-2 border-b border-[var(--c-border)] px-3">
        <div className="min-w-0">
          <h2 className="truncate text-[13.5px] font-medium text-[var(--c-text)]">{title}</h2>
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--c-text-muted)]">
            {pathwayLabel && <span>{pathwayLabel}</span>}
            {lifecycle && (
              <>
                <span className="num">v{lifecycle.revisions.latestWorkingRevision}</span>
                <span
                  data-testid="claude-artifact-validation-badge"
                  className={
                    effectiveStatus === "valid"
                      ? "text-[#263D32] dark:text-[#9FD3B6]"
                      : effectiveStatus === "failed"
                        ? "text-danger"
                        : "text-[#886117] dark:text-[#E2C67E]"
                  }
                >
                  {VALIDATION_LABEL[effectiveStatus]}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1">
          {source !== undefined && (
            <div className="mr-1 inline-flex rounded-lg border border-[var(--c-border)] bg-[var(--c-bg-sidebar)] p-0.5 text-[12px]">
              <button
                type="button"
                onClick={() => setTab("preview")}
                aria-pressed={tab === "preview"}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                  tab === "preview"
                    ? "bg-[var(--c-bg-surface)] font-medium text-[var(--c-text)] shadow-sm"
                    : "text-[var(--c-text-secondary)] hover:text-[var(--c-text)]"
                }`}
              >
                <Eye className="size-3.5" />
                <span>Preview</span>
              </button>
              <button
                type="button"
                onClick={() => setTab("source")}
                aria-pressed={tab === "source"}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                  tab === "source"
                    ? "bg-[var(--c-bg-surface)] font-medium text-[var(--c-text)] shadow-sm"
                    : "text-[var(--c-text-secondary)] hover:text-[var(--c-text)]"
                }`}
              >
                <Code2 className="size-3.5" />
                <span>Source</span>
              </button>
            </div>
          )}
          {source !== undefined && (
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy source"
              className="flex size-7 items-center justify-center rounded-lg text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)]"
            >
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            </button>
          )}
          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              className="flex size-7 items-center justify-center rounded-lg text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)]"
            >
              {fullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close artifact panel"
            className="flex size-7 items-center justify-center rounded-lg text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text)]"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4">
        {tab === "source" && source !== undefined ? (
          onSaveSource ? (
            <div className="flex h-full min-h-[260px] flex-col gap-2">
              <textarea
                data-testid="claude-artifact-source-editor"
                value={draftSource}
                onChange={(e) => setDraftSource(e.target.value)}
                spellCheck={false}
                className="min-h-0 flex-1 resize-none rounded-xl border border-[var(--c-border)] bg-[var(--c-bg-sidebar)] p-3.5 font-mono text-[12.5px] leading-relaxed text-[var(--c-text)] focus:border-[var(--c-border-strong)] focus:outline-none"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDraftSource(source)}
                  disabled={draftSource === source}
                  className="rounded-lg border border-[var(--c-border)] px-3 py-1 text-xs text-[var(--c-text-secondary)] hover:bg-[var(--c-bg-hover)] disabled:opacity-40"
                >
                  Revert
                </button>
                <button
                  type="button"
                  onClick={() => onSaveSource(draftSource)}
                  disabled={draftSource === source}
                  className="rounded-lg bg-[var(--c-accent)] px-3 py-1 text-xs font-medium text-[var(--c-accent-ink)] hover:bg-[var(--c-accent-hover)] disabled:opacity-40"
                >
                  Save revision
                </button>
              </div>
            </div>
          ) : (
            <pre
              data-testid="claude-artifact-source"
              className="overflow-x-auto rounded-xl border border-[var(--c-border)] bg-[var(--c-bg-sidebar)] p-3.5 font-mono text-[12.5px] leading-relaxed text-[var(--c-text)]"
            >
              <code>{source}</code>
            </pre>
          )
        ) : htmlSource ? (
          <iframe
            title={title}
            sandbox="allow-scripts"
            srcDoc={withArtifactCsp(htmlSource)}
            data-testid="claude-artifact-iframe"
            className="h-full min-h-[320px] w-full rounded-xl border border-[var(--c-border)] bg-white"
          />
        ) : (
          preview
        )}
      </div>
    </div>
  );
}
