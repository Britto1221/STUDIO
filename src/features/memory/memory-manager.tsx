"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/misc";
import { MEMORY_CATEGORIES, type MemoryCategory } from "@/lib/memory/engine";

type Memory = {
  id: string;
  content: string;
  category: MemoryCategory;
  importance: number;
  confidence: number;
  sourceConversationId: string;
  sourceMessageIds: string[];
  createdAt: string;
  updatedAt: string;
  status: "active" | "review" | "superseded";
};
type ProcessingEvent = { id: string; conversation_id: string; message_id: string; status: string; created_at: string };

const CATEGORY_LABELS: Record<MemoryCategory, string> = {
  user_preference: "User preference",
  user_instruction: "User instruction",
  long_term_goal: "Long-term goal",
  important_fact: "Important fact",
  working_style: "Working style",
  project_independent_context: "Project-independent context",
  repeated_requirement: "Repeated requirement",
  explicit_request: "Explicitly requested",
};

function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown date" : date.toLocaleDateString();
}

export function MemoryManager({ initialMemories, initialEvents = [] }: { initialMemories: Memory[]; initialEvents?: ProcessingEvent[] }) {
  const [memories, setMemories] = useState(initialMemories);
  const [events, setEvents] = useState(initialEvents);
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Memory | null>(null);
  const [pending, startTransition] = useTransition();
  const hasMounted = useRef(false);

  useEffect(() => {
    if (!hasMounted.current) {
      hasMounted.current = true;
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      const response = await fetch(`/api/memories?q=${encodeURIComponent(query)}`, { cache: "no-store" });
      if (!active || !response.ok) return;
      const result = (await response.json()) as { memories: Memory[]; events?: ProcessingEvent[] };
      if (active && Array.isArray(result.memories)) setMemories(result.memories);
      if (active && Array.isArray(result.events)) setEvents(result.events);
    }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [query]);

  const save = () => {
    if (!draft) return;
    startTransition(async () => {
      const response = await fetch(`/api/memories/${draft.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: draft.content, category: draft.category, importance: draft.importance, confidence: draft.confidence }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({})) as { error?: string };
        toast.error(result.error ?? "Could not update memory.");
        return;
      }
      setMemories((current) => current.map((memory) => memory.id === draft.id ? { ...draft, status: "active" } : memory));
      setEditingId(null);
      setDraft(null);
      toast.success("Memory updated");
    });
  };

  const remove = (id: string) => startTransition(async () => {
    const response = await fetch(`/api/memories/${id}`, { method: "DELETE" });
    if (!response.ok) {
      toast.error("Could not delete memory.");
      return;
    }
    setMemories((current) => current.filter((memory) => memory.id !== id));
    if (editingId === id) {
      setEditingId(null);
      setDraft(null);
    }
    toast.success("Memory deleted");
  });

  return (
    <div className="flex flex-col gap-4 p-5">
      <Field label="Search memories" hint="Search saved notes by their content.">
        {(id, describedBy) => <Input id={id} aria-describedby={describedBy} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search" />}
      </Field>
      {memories.length === 0 ? (
        <Notice tone="accent" title={query ? "No matching memories" : "No memories saved yet"}>
          {query ? "Try another search phrase." : "When Studio identifies a clear, useful preference or instruction in a conversation, it can save a memory here."}
        </Notice>
      ) : (
        <div className="flex flex-col divide-y divide-line">
          {memories.map((memory) => {
            const isEditing = editingId === memory.id && draft?.id === memory.id;
            return (
              <article key={memory.id} className="flex flex-col gap-3 py-4 first:pt-0">
                {isEditing && draft ? (
                  <>
                    <Field label="Memory">
                      {(id, describedBy) => <Input id={id} aria-describedby={describedBy} value={draft.content} maxLength={500} onChange={(event) => setDraft({ ...draft, content: event.target.value })} />}
                    </Field>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Field label="Category">
                        {(id) => <Select id={id} value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value as MemoryCategory })}>{MEMORY_CATEGORIES.map((category) => <option key={category} value={category}>{CATEGORY_LABELS[category]}</option>)}</Select>}
                      </Field>
                      <Field label="Importance (1–5)">
                        {(id) => <Select id={id} value={draft.importance} onChange={(event) => setDraft({ ...draft, importance: Number(event.target.value) })}>{[1, 2, 3, 4, 5].map((level) => <option key={level} value={level}>{level}</option>)}</Select>}
                      </Field>
                      <Field label="Confidence">
                        {(id) => <Select id={id} value={draft.confidence} onChange={(event) => setDraft({ ...draft, confidence: Number(event.target.value) })}>{[0.4, 0.6, 0.8, 0.9, 1].map((level) => <option key={level} value={level}>{Math.round(level * 100)}%</option>)}</Select>}
                      </Field>
                    </div>
                    <div className="flex gap-2"><Button type="button" variant="primary" disabled={pending} onClick={save}>Save changes</Button><Button type="button" variant="ghost" onClick={() => { setEditingId(null); setDraft(null); }}>Cancel</Button></div>
                  </>
                ) : (
                  <>
                    <p className="text-sm leading-relaxed text-ink">{memory.content}</p>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-muted">
                      <span>{CATEGORY_LABELS[memory.category]}</span>
                      <span>Importance {memory.importance}/5</span>
                      <span>Confidence {Math.round(memory.confidence * 100)}%</span>
                      <span>Status: {memory.status === "review" ? "Needs review" : memory.status}</span>
                      <span>Created {dateLabel(memory.createdAt)}</span>
                      <span>Updated {dateLabel(memory.updatedAt)}</span>
                    </div>
                    <p className="break-all text-xs text-ink-muted">Source conversation {memory.sourceConversationId}{memory.sourceMessageIds.length ? ` · source messages ${memory.sourceMessageIds.join(", ")}` : ""}</p>
                    <div className="flex gap-2">
                      <Button type="button" variant="secondary" disabled={pending} onClick={() => { setEditingId(memory.id); setDraft(memory); }}>Edit</Button>
                      <Button type="button" variant="ghost" disabled={pending} onClick={() => remove(memory.id)}>Delete</Button>
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
      {events.length > 0 && (
        <section className="border-t border-line pt-4" aria-labelledby="memory-status-heading">
          <h2 id="memory-status-heading" className="mb-2 text-sm font-medium text-ink">Recent processing status</h2>
          <ul className="flex flex-col gap-1 text-xs text-ink-muted">
            {events.map((event) => <li key={event.id}>{event.status} · conversation {event.conversation_id} · {dateLabel(event.created_at)}</li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
