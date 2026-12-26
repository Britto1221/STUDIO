"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import {
  OPENROUTER_MODEL_REGISTRY,
  type ReasoningEffortLevel,
} from "@/lib/openrouter/registry";

interface MessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  model?: string;
}

export function LibreChatStudioShell({
  initialConversationId,
}: {
  initialConversationId?: string;
}) {
  const [selectedModelName, setSelectedModelName] = useState<string>("Sonnet 5.6");
  const modelEntry =
    OPENROUTER_MODEL_REGISTRY.find((m) => m.displayName === selectedModelName) ??
    OPENROUTER_MODEL_REGISTRY[2];

  const [effort, setEffort] = useState<ReasoningEffortLevel>(modelEntry.defaultEffort);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conversationId] = useState(() => initialConversationId ?? `lc-${Date.now()}`);

  const handleModelChange = (nextModel: string) => {
    setSelectedModelName(nextModel);
    const nextEntry = OPENROUTER_MODEL_REGISTRY.find((m) => m.displayName === nextModel);
    if (nextEntry && !(nextEntry.supportedEfforts as readonly string[]).includes(effort)) {
      setEffort(nextEntry.defaultEffort);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;

    const userMsg: MessageItem = { id: `u-${Date.now()}`, role: "user", content: trimmed };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setSending(true);
    setError(null);

    try {
      const res = await fetch("/api/librechat-fe/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: selectedModelName,
          reasoning_effort: effort,
          stream: true,
          conversationId,
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      if (!res.ok || !res.body) {
        const errJson = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(errJson?.error?.message ?? `Request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let accumulated = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunkText = decoder.decode(value, { stream: true });
        for (const line of chunkText.split("\n")) {
          if (!line.startsWith("data: ")) continue;
          const payload = line.slice(6).trim();
          if (payload === "[DONE]") continue;
          try {
            const parsed = JSON.parse(payload) as {
              choices?: Array<{ delta?: { content?: string } }>;
            };
            accumulated += parsed.choices?.[0]?.delta?.content ?? "";
          } catch {
            // ignore partial SSE line
          }
        }
      }

      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: "assistant", content: accumulated || "Done.", model: selectedModelName },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto flex h-[calc(100dvh-5rem)] w-full max-w-3xl flex-col justify-between px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <label className="text-xs text-muted-foreground" htmlFor="lc-model-select">
            Model
          </label>
          <select
            id="lc-model-select"
            aria-label="Select model"
            value={selectedModelName}
            onChange={(e) => handleModelChange(e.target.value)}
            className="rounded-lg border border-border bg-card px-2.5 py-1 text-xs"
          >
            {OPENROUTER_MODEL_REGISTRY.map((m) => (
              <option key={m.displayName} value={m.displayName}>
                {m.displayName}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs text-muted-foreground" htmlFor="lc-effort-select">
            Reasoning
          </label>
          <select
            id="lc-effort-select"
            aria-label="Select reasoning effort"
            value={effort}
            onChange={(e) => setEffort(e.target.value as ReasoningEffortLevel)}
            className="rounded-lg border border-border bg-card px-2.5 py-1 text-xs"
          >
            {modelEntry.supportedEfforts.map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto py-4" data-testid="lc-message-list">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <h1 className="font-serif text-2xl font-normal">Evening, how are things?</h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Studio · LibreChat Frontend ({selectedModelName} · {effort})
            </p>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                  m.role === "user" ? "bg-accent text-foreground" : "bg-card text-foreground"
                }`}
              >
                <p className="whitespace-pre-wrap">{m.content}</p>
              </div>
            </div>
          ))
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2">
        <input
          type="text"
          aria-label="Ask Studio"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask Studio"
          className="flex-1 bg-transparent text-sm outline-none"
        />
        <button
          type="submit"
          aria-label="Send message"
          disabled={sending || !input.trim()}
          className="flex h-8 w-8 items-center justify-center rounded-full bg-foreground text-background disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
