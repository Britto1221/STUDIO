import { describe, expect, it, vi } from "vitest";
import {
  buildBuildingV2Group,
  executeArchitectural3DTurn,
  exportBuildingV2Glb,
} from "@/lib/universal-architecture";

describe("AI Architect Live Integration via executeArchitectural3DTurn()", () => {
  it("routes architectural briefs through the AI reasoning loop and records decisionSource=ai", async () => {
    const invokeAiArchitect = vi.fn().mockResolvedValue({
      title: "AI Courtyard Family Residence",
      arrangement: "courtyard",
      stairType: "dog_legged",
      rationale: "Courtyard organizes living, dining, and bedrooms for natural cross-ventilation and privacy.",
      assumptions: ["12m x 18m site orientation assumed north-facing"],
      rooms: [
        { name: "Living & Dining", roomType: "living", floor: 0, privacy: "public", daylightRequired: true, adjacentTo: ["Kitchen"] },
        { name: "Kitchen", roomType: "kitchen", floor: 0, privacy: "service", daylightRequired: true, adjacentTo: ["Living & Dining"] },
        { name: "Master Bedroom", roomType: "bedroom", floor: 1, privacy: "private", daylightRequired: true, adjacentTo: [] },
      ],
    });

    const turn = await executeArchitectural3DTurn({
      message: "Design a three-bedroom courtyard house on a 12m x 18m site",
      conversationId: "00000000-0000-0000-0000-000000000401",
      invokeAiArchitect,
      aiProviderLabel: "openrouter",
    });

    expect(invokeAiArchitect).toHaveBeenCalledTimes(1);
    expect(turn.payload.aiDesign.decisionSource).toBe("ai");
    expect(turn.payload.aiDesign.provider).toBe("openrouter");
    expect(turn.payload.aiDesign.iterations).toBe(1);
    expect(turn.payload.buildingV2.arrangement).toBe("courtyard");
    expect(turn.payload.v2Validation.valid).toBe(true);
    expect(turn.replyMarkdown).toContain("Source: `ai`");

    const group = buildBuildingV2Group(turn.payload.buildingV2, { includeFurniture: true });
    expect(group.children.length).toBeGreaterThan(0);

    const glb = await exportBuildingV2Glb(turn.payload.buildingV2);
    expect(glb.type).toBe("model/gltf-binary");
    expect(glb.size).toBeGreaterThan(200);
  });

  it("recovers from malformed AI output via bounded self-revision", async () => {
    const invokeAiArchitect = vi
      .fn()
      .mockResolvedValueOnce({ invalid: true })
      .mockResolvedValueOnce({
        title: "School Campus Revised",
        arrangement: "central_corridor",
        stairType: "dog_legged",
        rationale: "Separated kindergarten and primary classrooms with central supervised corridor.",
        rooms: [
          { name: "Kindergarten Zone", roomType: "classroom", floor: 0, privacy: "semi-private", daylightRequired: true, adjacentTo: [] },
          { name: "Primary Classroom", roomType: "classroom", floor: 1, privacy: "semi-private", daylightRequired: true, adjacentTo: [] },
        ],
      });

    const turn = await executeArchitectural3DTurn({
      message: "Design a 2-storey school with kindergarten and primary zones",
      conversationId: "00000000-0000-0000-0000-000000000402",
      invokeAiArchitect,
      aiProviderLabel: "gemini",
    });

    expect(invokeAiArchitect).toHaveBeenCalledTimes(2);
    expect(turn.payload.aiDesign.decisionSource).toBe("ai");
    expect(turn.payload.aiDesign.iterations).toBe(2);
    expect(turn.payload.aiDesign.revisionHistory[0].valid).toBe(false);
    expect(turn.payload.aiDesign.revisionHistory[1].valid).toBe(true);
    expect(turn.payload.buildingV2.arrangement).toBe("central_corridor");
  });

  it("tags deterministic-fallback honestly when no AI callback is supplied", async () => {
    const turn = await executeArchitectural3DTurn({
      message: "Design a contemporary mosque with prayer hall and courtyard",
      conversationId: "00000000-0000-0000-0000-000000000403",
    });

    expect(turn.payload.aiDesign.decisionSource).toBe("deterministic-fallback");
    expect(turn.payload.aiDesign.provider).toBe("deterministic");
    expect(turn.replyMarkdown).toContain("Source: `deterministic-fallback`");
    expect(turn.payload.v2Validation.valid).toBe(true);
  });
});
