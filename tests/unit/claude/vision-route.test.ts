import { describe, expect, it } from "vitest";
import { z } from "zod";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { SketchModel } from "@/lib/vision/schemas";
import { buildingFromSketch } from "@/lib/geometry/building";
import { analyzeDrawingWithClaude } from "@/lib/claude/vision-analysis";
import { ClaudeProviderError } from "@/lib/claude/provider";

describe("Phase G.5 — Claude Vision semantic interpretation & deterministic geometry", () => {
  it("interprets drawing semantics via Claude while preserving deterministic buildingFromSketch()", async () => {
    const res = await analyzeDrawingWithClaude({
      system: "Interpret architectural floor plan",
      promptText: JSON.stringify({ evidence: { wallCount: 4 } }),
      images: [{ mimeType: "image/png", data: "AA==" }],
      schema: z.object({ rooms: z.array(z.string()), scaleNote: z.string() }),
      apiKey: "test-key",
      fetcher: async () =>
        new Response(
          JSON.stringify({
            id: "msg_vis_1",
            model: "claude-opus-5-6",
            stop_reason: "end_turn",
            content: [
              {
                type: "text",
                text: JSON.stringify({ rooms: ["Classroom", "Hall"], scaleNote: "Observed" }),
              },
            ],
            usage: { input_tokens: 250, output_tokens: 45 },
          }),
          { status: 200 },
        ),
    });

    expect(res.data.rooms).toEqual(["Classroom", "Hall"]);
    // Deterministic geometry downstream remains intact
    const model = SketchModel.parse(trace.model);
    const built = buildingFromSketch(model, [trace.aspect]);
    expect(built.geometry?.walls.length).toBeGreaterThan(0);
  });

  it("rejects invalid JSON or provider errors explicitly without fallback", async () => {
    await expect(
      analyzeDrawingWithClaude({
        system: "Interpret",
        promptText: "Extract",
        images: [{ mimeType: "image/png", data: "AA==" }],
        schema: z.object({ rooms: z.array(z.string()) }),
        apiKey: "test-key",
        fetcher: async () =>
          new Response(
            JSON.stringify({
              id: "msg_bad",
              model: "claude-opus-5-6",
              stop_reason: "end_turn",
              content: [{ type: "text", text: "not-json" }],
              usage: { input_tokens: 10, output_tokens: 5 },
            }),
            { status: 200 },
          ),
      }),
    ).rejects.toBeInstanceOf(ClaudeProviderError);
  });
});
