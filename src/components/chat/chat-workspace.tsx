"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Artifact3dBlock, ArtifactMonumentBlock, ChatAttachment, ChatMessageView, ChatTurnResponse } from "@/lib/chat/schema";
import type { Geometry } from "@/lib/vision/schemas";
import { ChatComposer } from "./composer";
import { MessageList } from "./message-list";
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
  userName,
  userId,
}: {
  initialConversationId?: string;
  initialMessages?: ChatMessageView[];
  initialActiveGeometry?: Geometry | null;
  initialActiveTitle?: string;
  initialActiveArtifactId?: string;
  project?: { id: string; name: string };
  userName?: string | null;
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
  const [sending, setSending] = useState(false);
  const [viewerModel, setViewerModel] = useState<{ title: string; geometry: Geometry } | null>(null);
  const [viewerMonument, setViewerMonument] = useState<ArtifactMonumentBlock | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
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

  function changeInput(value: string) {
    inputRef.current = value;
    setInput(value);
    try {
      if (value) localStorage.setItem(draftKeyRef.current, value);
      else localStorage.removeItem(draftKeyRef.current);
    } catch { /* The composer remains usable without browser storage. */ }
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, sending]);

  async function submitPrompt(promptText: string, overrideAttachments?: ChatAttachment[], baseHistory?: ChatMessageView[]) {
    const trimmed = promptText.trim();
    if (!trimmed || sending) return;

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

    const nextMessages = [...historyMessages, userMsg];
    setMessages(nextMessages);
    setInput("");
    inputRef.current = "";
    if (!overrideAttachments) setAttachments([]);
    setSending(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          conversationId,
          projectId: project?.id,
          message: trimmed,
          attachments: outgoingAttachments,
          activeGeometry: activeGeometry ?? undefined,
          activeArtifactId,
          toolPreference,
          history: historyMessages.slice(-12).map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errPayload?.error || `Request failed (${response.status})`);
      }

      const data = (await response.json()) as ChatTurnResponse;
      setConversationId(data.conversationId);
      try {
        const nextKey = data.conversationId.startsWith("local-") ? draftKeyRef.current : `studio:chat-draft:${userId}:${data.conversationId}`;
        if (nextKey !== draftKeyRef.current) localStorage.removeItem(draftKeyRef.current);
        draftKeyRef.current = nextKey;
        if (inputRef.current) localStorage.setItem(nextKey, inputRef.current);
        else localStorage.removeItem(nextKey);
      } catch { /* The sent message is already handled by the server. */ }
      if (!data.conversationId.startsWith("local-") && window.location.pathname === "/app"
        && new URL(window.location.href).searchParams.get("c") === (conversationId ?? null)) {
        const url = new URL(window.location.href);
        url.searchParams.set("c", data.conversationId);
        url.searchParams.delete("project");
        window.history.replaceState(null, "", url);
      }
      setMessages((cur) => [...cur, data.assistantMessage]);

      const modelBlock = data.assistantMessage.blocks?.find(
        (b): b is Artifact3dBlock => b.type === "artifact_3d" && !b.previewOnly,
      );
      if (modelBlock) {
        if (data.savedArtifactId) setActiveArtifactId(data.savedArtifactId);
        setActiveGeometry(modelBlock.geometry);
        setActiveTitle(modelBlock.title);
      }
      setToolPreference(undefined);
    } catch (err) {
      if (!inputRef.current && !overrideAttachments) changeInput(promptText);
      if ((err as { name?: string })?.name === "AbortError") {
        setMessages((cur) => [
          ...cur,
          {
            id: `abort-${Date.now().toString(36)}`,
            role: "assistant",
            content: "Generation stopped cleanly.",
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
      abortRef.current = null;
      setSending(false);
    }
  }

  function handleRetry(assistantIndex: number) {
    for (let i = assistantIndex - 1; i >= 0; i--) {
      if (messages[i]?.role === "user") {
        void submitPrompt(messages[i].content, messages[i].attachments, messages.slice(0, i));
        return;
      }
    }
  }

  function handleEditUserMessage(userIndex: number, nextContent: string) {
    const target = messages[userIndex];
    if (!target || target.role !== "user") return;
    void submitPrompt(nextContent, target.attachments, messages.slice(0, userIndex));
  }

  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] flex-col md:min-h-[100dvh]">
      {project ? (
        <div className="mx-auto w-full max-w-3xl px-4 pt-3 text-sm text-ink-muted">
          Project <Link href={`/app/projects/${project.id}`} className="inline-flex min-h-10 items-center text-accent hover:underline">{project.name}</Link>
        </div>
      ) : null}
      <div className="flex-1">
        {messages.length === 0 ? (
          <WelcomeScreen
            userName={userName}
            onPickPrompt={(prompt) => {
              void submitPrompt(prompt);
            }}
          />
        ) : (
          <MessageList
            messages={messages}
            sending={sending}
            onOpen3d={(block) => setViewerModel({ title: block.title, geometry: block.geometry })}
            onOpenMonument={setViewerMonument}
            onPickPrompt={(prompt) => {
              void submitPrompt(prompt);
            }}
            onRetry={handleRetry}
            onEditUserMessage={handleEditUserMessage}
          />
        )}
        <div ref={bottomRef} className="h-2" />
      </div>

      <ChatComposer
        value={input}
        onChange={changeInput}
        attachments={attachments}
        onAttachmentsChange={setAttachments}
        toolPreference={toolPreference}
        onToolPreferenceChange={setToolPreference}
        activeModelTitle={activeTitle}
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
              window.alert(attachments.length >= 4 ? "Remove an image before attaching another." : "This snapshot is too large for chat. Capture it as a file and use Vision.");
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
