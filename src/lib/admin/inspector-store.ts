import type { PromptInspectionSnapshot } from "@/lib/chat/prompt-inspector";

export interface RecordedInspectionSnapshot extends PromptInspectionSnapshot {
  id: string;
  source: "live_provider_payload" | "local_preview";
}

const MAX_SNAPSHOTS = 40;

const g = globalThis as unknown as {
  __studioPromptInspections?: RecordedInspectionSnapshot[];
};

function getStore(): RecordedInspectionSnapshot[] {
  if (!g.__studioPromptInspections) g.__studioPromptInspections = [];
  return g.__studioPromptInspections;
}

/** Records a secret-free prompt inspection snapshot into the bounded runtime buffer. */
export function recordPromptInspectionSnapshot(
  snapshot: PromptInspectionSnapshot,
  source: RecordedInspectionSnapshot["source"] = "live_provider_payload",
): RecordedInspectionSnapshot {
  const recorded: RecordedInspectionSnapshot = {
    ...snapshot,
    id: `insp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    source,
  };
  const store = getStore();
  store.unshift(recorded);
  if (store.length > MAX_SNAPSHOTS) store.length = MAX_SNAPSHOTS;
  return recorded;
}

export function listPromptInspectionSnapshots(limit = 25): RecordedInspectionSnapshot[] {
  return getStore().slice(0, Math.max(1, Math.min(limit, MAX_SNAPSHOTS)));
}
