import { describe, expect, it } from "vitest";
import {
  prepareModelContext,
  type ConversationContinuityState,
} from "@/lib/openrouter/continuity";

describe("Model-Independent Conversational Memory & Continuity", () => {
  it("preserves conversationId, attachments, project, and artifact refs across Opus -> Sonnet -> Haiku -> Luna -> Sol -> Opus", () => {
    const state: ConversationContinuityState = {
      conversationId: "conv-continuity-1",
      projectId: "proj-villa",
      activeArtifactId: "art-villa-v1",
      designDecisions: ["12m x 8m footprint", "flat roof"],
      messages: [
        {
          id: "m1",
          role: "user",
          content: "Create a two-storey villa from this plan.",
          attachments: ["floorplan.png"],
        },
        {
          id: "m2",
          role: "assistant",
          content: "Created Villa 3D Model (art-villa-v1).",
          model: "Opus 5.6",
          artifactRefs: ["art-villa-v1"],
        },
      ],
    };

    const chain: Array<[string, string | undefined]> = [
      ["Opus 5.6", "high"],
      ["Sonnet 5.6", "medium"],
      ["Haiku 5.6", "low"],
      ["Luna 6", "medium"],
      ["Sol 6.2", "medium"],
      ["Opus 5.6", "high"],
    ];

    for (const [modelName, effort] of chain) {
      const req = prepareModelContext(state, modelName, effort);
      expect(req.conversationId).toBe("conv-continuity-1");
      expect(req.projectId).toBe("proj-villa");
      expect(req.activeArtifactId).toBe("art-villa-v1");
      expect(req.preservedAttachments).toEqual(["floorplan.png"]);
      expect(req.preservedArtifactRefs).toEqual(["art-villa-v1"]);
      expect(req.contextMessages).toHaveLength(2);
    }
  });

  it("summarizes older turns without deleting canonical messages when exceeding context window", () => {
    const messages = Array.from({ length: 10 }, (_, idx) => ({
      id: `m-${idx}`,
      role: (idx % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
      content: `Turn ${idx}`,
      artifactRefs: idx === 0 ? ["art-1"] : undefined,
    }));
    const state: ConversationContinuityState = {
      conversationId: "conv-long",
      activeArtifactId: "art-1",
      designDecisions: ["height 6.0m"],
      messages,
    };

    const req = prepareModelContext(state, "Sonnet 5.6", "medium", { maxRecentMessages: 4 });
    expect(state.messages).toHaveLength(10); // canonical history untouched
    expect(req.contextMessages[0].role).toBe("system");
    expect(req.contextMessages[0].content).toContain("art-1");
    expect(req.contextMessages).toHaveLength(5); // 1 summary + 4 recent
  });
});
