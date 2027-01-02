import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface AgentGenerationJob {
  streamId: string;
  userId: string;
  conversationId: string;
  createdAt: number;
  status: "active" | "completed" | "error" | "aborted";
  chunks: Uint8Array[];
  listeners: Set<{
    onChunk: (chunk: Uint8Array) => void;
    onDone: () => void;
  }>;
  done: boolean;
  cleanupTimer?: ReturnType<typeof setTimeout>;
}

const JOB_RETENTION_MS = 5 * 60 * 1000;
const DB_POLL_INTERVAL_MS = 100;
const DB_FLUSH_INTERVAL_MS = 100;
const MAX_DB_WAIT_MS = 50 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const g = globalThis as unknown as {
  __studioLibreChatJobs?: Map<string, AgentGenerationJob>;
};

function getJobMap(): Map<string, AgentGenerationJob> {
  if (!g.__studioLibreChatJobs) g.__studioLibreChatJobs = new Map();
  return g.__studioLibreChatJobs;
}

function isSupabaseReady(supabase: SupabaseClient | null | undefined, userId: string): boolean {
  return Boolean(supabase && typeof supabase.from === "function" && UUID_RE.test(userId));
}

/**
 * Registers a user-scoped resumable generation job wrapping a live LibreChat SSE stream.
 * Writes job state and ordered SSE chunks to Supabase (`agent_generation_jobs` +
 * `agent_generation_job_events`) when an authenticated RLS-bound client is provided, so
 * Vercel multi-instance `GET /stream/:streamId` requests can replay/follow jobs created on
 * another serverless instance. Keeps in-memory fast path for same-instance delivery & tests.
 */
export function startAgentGenerationJob(input: {
  userId: string;
  conversationId: string;
  stream: ReadableStream<Uint8Array>;
  streamId?: string;
  supabase?: SupabaseClient | null;
  /** Optional platform lifecycle hook (e.g. Next.js `after()`) keeping the worker alive after POST returns. */
  scheduleBackgroundTask?: (task: () => Promise<void>) => void;
}): AgentGenerationJob {
  const map = getJobMap();
  const streamId = input.streamId ?? input.conversationId ?? randomUUID();
  const now = Date.now();
  const job: AgentGenerationJob = {
    streamId,
    userId: input.userId,
    conversationId: input.conversationId,
    createdAt: now,
    status: "active",
    chunks: [],
    listeners: new Set(),
    done: false,
  };
  map.set(streamId, job);

  const persist = isSupabaseReady(input.supabase, input.userId) ? input.supabase! : null;
  const decoder = new TextDecoder();

  const initPromise = persist
    ? Promise.resolve(
        persist
          .from("agent_generation_jobs")
          .upsert({
            id: streamId,
            user_id: input.userId,
            conversation_id: input.conversationId,
            status: "active",
            created_at: new Date(now).toISOString(),
            updated_at: new Date(now).toISOString(),
            expires_at: new Date(now + 10 * 60 * 1000).toISOString(),
          })
          .then(() => undefined, () => undefined),
      )
    : Promise.resolve();

  const reader = input.stream.getReader();
  const runWorker = async () => {
    await initPromise;
    let seq = 0;
    let pendingPayload = "";
    let lastFlushAt = Date.now();

    const flushBatch = async (force = false) => {
      if (!persist || !pendingPayload) return;
      if (!force && Date.now() - lastFlushAt < DB_FLUSH_INTERVAL_MS) return;
      const batch = pendingPayload;
      pendingPayload = "";
      lastFlushAt = Date.now();
      const currentSeq = seq++;
      try {
        await persist.from("agent_generation_job_events").insert({
          job_id: streamId,
          sequence_number: currentSeq,
          user_id: input.userId,
          payload: batch,
        });
      } catch {
        // Non-fatal: same-instance memory delivery still succeeds.
      }
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        job.chunks.push(value);
        for (const listener of job.listeners) {
          try {
            listener.onChunk(value);
          } catch {
            job.listeners.delete(listener);
          }
        }
        if (persist) {
          pendingPayload += decoder.decode(value, { stream: true });
          await flushBatch(false);
        }
      }
      if (persist) {
        pendingPayload += decoder.decode();
        await flushBatch(true);
      }
      job.status = "completed";
    } catch {
      if (persist) {
        await flushBatch(true);
      }
      job.status = "error";
    } finally {
      job.done = true;
      if (persist) {
        try {
          await persist
            .from("agent_generation_jobs")
            .update({
              status: job.status,
              updated_at: new Date().toISOString(),
            })
            .eq("id", streamId)
            .eq("user_id", input.userId);
        } catch {
          // ignore if table not yet migrated
        }
      }
      for (const listener of job.listeners) {
        try {
          listener.onDone();
        } catch {
          // ignore
        }
      }
      job.listeners.clear();
      job.cleanupTimer = setTimeout(() => {
        if (map.get(streamId) === job) map.delete(streamId);
      }, JOB_RETENTION_MS);
    }
  };

  if (input.scheduleBackgroundTask) {
    input.scheduleBackgroundTask(runWorker);
  } else {
    void runWorker();
  }

  return job;
}

