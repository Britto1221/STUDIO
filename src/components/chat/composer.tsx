"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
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
  openingSavedChat = false,
  sending,
  onSend,
  onStop,
}: {
  value: string;
  onChange: (value: string) => void;
  attachments: ChatAttachment[];
  onAttachmentsChange: Dispatch<SetStateAction<ChatAttachment[]>>;
  toolPreference?: string;
  onToolPreferenceChange: (tool?: string) => void;
  activeModelTitle?: string;
  openingSavedChat?: boolean;
  sending: boolean;
  onSend: () => void;
  onStop: () => void;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [attachmentError, setAttachmentError] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const sheetRef = useRef<HTMLDialogElement>(null);
  const readingFiles = useRef(false);
  const [reading, setReading] = useState(false);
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
    if (!fileList?.length || readingFiles.current || openingSavedChat) return;
    readingFiles.current = true;
    setReading(true);
    sheetRef.current?.close();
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
    if (added.length) onAttachmentsChange((current) => [...current, ...added].slice(0, 4));
    setAttachmentError(errors.join(" "));
    setReading(false);
    readingFiles.current = false;
  }

  function handleFileInput(input: HTMLInputElement) {
    void handleFiles(input.files);
    input.value = "";
  }

  return (
    <div
      className="mx-auto w-full max-w-3xl shrink-0 bg-canvas px-3 pt-2 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-7 sm:pb-5"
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
          <dialog
            ref={sheetRef}
            id="studio-composer-tools"
            aria-label="Attachments and architectural tools"
            onClose={() => setSheetOpen(false)}
            onClick={(event) => { if (event.target === event.currentTarget) sheetRef.current?.close(); }}
            className="fixed inset-x-0 bottom-0 m-0 max-h-[calc(100dvh-2rem)] w-full max-w-none overflow-auto rounded-t-xl border border-line bg-raised p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-ink backdrop:bg-black/30 sm:inset-0 sm:m-auto sm:max-w-lg sm:rounded-xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="font-display text-[16px] font-medium text-ink">Attach or pick a tool</span>
              <button
                type="button"
                onClick={() => sheetRef.current?.close()}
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
                      sheetRef.current?.close();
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
          </dialog>

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleFileInput(e.currentTarget)}
      />
      <input
        ref={photoInputRef}
        aria-label="Reference photos"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        className="hidden"
        onChange={(e) => handleFileInput(e.currentTarget)}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        className="hidden"
        onChange={(e) => handleFileInput(e.currentTarget)}
      />

      <div
        className={cn(
          "rounded-xl border bg-raised p-2 transition-colors",
          dragging ? "border-accent bg-matcha/30" : "border-line-strong focus-within:border-accent",
        )}
      >
        {attachmentError ? <p role="alert" className="mb-2 px-1 text-sm text-danger">{attachmentError}</p> : null}
        {(attachments.length > 0 || toolPreference || activeModelTitle) ? (
          <div className="mb-2 flex max-h-[min(8rem,24dvh)] flex-wrap items-center gap-1.5 overflow-y-auto px-1">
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
                  <img src={att.dataUrl} alt="" className="size-8 rounded object-contain" />
                ) : null}
                <span className="max-w-[140px] truncate">{att.name}</span>
                <button
                  type="button"
                  onClick={() => onAttachmentsChange((current) => current.filter((a) => a.id !== att.id))}
                  aria-label={`Remove ${att.name}`}
                  className="flex size-8 items-center justify-center text-ink-muted hover:text-ink"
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
            onClick={() => { sheetRef.current?.showModal(); setSheetOpen(true); }}
            disabled={reading || openingSavedChat}
            className="flex size-11 shrink-0 items-center justify-center rounded-lg text-ink hover:bg-surface disabled:opacity-50"
            aria-label="Open attachments and tools"
            aria-controls="studio-composer-tools"
            aria-haspopup="dialog"
            aria-expanded={sheetOpen}
          >
            <Plus className="size-5" />
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            maxLength={8000}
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
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229
                && !window.matchMedia?.("(pointer: coarse)").matches) {
                e.preventDefault();
                if (!sending && !openingSavedChat && !readingFiles.current && value.trim()) onSend();
              }
            }}
            placeholder="Message Studio"
            aria-label="Message Studio"
            className="max-h-[min(10rem,28dvh)] min-h-11 min-w-0 flex-1 resize-none rounded-md bg-transparent px-1 py-2.5 text-base leading-snug text-ink placeholder:text-ink-faint"
          />

          {sending ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop response"
              className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-strawberry text-ink hover:opacity-90"
            >
              <Square className="size-4 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSend}
              disabled={!value.trim() || reading || openingSavedChat}
              aria-label="Send message"
              className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-ink transition-opacity disabled:opacity-40"
            >
              <ArrowUp className="size-5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
