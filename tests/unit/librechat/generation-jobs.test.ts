import { describe, expect, it } from "vitest";
import {
  getAgentGenerationJobForUser,
  listActiveJobIdsForUser,
  listActiveJobIdsForUserDurable,
  resetGenerationJobsForTests,
  startAgentGenerationJob,
  subscribeToAgentGenerationJob,
  subscribeToAgentGenerationJobFromSupabase,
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

  it("replays ordered events across simulated separate Vercel instances via Supabase", async () => {
    resetGenerationJobsForTests();
    const ownerUuid = "11111111-1111-4111-8111-111111111111";
    const jobsTable = new Map<string, { id: string; user_id: string; status: string; expires_at: string }>();
    const eventsTable: Array<{ job_id: string; sequence_number: number; user_id: string; payload: string }> = [];

    const mockSupabase = {
      from: (table: string) => {
        if (table === "agent_generation_jobs") {
          return {
            upsert: async (row: { id: string; user_id: string; status: string; expires_at: string }) => {
              jobsTable.set(row.id, row);
              return { error: null };
            },
            update: (patch: { status: string }) => ({
              eq: (_k: string, id: string) => ({
                eq: async () => {
                  const j = jobsTable.get(id);
                  if (j) j.status = patch.status;
                  return { error: null };
                },
              }),
            }),
            select: () => ({
              eq: (_k1: string, id: string) => ({
                eq: (_k2: string, uid: string) => ({
                  maybeSingle: async () => {
                    const j = jobsTable.get(id);
                    return { data: j && j.user_id === uid ? j : null, error: null };
                  },
                }),
              }),
            }),
          };
        }
        return {
          insert: async (row: { job_id: string; sequence_number: number; user_id: string; payload: string }) => {
            eventsTable.push(row);
            return { error: null };
          },
          select: () => ({
            eq: (_k1: string, jid: string) => ({
              eq: (_k2: string, uid: string) => ({
                gte: (_k3: string, minSeq: number) => ({
                  order: async () => ({
                    data: eventsTable
                      .filter((e) => e.job_id === jid && e.user_id === uid && e.sequence_number >= minSeq)
                      .sort((a, b) => a.sequence_number - b.sequence_number),
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        };
      },
    } as unknown as Parameters<typeof subscribeToAgentGenerationJobFromSupabase>[0];

    // Instance A writes job + events
    const jobA = startAgentGenerationJob({
      userId: ownerUuid,
      conversationId: "conv-vercel-1",
      streamId: "stream-vercel-1",
      stream: makeChunkStream(["delta-1|", "delta-2|", "final"]),
      supabase: mockSupabase,
    });
    await readAll(subscribeToAgentGenerationJob(jobA));
    await new Promise((r) => setTimeout(r, 20));

    // Simulate cold Instance B (empty in-memory map!)
    resetGenerationJobsForTests();
    expect(getAgentGenerationJobForUser("stream-vercel-1", ownerUuid)).toBeNull();

    // Cross-user rejected
    const forbidden = await subscribeToAgentGenerationJobFromSupabase(
      mockSupabase,
      "stream-vercel-1",
      "22222222-2222-4222-8222-222222222222",
    );
    expect(forbidden).toBeNull();

    // Authorized Instance B replays ordered events from Supabase
    const remoteStream = await subscribeToAgentGenerationJobFromSupabase(
      mockSupabase,
      "stream-vercel-1",
      ownerUuid,
    );
    expect(remoteStream).not.toBeNull();
    expect(await readAll(remoteStream!)).toBe("delta-1|delta-2|final");

    // Durable active list returns empty once completed
    expect(await listActiveJobIdsForUserDurable(null, ownerUuid)).toEqual([]);
  });
});
