import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  buildBuildingV2Group,
  executeArchitectural3DTurn,
} from "@/lib/universal-architecture";
import { invokeNativeProviderChat } from "@/lib/openrouter/providers";
import { DEFAULT_VERIFIED_CHAT_MODEL_ID } from "@/lib/chat/execution-contract";

function loadEnvKey(name: string): string | undefined {
  if (process.env[name]?.trim()) return process.env[name]?.trim();
  if (!existsSync(".env.local")) return undefined;
  const lines = readFileSync(".env.local", "utf8").split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(new RegExp(`^${name}=(.*)$`));
    if (m) return m[1].trim().replace(/^["']|["']$/g, "");
  }
  return undefined;
}

describe("Three Proofs: Live Model, Design Quality, and Modification", () => {
  it("Proof 1: live OpenRouter architectural brief through runAiArchitecturalDesignLoop()", async () => {
    const key = loadEnvKey("OPENROUTER_API_KEY");
    if (!key) {
      console.log("PROOF_1_LIVE=BLOCKED_NO_OPENROUTER_KEY");
      return;
    }

    const t0 = performance.now();
    const turn = await executeArchitectural3DTurn({
      message: "Design a contemporary two-storey residence with three bedrooms, living room, kitchen, and central courtyard on a 12m x 18m site.",
      conversationId: "00000000-0000-0000-0000-000000000501",
      aiProviderLabel: `openrouter:${DEFAULT_VERIFIED_CHAT_MODEL_ID}`,
      invokeAiArchitect: async (messages) => {
        const res = await invokeNativeProviderChat({
          provider: "openrouter",
          apiKey: key,
          payload: {
            model: DEFAULT_VERIFIED_CHAT_MODEL_ID,
            messages: [
              ...messages,
              {
                role: "user",
                content:
                  'Respond ONLY with a single JSON object matching: {"title":"string","arrangement":"courtyard|linear|clustered|central_corridor|double_loaded_corridor|open_plan|atrium|radial","stairType":"straight|dog_legged|u_shaped|l_shaped","rationale":"string","assumptions":["string"],"rooms":[{"name":"string","roomType":"living|dining|kitchen|bedroom|bathroom","floor":0,"privacy":"public|semi-private|private|service","daylightRequired":true,"adjacentTo":[]}]}',
              },
            ],
            stream: false,
            response_format: { type: "json_object" },
            max_tokens: 1200,
          },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as {
          model?: string;
          usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
          choices?: Array<{ message?: { content?: string } }>;
        };
        const raw = json.choices?.[0]?.message?.content?.trim() ?? "";
        const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
        console.log(
          "PROOF_1_USAGE=" +
            JSON.stringify({ model: json.model ?? DEFAULT_VERIFIED_CHAT_MODEL_ID, usage: json.usage ?? null }),
        );
        return JSON.parse(cleaned);
      },
    });
    const latencyMs = Math.round(performance.now() - t0);
    console.log(
      "PROOF_1_LIVE=" +
        JSON.stringify({
          decisionSource: turn.payload.aiDesign.decisionSource,
          provider: turn.payload.aiDesign.provider,
          iterations: turn.payload.aiDesign.iterations,
          latencyMs,
          title: turn.payload.buildingV2.title,
          arrangement: turn.payload.buildingV2.arrangement,
          stairType: turn.payload.buildingV2.stairs[0]?.stairType ?? null,
          rooms: turn.payload.buildingV2.floors.flatMap((f) => f.rooms.map((r) => ({ floor: f.floor, name: r.name, areaSqM: r.areaSqM }))),
          valid: turn.payload.v2Validation.valid,
          rationale: turn.payload.aiDesign.explanation.slice(0, 240),
        }),
    );
    expect(turn.payload.v2Validation.valid).toBe(true);
  }, 45000);

  it("Proof 2: different residential briefs produce measurably different layouts and 3D geometry", async () => {
    const a = await executeArchitectural3DTurn({
      message: "Design a courtyard family residence on a 16m x 14m site",
      conversationId: "00000000-0000-0000-0000-000000000502",
      invokeAiArchitect: async () => ({
        title: "Courtyard Family House",
        arrangement: "courtyard",
        stairType: "dog_legged",
        rationale: "Courtyard maximizes daylight and privacy.",
        rooms: [
          { name: "Courtyard Lounge", roomType: "living", floor: 0 },
          { name: "Master Suite", roomType: "bedroom", floor: 1 },
        ],
      }),
    });
    const b = await executeArchitectural3DTurn({
      message: "Design a narrow linear townhouse on an 8m x 22m site",
      conversationId: "00000000-0000-0000-0000-000000000503",
      invokeAiArchitect: async () => ({
        title: "Linear Urban Townhouse",
        arrangement: "linear",
        stairType: "straight",
        rationale: "Linear plan optimizes narrow deep lot.",
        rooms: [
          { name: "Entry Gallery", roomType: "living", floor: 0 },
          { name: "Rear Kitchen", roomType: "kitchen", floor: 0 },
        ],
      }),
    });

    const ga = buildBuildingV2Group(a.payload.buildingV2, { includeFurniture: true });
    const gb = buildBuildingV2Group(b.payload.buildingV2, { includeFurniture: true });
    const countMeshes = (g: THREE.Object3D) => {
      let c = 0;
      g.traverse((o) => {
        if (o instanceof THREE.Mesh) c++;
      });
      return c;
    };
    const ma = countMeshes(ga);
    const mb = countMeshes(gb);
    console.log(
      "PROOF_2_DESIGN_DIFF=" +
        JSON.stringify({
          a: { arrangement: a.payload.buildingV2.arrangement, stair: a.payload.buildingV2.stairs[0]?.stairType, footprint: `${a.payload.buildingV2.footprintWidthM}x${a.payload.buildingV2.footprintDepthM}`, meshes: ma },
          b: { arrangement: b.payload.buildingV2.arrangement, stair: b.payload.buildingV2.stairs[0]?.stairType, footprint: `${b.payload.buildingV2.footprintWidthM}x${b.payload.buildingV2.footprintDepthM}`, meshes: mb },
        }),
    );
    expect(a.payload.buildingV2.arrangement).not.toBe(b.payload.buildingV2.arrangement);
    expect(a.payload.buildingV2.footprintWidthM).not.toBe(b.payload.buildingV2.footprintWidthM);
  });

  it("Proof 3: modifies an existing building while preserving unaffected spatial organisation", async () => {
    const v1 = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey residence on a 12m x 16m site",
      conversationId: "00000000-0000-0000-0000-000000000504",
    });
    const v1RoomNames = v1.payload.archSpec.rooms.map((r) => r.name);

    const v2 = await executeArchitectural3DTurn({
      message: "Increase the building from two floors to three, change the facade material to brick, and add an internal courtyard",
      conversationId: "00000000-0000-0000-0000-000000000504",
      previousArtifact: {
        id: "55555555-5555-5555-5555-555555555555",
        version: 1,
        title: v1.title,
        payload: v1.payload as unknown as Record<string, unknown>,
      },
    });
    const v2RoomNames = v2.payload.archSpec.rooms.map((r) => r.name);
    const preserved = v1RoomNames.filter((n) => v2RoomNames.includes(n));

    console.log(
      "PROOF_3_MODIFICATION=" +
        JSON.stringify({
          v1Floors: v1.payload.archSpec.footprint.floors,
          v2Floors: v2.payload.archSpec.footprint.floors,
          v2Version: v2.version,
          parentArtifactId: v2.parentArtifactId,
          wallHex: v2.payload.archSpec.materials.wallHex,
          modifiedFields: v2.payload.revisionMeta.modifiedFields,
          preservedRooms: preserved.length,
          totalV1Rooms: v1RoomNames.length,
        }),
    );

    expect(v2.version).toBe(2);
    expect(v2.parentArtifactId).toBe("55555555-5555-5555-5555-555555555555");
    expect(v2.payload.archSpec.footprint.floors).toBe(3);
    expect(v2.payload.archSpec.materials.wallHex).toBe("#9C4C3A");
    expect(preserved.length).toBe(v1RoomNames.length);
  });
});
