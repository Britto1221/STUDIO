import { randomUUID } from "node:crypto";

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

const g = globalThis as unknown as {
  __studioLibreChatJobs?: Map<string, AgentGenerationJob>;
};

function getJobMap(): Map<string, AgentGenerationJob> {
  if (!g.__studioLibreChatJobs) g.__studioLibreChatJobs = new Map();
  return g.__studioLibreChatJobs;
}

/**
 * Registers a user-scoped resumable generation job wrapping a live LibreChat SSE stream.
 * Buffers emitted chunks solely for transient reconnection/resume during the active window.
 */
export function startAgentGenerationJob(input: {
  userId: string;
  conversationId: string;
  stream: ReadableStream<Uint8Array>;
  streamId?: string;
}): AgentGenerationJob {
  const map = getJobMap();
  const streamId = input.streamId ?? input.conversationId ?? randomUUID();
  const job: AgentGenerationJob = {
    streamId,
    userId: input.userId,
    conversationId: input.conversationId,
    createdAt: Date.now(),
    status: "active",
    chunks: [],
    listeners: new Set(),
    done: false,
  };
  map.set(streamId, job);

  const reader = input.stream.getReader();
  void (async () => {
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
      }
      job.status = "completed";
    } catch {
      job.status = "error";
    } finally {
      job.done = true;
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
  })();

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
