import { describe, expect, it } from "vitest";
import {
  abortActiveGeneration,
  hasActiveGeneration,
  registerActiveGeneration,
} from "@/features/librechat-integration/active-generations";

describe("Phase 2J — Multi-Instance & Generation Reliability", () => {
  const convoId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

  it("handles duplicate abort requests idempotently without affecting concurrent users", () => {
    const gA = registerActiveGeneration("user-1", convoId, undefined, { messageId: "m1" });
    const gB = registerActiveGeneration("user-2", convoId, undefined, { messageId: "m1" });

    expect(abortActiveGeneration("user-1", convoId, { generationId: gA.generationId })).toBe(true);
    // Duplicate abort returns false safely
    expect(abortActiveGeneration("user-1", convoId, { generationId: gA.generationId })).toBe(false);
    expect(gA.signal.aborted).toBe(true);
    expect(gB.signal.aborted).toBe(false);
    expect(hasActiveGeneration("user-2", convoId, gB.generationId)).toBe(true);

    gA.release();
    gB.release();
  });

  it("propagates client disconnect and timeout signals and releases cleanly", () => {
    const clientAbort = new AbortController();
    const g = registerActiveGeneration("user-1", convoId, clientAbort.signal);
    expect(g.signal.aborted).toBe(false);

    clientAbort.abort(new Error("Client disconnected"));
    expect(g.signal.aborted).toBe(true);

    g.release();
    expect(hasActiveGeneration("user-1", convoId, g.generationId)).toBe(false);
  });
});
