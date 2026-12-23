"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { Artifact3dBlock, ArtifactMonumentBlock, ChatAttachment, ChatMessageView, ChatTurnResponse } from "@/lib/chat/schema";
import type { Geometry } from "@/lib/vision/schemas";
import { ChatComposer } from "./composer";
import { MessageList } from "./message-list";
import { describeChatActivity, type ChatRequestPhase } from "./progress-indicator";
import { WelcomeScreen } from "./welcome-screen";

const FullScreenArtifactViewer = dynamic(
  () => import("./artifact-viewer").then((m) => m.FullScreenArtifactViewer),
  { ssr: false },
);
const MonumentViewer = dynamic(() => import("./monument-viewer").then((m) => m.MonumentViewer), { ssr: false });

export function ChatWorkspace({
  initialConversationId,
  initialMessages = [],
  initialActiveGeometry = null,
  initialActiveTitle,
  initialActiveArtifactId,
  project,
  userId,
}: {
  initialConversationId?: string;
  initialMessages?: ChatMessageView[];
  initialActiveGeometry?: Geometry | null;
  initialActiveTitle?: string;
  initialActiveArtifactId?: string;
  project?: { id: string; name: string };
  userId: string;
}) {
  const [conversationId, setConversationId] = useState<string | undefined>(initialConversationId);
  const [messages, setMessages] = useState<ChatMessageView[]>(initialMessages);
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [toolPreference, setToolPreference] = useState<string | undefined>(undefined);
  const [activeGeometry, setActiveGeometry] = useState<Geometry | null>(initialActiveGeometry);
  const [activeTitle, setActiveTitle] = useState<string | undefined>(initialActiveTitle);
  const [activeArtifactId, setActiveArtifactId] = useState<string | undefined>(initialActiveArtifactId);
  const [chatPhase, setChatPhase] = useState<ChatRequestPhase>("idle");
  const [progressLabel, setProgressLabel] = useState("Processing your request…");
  const [progressStartedAtMs, setProgressStartedAtMs] = useState<number | null>(null);
  const [openingSavedChat, setOpeningSavedChat] = useState(false);
  const sending = chatPhase === "submitting" || chatPhase === "processing" || chatPhase === "opening";
  const [viewerModel, setViewerModel] = useState<{ title: string; geometry: Geometry } | null>(null);
  const [viewerMonument, setViewerMonument] = useState<ArtifactMonumentBlock | null>(null);
  const projectId = project?.id;

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const followResponse = useRef(true);
  const draftKeyRef = useRef(`studio:chat-draft:${userId}:${initialConversationId ?? (project ? `project:${project.id}` : "new")}`);
  const inputRef = useRef("");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(draftKeyRef.current) ?? "";
      inputRef.current = saved;
      // Restore after hydration so browser-only storage does not alter server rendering.
      setInput(saved);
    } catch { /* Storage can be unavailable in private or restricted browsing. */ }
  }, []);

  const changeInput = useCallback((value: string) => {
    inputRef.current = value;
    setInput(value);
    try {
      if (value) localStorage.setItem(draftKeyRef.current, value);
      else localStorage.removeItem(draftKeyRef.current);
    } catch { /* The composer remains usable without browser storage. */ }
  }, []);

  useEffect(() => {
    if (!messages.length || !followResponse.current) return;
    const reduced = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const region = scrollRef.current;
    const lastTurn = region?.querySelector("[data-chat-transcript]")?.lastElementChild;
    if (!sending && region && lastTurn?.getAttribute("data-chat-turn") === "assistant"
      && lastTurn.clientHeight > region.clientHeight * 0.65) {
      const previous = lastTurn.previousElementSibling;
      const context = previous?.getAttribute("data-chat-turn") === "user" && previous.clientHeight < region.clientHeight / 3
        ? previous : lastTurn;
      context.scrollIntoView({ behavior: "instant", block: "start" });
    } else {
      bottomRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "end" });
    }
  }, [messages.length, sending]);

  useEffect(() => () => {
    const pending = abortRef.current;
    abortRef.current = null;
    pending?.abort();
  }, []);

  const submitPrompt = useCallback(async (promptText: string, overrideAttachments?: ChatAttachment[], baseHistory?: ChatMessageView[]) => {
    const trimmed = promptText.trim();
    if (!trimmed || openingSavedChat || abortRef.current) return;

    const historyMessages = baseHistory ?? messages;
    const outgoingAttachments = overrideAttachments ?? attachments;
    const userMsg: ChatMessageView = {
      id: `user-${Date.now().toString(36)}`,
      role: "user",
      content: trimmed,
      attachments: outgoingAttachments,
      blocks: [],
      toolCalls: [],
      createdAt: new Date().toISOString(),
    };

    const nextMessages = [...messages, userMsg];
    followResponse.current = true;
    setMessages(nextMessages);
    if (!overrideAttachments && inputRef.current.trim() === trimmed) {
      setInput("");
      inputRef.current = "";
    }
    if (!overrideAttachments) setAttachments([]);
    const startedAt = Date.now();
    setProgressStartedAtMs(startedAt);
    setChatPhase("submitting");
    setProgressLabel(describeChatActivity({
      phase: "submitting",
      attachmentCount: outgoingAttachments.length,
      toolPreference,
      hasActiveModel: Boolean(activeGeometry),
    }));

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      setChatPhase("processing");
      setProgressLabel(describeChatActivity({
        phase: "processing",
        attachmentCount: outgoingAttachments.length,
        toolPreference,
        hasActiveModel: Boolean(activeGeometry),
      }));
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          conversationId,
          projectId,
          message: trimmed,
          attachments: outgoingAttachments,
          activeGeometry: activeArtifactId ? undefined : activeGeometry ?? undefined,
          activeArtifactId,
          toolPreference,
          history: historyMessages.filter((item) => item.role !== "system").slice(-6)
            .map((item) => ({ role: item.role, content: item.content.slice(0, 1000) })),
        }),
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errPayload?.error || `Request failed (${response.status})`);
      }

      const data = (await response.json()) as ChatTurnResponse;
      if (controller.signal.aborted) return;
      setConversationId(data.conversationId);
      const previousKey = draftKeyRef.current;
      const nextKey = data.conversationId.startsWith("local-") ? previousKey : `studio:chat-draft:${userId}:${data.conversationId}`;
      draftKeyRef.current = nextKey;
      try {
        if (nextKey !== previousKey) localStorage.removeItem(previousKey);
        if (inputRef.current) localStorage.setItem(nextKey, inputRef.current);
        else localStorage.removeItem(nextKey);
      } catch { /* The sent message is already handled by the server. */ }
      const currentUrl = new URL(window.location.href);
      if (!conversationId && !data.conversationId.startsWith("local-") && currentUrl.pathname === "/app"
        && !currentUrl.searchParams.has("c") && (currentUrl.searchParams.get("project") ?? undefined) === projectId) {
        const handledByShell = !window.dispatchEvent(new CustomEvent("studio:conversation-created", {
          cancelable: true,
          detail: { id: data.conversationId, title: data.conversationTitle },
        }));
        if (handledByShell) {
          setChatPhase("opening");
          setProgressLabel(describeChatActivity({ phase: "opening" }));
          setOpeningSavedChat(true);
          return;
        }
      }
      setMessages((cur) => [...cur, data.assistantMessage]);

      const modelBlock = data.assistantMessage.blocks?.find(
        (b): b is Artifact3dBlock => b.type === "artifact_3d" && !b.previewOnly,
      );
      if (modelBlock) {
        setActiveArtifactId(data.savedArtifactId ?? undefined);
        setActiveGeometry(modelBlock.geometry);
        setActiveTitle(modelBlock.title);
      }
      setToolPreference((current) => current === toolPreference ? undefined : current);
    } catch (err) {
      if (abortRef.current !== controller) return;
      if (!overrideAttachments) {
        if (!inputRef.current) changeInput(promptText);
        setAttachments((current) => [...current, ...outgoingAttachments.filter((attachment) =>
          !current.some((item) => item.id === attachment.id),
        )].slice(0, 4));
      }
      if ((err as { name?: string })?.name === "AbortError") {
        setMessages((cur) => [
          ...cur,
          {
            id: `abort-${Date.now().toString(36)}`,
            role: "assistant",
            content: "Response stopped.",
            attachments: [],
            blocks: [],
            toolCalls: [],
            errorCode: "aborted",
            createdAt: new Date().toISOString(),
          },
        ]);
      } else {
        const message = err instanceof Error ? err.message : "Could not reach Studio.";
        setMessages((cur) => [
          ...cur,
          {
            id: `err-${Date.now().toString(36)}`,
            role: "assistant",
            content: message,
            attachments: [],
            blocks: [
              {
                type: "error_recovery",
                id: `rec-${Date.now().toString(36)}`,
                title: "Connection interrupted",
                code: "network_error",
                message,
                suggestions: [{ label: "Try again", prompt: trimmed }],
              },
            ],
            toolCalls: [],
            errorCode: "network_error",
            createdAt: new Date().toISOString(),
          },
        ]);
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setChatPhase("idle");
        setProgressStartedAtMs(null);
      }
    }
  }, [activeArtifactId, activeGeometry, attachments, changeInput, conversationId, messages, openingSavedChat, projectId, toolPreference, userId]);

  const handleRetry = useCallback((assistantIndex: number) => {
    for (let i = assistantIndex - 1; i >= 0; i--) {
      if (messages[i]?.role === "user") {
        void submitPrompt(messages[i].content, messages[i].attachments, messages.slice(0, i));
        return;
      }
    }
  }, [messages, submitPrompt]);

  const handleEditUserMessage = useCallback((userIndex: number, nextContent: string) => {
    const target = messages[userIndex];
    if (!target || target.role !== "user") return;
    void submitPrompt(nextContent, target.attachments, messages.slice(0, userIndex));
  }, [messages, submitPrompt]);

  const openModel = useCallback((block: Artifact3dBlock) => {
    setViewerModel({ title: block.title, geometry: block.geometry });
  }, []);
  const pickPrompt = useCallback((prompt: string) => void submitPrompt(prompt), [submitPrompt]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {project ? (
        <div className="mx-auto w-full max-w-3xl px-4 pt-3 text-sm text-ink-muted">
          Project <Link href={`/app/projects/${project.id}`} className="inline-flex min-h-10 items-center text-accent hover:underline">{project.name}</Link>
        </div>
      ) : null}
      <div ref={scrollRef} role="region" aria-label="Conversation" tabIndex={messages.length ? 0 : undefined}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain focus-visible:outline-offset-[-3px]"
        onScroll={() => {
          const viewport = scrollRef.current;
          if (viewport) followResponse.current = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 96;
        }}
      >
        {messages.length === 0 ? (
          <div className="my-auto">
            <WelcomeScreen onPickPrompt={pickPrompt} />
          </div>
        ) : (
          <MessageList
            messages={messages}
            sending={sending}
            chatPhase={chatPhase}
            progressLabel={progressLabel}
            progressStartedAtMs={progressStartedAtMs}
            onOpen3d={openModel}
            onOpenMonument={setViewerMonument}
            onPickPrompt={pickPrompt}
            onRetry={handleRetry}
            onEditUserMessage={handleEditUserMessage}
          />
        )}
        <div ref={bottomRef} className="h-2" />
      </div>

      {openingSavedChat ? <p role="status" className="mx-auto w-full max-w-3xl px-4 text-sm text-ink-muted sm:px-7">Opening conversation…</p> : null}
      <ChatComposer
        value={input}
        onChange={changeInput}
        attachments={attachments}
        onAttachmentsChange={setAttachments}
        toolPreference={toolPreference}
        onToolPreferenceChange={setToolPreference}
        activeModelTitle={activeTitle}
        openingSavedChat={openingSavedChat}
        sending={sending}
        onSend={() => void submitPrompt(input)}
        onStop={() => abortRef.current?.abort()}
      />

      {viewerModel ? (
        <FullScreenArtifactViewer
          title={viewerModel.title}
          geometry={viewerModel.geometry}
          onClose={() => setViewerModel(null)}
          onAttachSnapshot={(dataUrl) => {
            if (attachments.length >= 4 || dataUrl.length > 333_358) {
              toast.error(attachments.length >= 4 ? "Remove an image before attaching another." : "This snapshot is too large for chat. Capture it as a file and use Vision.");
              return false;
            }
            setAttachments((cur) => [
              ...cur,
              {
                id: `snap-${Date.now().toString(36)}`,
                name: `${viewerModel.title}-view.png`,
                mime: "image/png",
                kind: "image",
                dataUrl,
              },
            ]);
            return true;
          }}
        />
      ) : null}
      {viewerMonument ? <MonumentViewer id={viewerMonument.monumentId} title={viewerMonument.title} onClose={() => setViewerMonument(null)} /> : null}
    </div>
  );
}
