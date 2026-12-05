"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Box, Calculator, Camera, FileText, Image as ImageIcon, Layers, Palette, Plus, ShieldCheck, Square, X } from "lucide-react";
import type { ChatAttachment } from "@/lib/chat/schema";
import { checkFile } from "@/lib/security/file-signature";
import { cn } from "@/lib/utils";

const TOOL_OPTIONS = [
  { id: "3d", label: "3D Model", icon: Box, hint: "Compose or edit 3D architecture" },
  { id: "staircase", label: "Staircase", icon: Calculator, hint: "Risers, treads & run" },
  { id: "site-coverage", label: "FAR & Coverage", icon: Layers, hint: "Ground ratio & plot limits" },
  { id: "palette", label: "Palette", icon: Palette, hint: "Material & colour scheme" },
  { id: "protect", label: "Protect", icon: ShieldCheck, hint: "Check locked reference geometry" },
  { id: "library", label: "Library", icon: FileText, hint: "BIM rules & precedents" },
] as const;

async function readImageAttachment(file: File): Promise<ChatAttachment> {
  const dataUrl = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
  return {
    id: `att-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: file.name || "image.png",
    mime: file.type || "image/png",
    kind: "image",
    sizeBytes: file.size,
    dataUrl: dataUrl.length <= 350_000 ? dataUrl : undefined,
  };
}

export function ChatComposer({
  value,
  onChange,
  attachments,
  onAttachmentsChange,
  toolPreference,
  onToolPreferenceChange,
  activeModelTitle,
  sending,
  onSend,
  onStop,
}: {
  value: string;
  onChange: (value: string) => void;
  attachments: ChatAttachment[];
  onAttachmentsChange: (next: ChatAttachment[]) => void;
  toolPreference?: string;
  onToolPreferenceChange: (tool?: string) => void;
  activeModelTitle?: string;
  sending: boolean;
  onSend: () => void;
  onStop: () => void;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [attachmentError, setAttachmentError] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [value]);

  async function handleFiles(fileList: FileList | null) {
    if (!fileList?.length) return;
    const added: ChatAttachment[] = [];
    const errors: string[] = [];
    const files = Array.from(fileList);
    for (const file of files) {
      if (attachments.length + added.length >= 4) { errors.push("Up to four images can be attached."); break; }
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
        errors.push(`${file.name}: chat supports PNG, JPEG and WebP images. Use Vision for other files.`);
        continue;
      }
      if (file.size > 250_000) { errors.push(`${file.name}: chat images must be 250 KB or smaller. Use Vision for larger images.`); continue; }
      try {
        const checked = await checkFile(file);
        if (!checked.ok) { errors.push(`${file.name}: ${checked.reason}`); continue; }
        const attachment = await readImageAttachment(file);
        if (!attachment.dataUrl) { errors.push(`${file.name}: could not read the image.`); continue; }
        added.push(attachment);
      } catch { errors.push(`${file.name}: could not read the image.`); }
    }
    if (added.length) onAttachmentsChange([...attachments, ...added]);
    setAttachmentError(errors.join(" "));
    setSheetOpen(false);
  }

  return (
    <div
      className="sticky bottom-0 z-20 mx-auto w-full max-w-3xl bg-gradient-to-t from-canvas via-canvas/95 to-transparent px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void handleFiles(e.dataTransfer.files);
      }}
    >
      {/* Mobile Bottom Sheet / Desktop Popover for + attachments & tools */}
      {sheetOpen ? (
        <>
          <div
            className="fixed inset-0 z-30 bg-black/25 backdrop-blur-[1px]"
            onClick={() => setSheetOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-label="Attachments and architectural tools"
            className="fixed inset-x-0 bottom-0 z-40 rounded-t-3xl border border-line bg-raised p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:absolute sm:inset-x-4 sm:bottom-full sm:mb-2 sm:rounded-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="font-display text-[16px] font-medium text-ink">Attach or pick a tool</span>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                className="flex size-8 items-center justify-center rounded-full text-ink-muted hover:bg-surface"
                aria-label="Close attachment menu"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="mb-4 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-surface/70 p-3 text-[12px] font-medium text-ink hover:bg-surface"
              >
                <Camera className="size-5 text-accent" />
                <span>Camera</span>
              </button>
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-surface/70 p-3 text-[12px] font-medium text-ink hover:bg-surface"
              >
                <ImageIcon className="size-5 text-accent" />
                <span>Photos</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-surface/70 p-3 text-[12px] font-medium text-ink hover:bg-surface"
              >
                <FileText className="size-5 text-accent" />
                <span>Files</span>
              </button>
            </div>

            <p className="mb-2 text-[11px] font-medium tracking-wide text-ink-muted uppercase">Studio tools</p>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {TOOL_OPTIONS.map((t) => {
                const Icon = t.icon;
                const active = toolPreference === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      onToolPreferenceChange(active ? undefined : t.id);
                      setSheetOpen(false);
                    }}
                    className={cn(
                      "flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-[12px] transition-colors",
                      active ? "border-accent bg-matcha text-ink font-medium" : "border-line bg-canvas text-ink hover:bg-surface",
                    )}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span className="truncate">{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      ) : null}

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => void handleFiles(e.target.files)}
      />
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => void handleFiles(e.target.files)}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.txt,.md,.json,image/*"
        multiple
        className="hidden"
        onChange={(e) => void handleFiles(e.target.files)}
      />

      <div
        className={cn(
          "rounded-[24px] border bg-raised px-3 py-2 shadow-[0_4px_18px_rgba(53,50,46,0.06)] transition-colors",
          dragging ? "border-accent bg-matcha/30" : "border-line focus-within:border-line-strong",
        )}
      >
        {attachmentError ? <p role="alert" className="mb-2 px-1 text-sm text-danger">{attachmentError}</p> : null}
        {(attachments.length > 0 || toolPreference || activeModelTitle) ? (
          <div className="mb-2 flex flex-wrap items-center gap-1.5 px-1">
            {activeModelTitle ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-matcha/70 px-2.5 py-0.5 text-[11px] font-medium text-ink">
                <Box className="size-3" />
                <span className="max-w-[160px] truncate">{activeModelTitle}</span>
              </span>
            ) : null}
            {toolPreference ? (
              <button
                type="button"
                onClick={() => onToolPreferenceChange(undefined)}
                className="inline-flex items-center gap-1 rounded-full bg-butter px-2.5 py-0.5 text-[11px] font-medium text-ink"
              >
                <span>Tool: {TOOL_OPTIONS.find((t) => t.id === toolPreference)?.label ?? toolPreference}</span>
                <X className="size-3" />
              </button>
            ) : null}
            {attachments.map((att) => (
              <span
                key={att.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] text-ink"
              >
                {att.dataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={att.dataUrl} alt="" className="size-8 rounded object-cover" />
                ) : null}
                <span className="max-w-[140px] truncate">{att.name}</span>
                <button
                  type="button"
                  onClick={() => onAttachmentsChange(attachments.filter((a) => a.id !== att.id))}
                  aria-label={`Remove ${att.name}`}
                  className="text-ink-muted hover:text-ink"
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <div className="flex items-end gap-2">
          <button
            type="button"
            onClick={() => setSheetOpen((v) => !v)}
            className="flex size-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink hover:bg-surface/80"
            aria-label="Open attachments and tools"
            aria-expanded={sheetOpen}
          >
            <Plus className="size-5" />
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onPaste={(e) => {
              const items = Array.from(e.clipboardData?.files ?? []);
              if (items.some((f) => f.type.startsWith("image/"))) {
                e.preventDefault();
                void handleFiles(e.clipboardData.files);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (!sending && value.trim()) onSend();
              }
            }}
            placeholder="Ask me anything..."
            aria-label="Message Studio"
            className="max-h-40 min-h-10 flex-1 resize-none bg-transparent py-2 text-[15px] leading-snug text-ink placeholder:text-ink-faint focus:outline-none"
          />

          {sending ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop response"
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-clay-soft text-ink hover:opacity-90"
            >
              <Square className="size-4 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSend}
              disabled={!value.trim()}
              aria-label="Send message"
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink transition-opacity disabled:opacity-35"
            >
              <ArrowUp className="size-5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
