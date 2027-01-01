import { describe, expect, it } from "vitest";
import {
  executeArchitectural3DTurn,
  isArchitectural3DIntent,
  type UniversalTypology,
} from "@/lib/universal-architecture";
import { exportUniversalArchSpecGlb } from "@/lib/universal-architecture/glb-exporter";
import { tryRunUniversalArchitectural3DTurn } from "@/lib/chat/turn-executor";

const ELEVEN_PROMPTS: Array<{ typology: UniversalTypology; prompt: string; minFloors?: number }> = [
  { typology: "residence", prompt: "Create a contemporary two-storey concrete and timber residence" },
  { typology: "office_tower", prompt: "Create an 18-storey glass and steel office tower", minFloors: 18 },
  { typology: "school", prompt: "Design a G+3 brick primary school campus" },
  { typology: "hospital", prompt: "Design a 5-storey concrete and glass hospital" },
  { typology: "mosque", prompt: "Generate a contemporary marble mosque with courtyard and minarets" },
  { typology: "museum", prompt: "Design a 2-storey stone and glass contemporary museum with atrium" },
  { typology: "airport", prompt: "Generate a 2-storey steel and glass airport terminal" },
  { typology: "stadium", prompt: "Generate an open-air sports stadium with seating tiers" },
  { typology: "hotel", prompt: "Design a 7-storey stone and timber resort hotel" },
  { typology: "industrial", prompt: "Create a steel and concrete industrial warehouse" },
  { typology: "pavilion", prompt: "Design a timber and glass architectural pavilion" },
];

describe("Live Chat-to-3D Integration", () => {
  it("does NOT trigger 3D engine for ordinary conversational messages", async () => {
    expect(isArchitectural3DIntent("Hey, how are you?")).toBe(false);
    expect(isArchitectural3DIntent("What is brutalist architecture?")).toBe(false);
    expect(isArchitectural3DIntent("Explain daylight factor in two sentences.")).toBe(false);
    expect(isArchitectural3DIntent("ok")).toBe(false);

    const skipped = await tryRunUniversalArchitectural3DTurn({
      message: "Hey Studio, tell me a quick joke!",
      modelLabel: "test-model",
      stream: false,
    });
    expect(skipped).toBeNull();
  });

  it.each(ELEVEN_PROMPTS)(
    "executes $typology end-to-end through executeArchitectural3DTurn()",
    async ({ typology, prompt, minFloors }) => {
      const res = await executeArchitectural3DTurn({
        message: prompt,
        conversationId: "00000000-0000-0000-0000-000000000001",
      });

      expect(res.handled).toBe(true);
      expect(res.typology).toBe(typology);
      expect(res.version).toBe(1);
      expect(res.payload.archSpec.levels.length).toBe(res.payload.archSpec.footprint.floors);
      expect(res.payload.validation.valid).toBe(true);
      expect(res.replyMarkdown).toContain("/app/artifacts/");
      if (minFloors !== undefined) {
        expect(res.payload.archSpec.footprint.floors).toBeGreaterThanOrEqual(minFloors);
        expect(res.payload.validation.isHighRise).toBe(true);
        expect(res.payload.validation.structuralStrategy).toBe("high-rise-podium-core-crown");
      }
    },
  );

  it("modifies a previous artifact with version continuity and parent linkage", async () => {
    const v1 = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey residence",
      conversationId: "00000000-0000-0000-0000-000000000002",
    });
    expect(v1.payload.archSpec.footprint.floors).toBe(2);

    const v2 = await executeArchitectural3DTurn({
      message: "Increase the building from two floors to three and change facade material to brick and add a courtyard",
      conversationId: "00000000-0000-0000-0000-000000000002",
      previousArtifact: {
        id: "11111111-1111-1111-1111-111111111111",
        version: 1,
        title: v1.title,
        payload: v1.payload as unknown as Record<string, unknown>,
      },
    });

    expect(v2.version).toBe(2);
    expect(v2.parentArtifactId).toBe("11111111-1111-1111-1111-111111111111");
    expect(v2.payload.archSpec.footprint.floors).toBe(3);
    expect(v2.payload.archSpec.levels).toHaveLength(3);
    expect(v2.payload.archSpec.materials.wallHex).toBe("#9C4C3A");
    expect(v2.payload.archSpec.rooms.some((r) => /courtyard/i.test(r.name))).toBe(true);
    expect(v2.payload.revisionMeta.modifiedFields).toContain("floors");
    expect(v2.payload.revisionMeta.modifiedFields).toContain("materials.walls");
    expect(v2.payload.revisionMeta.modifiedFields).toContain("rooms.courtyard");
    expect(v2.payload.validation.valid).toBe(true);
  });

  it("exports a genuine binary glTF 2.0 GLB blob reusing Vision exportSceneGlb()", async () => {
    const v1 = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey concrete and timber residence",
      conversationId: "00000000-0000-0000-0000-000000000003",
    });

    const blob = await exportUniversalArchSpecGlb(v1.payload.archSpec);
    expect(blob.type).toBe("model/gltf-binary");
    expect(blob.size).toBeGreaterThan(200);

    const bytes = new Uint8Array(await blob.arrayBuffer());
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // glTF binary magic header: ASCII "glTF" = 0x46546C67 (little-endian)
    expect(view.getUint32(0, true)).toBe(0x46546c67);
    // glTF version 2
    expect(view.getUint32(4, true)).toBe(2);
    // Declared length matches actual byte length
    expect(view.getUint32(8, true)).toBe(bytes.byteLength);
  });
});
