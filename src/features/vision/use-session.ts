"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { saveVisionSession } from "./actions";
import { readVisionDraft, writeVisionDraft } from "./browser";
import { visionInput, type VisionInput } from "./session";

export function useVisionSession(id: string, ownerId: string, initial: VisionInput, updatedAt: string) {
  const key = `${ownerId}/${id}`;
  const [draft, setDraft] = useState(initial);
  const [recovery, setRecovery] = useState<VisionInput | null>(null);
  const [status, setStatus] = useState("Saved");
  const latest = useRef(initial);
  const persisted = useRef(initial);
  const revision = useRef(updatedAt);
  const sequence = useRef<Promise<boolean>>(Promise.resolve(true));

  useEffect(() => {
    let active = true;
    void readVisionDraft(key).then((saved) => {
      if (active && saved && JSON.stringify(saved) !== JSON.stringify(initial)) setRecovery(saved);
    }).catch(() => {});
    return () => { active = false; };
  }, [initial, key]);

  const update = useCallback((change: (input: VisionInput) => VisionInput) => {
    const input = change(latest.current);
    latest.current = input;
    setDraft(input);
    setStatus("Saving…");
    void writeVisionDraft(key, input).catch(() => {});
    return input;
  }, [key]);

  const flush = useCallback(() => {
    const persist = async () => {
      const input = latest.current;
      if (input === persisted.current) return true;
      if (!visionInput.safeParse(input).success) {
        setStatus("Check the session name and fields");
        return false;
      }
      try {
        const saved = await saveVisionSession(id, input, revision.current);
        if (!saved.ok) {
          setStatus(saved.message);
          return false;
        }
        revision.current = saved.updatedAt;
        persisted.current = input;
        if (latest.current === input) {
          setStatus("Saved");
          await writeVisionDraft(key).catch(() => {});
        }
        return true;
      } catch {
        setStatus("Could not save. Check your connection.");
        return false;
      }
    };
    sequence.current = sequence.current.then(persist, persist);
    return sequence.current;
  }, [id, key]);

  useEffect(() => {
    const timer = setTimeout(() => { void flush(); }, 700);
    return () => clearTimeout(timer);
  }, [draft, flush]);

  function recover(useSaved: boolean) {
    if (useSaved && recovery) update(() => recovery);
    else void writeVisionDraft(key).catch(() => {});
    setRecovery(null);
  }

  return { draft, flush, recover, recovery, status, update };
}
