"use client";

import { useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";

export function ChatCodeBlock({
  language,
  code,
  children,
}: {
  language?: string;
  code: string;
  children: ReactNode;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    void navigator.clipboard?.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="my-3 max-w-full overflow-hidden rounded-xl border border-[var(--c-border,var(--line))] bg-[var(--c-bg-sidebar,var(--raised))]">
      <div className="flex h-8 items-center justify-between border-b border-[var(--c-border,var(--line))] px-3 text-[11.5px] text-[var(--c-text-muted,var(--ink-muted))]">
        <span className="font-mono lowercase">{language || "code"}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code"
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11.5px] transition-colors hover:bg-[var(--c-bg-hover)] hover:text-[var(--c-text,var(--ink))]"
        >
          {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="max-w-full overflow-x-auto px-4 py-3 text-[13px] leading-6">
        <code className="font-mono" data-language={language || undefined}>
          {children}
        </code>
      </pre>
    </div>
  );
}
