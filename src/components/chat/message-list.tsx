"use client";

import { useState } from "react";
import { Check, ChevronDown, ChevronRight, Copy, RotateCcw } from "lucide-react";
import type { Artifact3dBlock, ArtifactMonumentBlock, ChatMessageView } from "@/lib/chat/schema";
import { GenUiRenderer } from "./gen-ui/cards";
import { StudioMascot } from "./mascot";

function InlineProse({ text }: { text: string }) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return (
    <>
      {parts.map((part, idx) => {
        if (part.startsWith("`") && part.endsWith("`")) {
          return (
            <code key={idx} className="rounded bg-surface px-1.5 py-0.5 font-mono text-[0.9em] text-ink">
              {part.slice(1, -1)}
            </code>
          );
        }
        if (part.startsWith("**") && part.endsWith("**")) {
          return (
            <strong key={idx} className="font-semibold text-ink">
              {part.slice(2, -2)}
            </strong>
          );
        }
        if (part.startsWith("*") && part.endsWith("*")) {
          return (
            <em key={idx} className="italic">
              {part.slice(1, -1)}
            </em>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </>
  );
}

function FormattedProse({ text }: { text: string }) {
  const paragraphs = text.split(/\n{2,}/);
  return (
    <div className="space-y-2.5 text-[15px] leading-relaxed text-ink">
      {paragraphs.map((para, idx) => {
        const lines = para.split("\n");
        const isList = lines.every((l) => /^\s*[-•]\s+/.test(l));
        if (isList) {
          return (
            <ul key={idx} className="list-disc space-y-1 pl-5">
              {lines.map((line, li) => (
                <li key={li}>
                  <InlineProse text={line.replace(/^\s*[-•]\s+/, "")} />
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p key={idx} className="whitespace-pre-wrap">
            <InlineProse text={para} />
          </p>
        );
      })}
    </div>
  );
}

function ToolActivityBadge({ message }: { message: ChatMessageView }) {
  const [open, setOpen] = useState(false);
  if (!message.toolCalls?.length) return null;
  return (
    <div className="mt-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted hover:text-ink"
      >
        {open ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
        <span>Used {message.toolCalls.length} Studio tool{message.toolCalls.length === 1 ? "" : "s"}</span>
      </button>
      {open ? (
        <ul className="mt-1.5 space-y-1 rounded-xl border border-line/80 bg-surface/65 px-3 py-2 text-[11px] text-ink-muted">
          {message.toolCalls.map((t, i) => (
            <li key={i} className="flex items-center justify-between gap-2">
              <span className="font-mono text-ink">{t.name}</span>
              <span className="truncate">{t.summary}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function MessageList({
  messages,
  sending,
  onOpen3d,
  onOpenMonument,
  onPickPrompt,
  onRetry,
}: {
  messages: ChatMessageView[];
  sending: boolean;
  onOpen3d: (block: Artifact3dBlock) => void;
  onOpenMonument?: (block: ArtifactMonumentBlock) => void;
  onPickPrompt: (prompt: string) => void;
  onRetry: (messageIndex: number) => void;
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  function handleCopy(id: string, text: string) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1400);
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 px-3 pt-4 pb-6 sm:px-5">
      {messages.map((msg, idx) => {
        if (msg.role === "user") {
          return (
            <div key={msg.id} className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl rounded-br-sm border border-line bg-surface px-4 py-2.5 text-[15px] leading-relaxed text-ink shadow-[0_1px_2px_rgba(53,50,46,0.03)] sm:max-w-[75%]">
                {msg.attachments?.length ? (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {msg.attachments.map((att) =>
                      att.dataUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={att.id}
                          src={att.dataUrl}
                          alt={att.name}
                          className="h-20 w-auto rounded-lg border border-line object-cover"
                        />
                      ) : (
                        <span key={att.id} className="rounded-lg border border-line bg-raised px-2 py-0.5 text-[11px]">
                          {att.name}
                        </span>
                      ),
                    )}
                  </div>
                ) : null}
                <p className="whitespace-pre-wrap">{msg.content}</p>
              </div>
            </div>
          );
        }

        const isLast = idx === messages.length - 1;
        return (
          <article key={msg.id} className="flex flex-col gap-1.5">
            <div className="flex items-start gap-3">
              <StudioMascot
                state={msg.errorCode ? "error" : "idle"}
                size="sm"
                className="mt-0.5 shrink-0"
              />
              <div className="min-w-0 flex-1 space-y-2">
                {msg.content ? <FormattedProse text={msg.content} /> : null}
                {msg.blocks?.map((block) => (
                  <GenUiRenderer
                    key={block.id}
                    block={block}
                    onOpen3d={onOpen3d}
                    onOpenMonument={onOpenMonument}
                    onPickPrompt={onPickPrompt}
                  />
                ))}
                <ToolActivityBadge message={msg} />
                <div className="flex items-center gap-2 pt-0.5 text-ink-faint">
                  <button
                    type="button"
                    onClick={() => handleCopy(msg.id, msg.content)}
                    className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] hover:bg-surface hover:text-ink"
                    aria-label="Copy message"
                  >
                    {copiedId === msg.id ? <Check className="size-3 text-accent" /> : <Copy className="size-3" />}
                    <span>{copiedId === msg.id ? "Copied" : "Copy"}</span>
                  </button>
                  {isLast && !sending ? (
                    <button
                      type="button"
                      onClick={() => onRetry(idx)}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] hover:bg-surface hover:text-ink"
                      aria-label="Retry response"
                    >
                      <RotateCcw className="size-3" />
                      <span>Retry</span>
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          </article>
        );
      })}

      {sending ? (
        <div className="flex items-center gap-3 py-2">
          <StudioMascot state="thinking" size="sm" />
          <span className="text-[13px] font-medium text-ink-muted">Drafting & checking geometry...</span>
        </div>
      ) : null}
    </div>
  );
}
