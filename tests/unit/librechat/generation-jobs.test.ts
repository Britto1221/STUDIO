import { describe, expect, it } from "vitest";
import {
  getAgentGenerationJobForUser,
  listActiveJobIdsForUser,
  startAgentGenerationJob,
  subscribeToAgentGenerationJob,
} from "@/features/librechat-integration/generation-jobs";

function makeChunkStream(chunks: string[], delayMs = 0): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      for (const c of chunks) {
        if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
        controller.enqueue(enc.encode(c));
      }
      controller.close();
    },
  });
}

async function readAll(stream: ReadableStream<Uint8Array>): Promise<string> {
  const dec = new TextDecoder();
  const reader = stream.getReader();
  let out = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out += dec.decode(value, { stream: true });
  }
  return out + dec.decode();
}

describe("LibreChat two-phase generation job store", () => {
  it("isolates concurrent conversations and enforces strict user ownership", async () => {
    const jobA = startAgentGenerationJob({
      userId: "user-a",
      conversationId: "conv-a",
      streamId: `stream-a-${Date.now()}`,
      stream: makeChunkStream(["STUDIO-CONCURRENCY-A-1|", "STUDIO-CONCURRENCY-A-2"], 5),
    });
    const jobB = startAgentGenerationJob({
      userId: "user-b",
      conversationId: "conv-b",
      streamId: `stream-b-${Date.now()}`,
      stream: makeChunkStream(["STUDIO-CONCURRENCY-B-1|", "STUDIO-CONCURRENCY-B-2"], 5),
    });

    expect(jobA.streamId).not.toBe(jobB.streamId);
    expect(jobA.conversationId).not.toBe(jobB.conversationId);

    // Ownership enforcement
    expect(getAgentGenerationJobForUser(jobA.streamId, "user-b")).toBeNull();
    expect(getAgentGenerationJobForUser(jobB.streamId, "user-a")).toBeNull();
    expect(getAgentGenerationJobForUser("nonexistent-stream", "user-a")).toBeNull();

    // Active job tracking is user-scoped
    expect(listActiveJobIdsForUser("user-a")).toContain(jobA.streamId);
    expect(listActiveJobIdsForUser("user-a")).not.toContain(jobB.streamId);

    const [textA, textB] = await Promise.all([
      readAll(subscribeToAgentGenerationJob(jobA)),
      readAll(subscribeToAgentGenerationJob(jobB)),
    ]);

    expect(textA).toBe("STUDIO-CONCURRENCY-A-1|STUDIO-CONCURRENCY-A-2");
    expect(textB).toBe("STUDIO-CONCURRENCY-B-1|STUDIO-CONCURRENCY-B-2");
    expect(textA).not.toContain("STUDIO-CONCURRENCY-B");
    expect(textB).not.toContain("STUDIO-CONCURRENCY-A");

    expect(jobA.status).toBe("completed");
    expect(jobB.status).toBe("completed");
    expect(listActiveJobIdsForUser("user-a")).not.toContain(jobA.streamId);
  });

  it("replays buffered chunks cleanly on reconnect without duplicating or re-executing", async () => {
    const job = startAgentGenerationJob({
      userId: "user-replay",
      conversationId: "conv-replay",
      streamId: `stream-replay-${Date.now()}`,
      stream: makeChunkStream(["part-1|", "part-2|", "part-3"]),
    });

    const first = await readAll(subscribeToAgentGenerationJob(job));
    const reconnected = await readAll(subscribeToAgentGenerationJob(job));

    expect(first).toBe("part-1|part-2|part-3");
    expect(reconnected).toBe("part-1|part-2|part-3");
    expect(job.done).toBe(true);
    expect(job.listeners.size).toBe(0);
  });

  it("marks failed streams honestly and releases subscribers", async () => {
    const failingStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(new Error("Simulated upstream provider failure"));
      },
    });
    const job = startAgentGenerationJob({
      userId: "user-err",
      conversationId: "conv-err",
      streamId: `stream-err-${Date.now()}`,
      stream: failingStream,
    });

    await readAll(subscribeToAgentGenerationJob(job));
    expect(job.status).toBe("error");
    expect(job.done).toBe(true);
    expect(job.listeners.size).toBe(0);
  });
});
