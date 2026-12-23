"use client";

import { memo, useState } from "react";
import { Check, ChevronDown, ChevronRight, Copy, Pencil, RotateCcw } from "lucide-react";
import type { Artifact3dBlock, ArtifactMonumentBlock, ChatMessageView } from "@/lib/chat/schema";
import { GenUiRenderer } from "./gen-ui/cards";
import { ChatProgressIndicator, type ChatRequestPhase } from "./progress-indicator";
import { Mark } from "@/components/shell/mark";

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
    <div className="max-w-[70ch] space-y-3 text-[15px] leading-[1.7] wrap-anywhere text-ink">
      {paragraphs.map((para, idx) => {
        const lines = para.split("\n");
        const heading = lines.length === 1 ? /^#{1,6}\s+(.+)$/.exec(para) : null;
        if (heading) return <h2 key={idx} className="font-display text-xl leading-snug"><InlineProse text={heading[1]} /></h2>;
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
        aria-expanded={open}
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

export const MessageList = memo(function MessageList({
  messages,
  sending,
  chatPhase = sending ? "processing" : "idle",
  progressLabel = "Processing your request…",
  progressStartedAtMs = null,
  onOpen3d,
  onOpenMonument,
  onPickPrompt,
  onRetry,
  onEditUserMessage,
}: {
  messages: ChatMessageView[];
  sending: boolean;
  chatPhase?: ChatRequestPhase;
  progressLabel?: string;
  progressStartedAtMs?: number | null;
  onOpen3d: (block: Artifact3dBlock) => void;
  onOpenMonument?: (block: ArtifactMonumentBlock) => void;
  onPickPrompt: (prompt: string) => void;
  onRetry: (messageIndex: number) => void;
  onEditUserMessage?: (messageIndex: number, nextContent: string) => void;
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");

  async function handleCopy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1400);
    } catch {
      setCopiedId(null);
    }
  }

  return (
    <div data-chat-transcript className="mx-auto w-full max-w-3xl space-y-7 px-3 pt-6 pb-4 sm:px-7 sm:pt-10">
      {messages.map((msg, idx) => {
        if (msg.role === "user") {
          const isEditing = editingId === msg.id;
          return (
            <div key={msg.id} data-chat-turn="user" className="group flex scroll-mt-5 flex-col items-end gap-1">
              <div className="max-w-[92%] rounded-xl rounded-br-sm bg-surface px-4 py-2.5 text-[15px] leading-relaxed wrap-anywhere text-ink sm:max-w-[75%]">
                {msg.attachments?.length ? (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {msg.attachments.map((att) =>
                      att.dataUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={att.id}
                          src={att.dataUrl}
                          alt={att.name}
                          className="h-auto max-h-24 max-w-full rounded-md object-contain"
                        />
                      ) : (
                        <span key={att.id} className="rounded-lg border border-line bg-raised px-2 py-0.5 text-[11px]">
                          {att.name}
                        </span>
                      ),
                    )}
                  </div>
                ) : null}
                {isEditing ? (
                  <form
                    className="space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const trimmed = editDraft.trim();
                      if (!trimmed || !onEditUserMessage) return;
                      setEditingId(null);
                      onEditUserMessage(idx, trimmed);
                    }}
                  >
                    <textarea
                      rows={2}
                      maxLength={8000}
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      aria-label="Edit prompt"
                      className="w-full min-w-0 resize-y rounded-lg border border-line bg-raised px-2.5 py-1.5 text-base text-ink sm:min-w-[20rem]"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-md px-2.5 py-1 text-[12px] text-ink-muted hover:bg-raised"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={!editDraft.trim() || sending}
                        className="rounded-md bg-accent px-2.5 py-1 text-[12px] font-medium text-accent-ink disabled:opacity-40"
                      >
                        Save & send
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                )}
              </div>
              {onEditUserMessage && !sending && !isEditing ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(msg.id);
                    setEditDraft(msg.content);
                  }}
                  aria-label="Edit message"
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-ink-faint opacity-80 transition-opacity hover:bg-surface hover:text-ink sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
                >
                  <Pencil className="size-3" />
                  <span>Edit</span>
                </button>
              ) : null}
            </div>
          );
        }

        const isLast = idx === messages.length - 1;
        return (
          <article key={msg.id} data-chat-turn="assistant" aria-label="Studio response" className="min-w-0 scroll-mt-5 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
                <span className="flex size-6 items-center justify-center rounded-md bg-matcha text-ink">
                  <Mark className="size-4" />
                </span>
                Studio
              </div>
              <div className="min-w-0 space-y-2">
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
          </article>
        );
      })}

      {sending ? (
        <ChatProgressIndicator
          phase={chatPhase === "idle" ? "processing" : chatPhase}
          label={progressLabel}
          startedAtMs={progressStartedAtMs}
        />
      ) : null}
    </div>
  );
});