export function getAgentGenerationJobForUser(
  streamId: string,
  userId: string,
): AgentGenerationJob | null {
  const job = getJobMap().get(streamId);
  if (!job || job.userId !== userId) return null;
  return job;
}

export function listActiveJobIdsForUser(userId: string): string[] {
  const ids: string[] = [];
  for (const job of getJobMap().values()) {
    if (job.userId === userId && job.status === "active" && !job.done) {
      ids.push(job.streamId);
    }
  }
  return ids;
}

/** Merges same-instance active jobs with Supabase active jobs across Vercel instances. */
export async function listActiveJobIdsForUserDurable(
  supabase: SupabaseClient | null,
  userId: string,
): Promise<string[]> {
  const ids = new Set<string>(listActiveJobIdsForUser(userId));
  if (!isSupabaseReady(supabase, userId)) return [...ids];
  try {
    const { data, error } = await supabase!
      .from("agent_generation_jobs")
      .select("id")
      .eq("user_id", userId)
      .eq("status", "active")
      .gt("expires_at", new Date().toISOString())
      .limit(50);
    if (!error && Array.isArray(data)) {
      for (const row of data) {
        const id = (row as { id?: string }).id;
        if (id) ids.add(id);
      }
    }
  } catch {
    // Table not yet migrated or unavailable — fall back to in-memory active set.
  }
  return [...ids];
}

/** Creates an SSE ReadableStream that replays buffered chunks and streams live updates. */
export function subscribeToAgentGenerationJob(job: AgentGenerationJob): ReadableStream<Uint8Array> {
  let listenerRef: { onChunk: (chunk: Uint8Array) => void; onDone: () => void } | null = null;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const safeEnqueue = (chunk: Uint8Array) => {
        if (closed) return;
        try {
          controller.enqueue(chunk);
        } catch {
          closed = true;
        }
      };
      const safeClose = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      for (const existing of job.chunks) {
        safeEnqueue(existing);
      }
      if (job.done) {
        safeClose();
        return;
      }
      listenerRef = {
        onChunk: safeEnqueue,
        onDone: safeClose,
      };
      job.listeners.add(listenerRef);
    },
    cancel() {
      if (listenerRef) job.listeners.delete(listenerRef);
    },
  });
}

/**
 * Cross-instance Vercel subscription: reads the job and ordered `sequence_number` SSE
 * events from Supabase under strict RLS (`user_id = auth.uid()`). Returns null if the
 * job does not exist, belongs to another user, or has expired.
 */
export async function subscribeToAgentGenerationJobFromSupabase(
  supabase: SupabaseClient | null,
  streamId: string,
  userId: string,
): Promise<ReadableStream<Uint8Array> | null> {
  if (!isSupabaseReady(supabase, userId)) return null;

  try {
    const { data: jobRow, error } = await supabase!
      .from("agent_generation_jobs")
      .select("id,user_id,status,expires_at")
      .eq("id", streamId)
      .eq("user_id", userId)
      .maybeSingle();

    if (error || !jobRow) return null;
    const row = jobRow as { status: string; expires_at: string };
    if (new Date(row.expires_at).getTime() <= Date.now()) return null;

    const encoder = new TextEncoder();
    return new ReadableStream<Uint8Array>({
      async start(controller) {
        let nextSeq = 0;
        const startedAt = Date.now();
        let cancelled = false;

        try {
          let finishedNaturally = false;
          while (!cancelled && Date.now() - startedAt < MAX_DB_WAIT_MS) {
            const { data: events, error: evErr } = await supabase!
              .from("agent_generation_job_events")
              .select("sequence_number,payload")
              .eq("job_id", streamId)
              .eq("user_id", userId)
              .gte("sequence_number", nextSeq)
              .order("sequence_number", { ascending: true });

            if (!evErr && Array.isArray(events) && events.length > 0) {
              for (const ev of events) {
                const e = ev as { sequence_number: number; payload: string };
                controller.enqueue(encoder.encode(e.payload));
                nextSeq = Math.max(nextSeq, e.sequence_number + 1);
              }
            }

            const { data: statusRow } = await supabase!
              .from("agent_generation_jobs")
              .select("status")
              .eq("id", streamId)
              .eq("user_id", userId)
              .maybeSingle();
            const status = (statusRow as { status?: string } | null)?.status;
            if (!status || status !== "active") {
              finishedNaturally = true;
              break;
            }
            await new Promise((r) => setTimeout(r, DB_POLL_INTERVAL_MS));
          }
          if (!cancelled && !finishedNaturally) {
            controller.enqueue(
              encoder.encode(
                `event: error\ndata: ${JSON.stringify({
                  event: "on_error",
                  data: { message: "Studio took too long to finish this response. Please try again." },
                })}\n\n`,
              ),
            );
          }
        } catch {
          cancelled = true;
        } finally {
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      },
    });
  } catch {
    return null;
  }
}

/** Test-only helper to clear in-memory jobs between tests. */
export function resetGenerationJobsForTests(): void {
  const map = getJobMap();
  for (const job of map.values()) {
    if (job.cleanupTimer) clearTimeout(job.cleanupTimer);
  }
  map.clear();
}
