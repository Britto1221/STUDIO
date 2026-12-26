import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ScenePlan } from "@/lib/3d-engine/scene-plan";
import { assembleManifestFromPlan } from "@/lib/3d-engine/pipeline";
import { handleLibreChatCompletions } from "@/features/librechat-integration/completions-handler";
import { forwardLibreChatWithTrustedIdentity } from "@/features/librechat-integration/proxy";

function loadOpenRouterKeyFromEnvLocal(): string | undefined {
  if (process.env.OPENROUTER_API_KEY) return process.env.OPENROUTER_API_KEY;
  try {
    const raw = readFileSync(".env.local", "utf8");
    const line = raw.split(/\r?\n/).find((l) => l.startsWith("OPENROUTER_API_KEY="));
    return line ? line.split("=", 2)[1].trim().replace(/^['"]|['"]$/g, "") : undefined;
  } catch {
    return undefined;
  }
}

const LIVE_ENABLED = process.env.STUDIO_LIVE_OPENROUTER === "1";

function extractJsonObject(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : text).trim();
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error(`No JSON object found in response: ${text.slice(0, 200)}`);
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

const SCENE_PLAN_SCHEMA_GUIDE = `Return ONLY a valid JSON object matching this exact schema (no markdown prose):
{
  "category": "residential-architecture" | "vehicle",
  "title": "string",
  "summary": "string",
  "environment": { "lightingPreset": "daylight"|"golden-hour"|"overcast"|"twilight"|"studio", "backgroundHex": "#RRGGBB", "groundPlane": true },
  "camera": { "preferredView": "perspective", "focalLengthMm": 35 },
  "objects": [
    {
      "id": "string",
      "name": "string",
      "category": "string",
      "modelingStrategy": "canonical-architecture" | "parametric-form" | "procedural-assembly",
      "dimensionsMetres": [number, number, number],
      "position": [number, number, number],
      "rotationDeg": [0, 0, 0],
      "scale": [1, 1, 1],
      "material": "short material name (max 40 chars)",
      "subcomponents": ["string"],
      "dependencies": [],
      "grounded": true
    }
  ],
  "qualityRequirements": ["string"]
}`;

describe.skipIf(!LIVE_ENABLED)(
  "Phase 2H.1 — Live OpenRouter (nvidia/nemotron-3.5-super-vl:free) Integration",
  () => {
    const apiKey = loadOpenRouterKeyFromEnvLocal();
    const bridgeSecret = "phase2h1-live-bridge-secret";

    it("1. Routes live coordinator streaming + cancellation via handleLibreChatCompletions", async () => {
      expect(apiKey).toBeTruthy();
      process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = bridgeSecret;
      process.env.OPENROUTER_API_KEY = apiKey;

      const controller = new AbortController();
      const t0 = Date.now();
      const res = await forwardLibreChatWithTrustedIdentity({
        userId: "phase2h1-live-user",
        bridgeSecret,
        signal: controller.signal,
        body: {
          model: "Nemotron 3.5 Super VL",
          stream: true,
          conversationId: "11111111-1111-4111-8111-111111111111",
          messages: [
            {
              role: "user",
              content: "Describe a minimalist architectural pavilion in 4 short bullet points.",
            },
          ],
        },
        handler: (req) => handleLibreChatCompletions(req),
      });

      if (res.status !== 200) {
        const errBody = await res.text();
        console.log(`PHASE2H1_VISION_STATUS=${res.status} BODY=${errBody.slice(0, 200)}`);
      }
      expect(res.status).toBe(200);
      const reader = res.body!.getReader();
      const first = await reader.read();
      expect(first.done).toBe(false);
      controller.abort(new Error("Phase 2H.1 live stream cancellation test"));
      await reader.cancel().catch(() => {});
      console.log(`PHASE2H1_STREAM_CANCEL_MS=${Date.now() - t0}`);
    }, 60_000);

    it("2. Generates live Architectural Villa ScenePlan, assembles SceneManifest, and refines it", async () => {
      expect(apiKey).toBeTruthy();
      process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = bridgeSecret;
      process.env.OPENROUTER_API_KEY = apiKey;

      const villaRes = await forwardLibreChatWithTrustedIdentity({
        userId: "phase2h1-live-user",
        bridgeSecret,
        body: {
          model: "Nemotron 3.5 Super VL",
          stream: false,
          conversationId: "22222222-2222-4222-8222-222222222222",
          messages: [
            {
              role: "user",
              content:
                `Create a contemporary two-storey villa with a flat roof, large glazing, a landscaped entrance, covered parking, and realistic exterior materials.\n\n${SCENE_PLAN_SCHEMA_GUIDE}`,
            },
          ],
        },
        handler: (req) => handleLibreChatCompletions(req),
      });
      expect(villaRes.status).toBe(200);
      const villaJson = (await villaRes.json()) as {
        model?: string;
        usage?: unknown;
        choices?: Array<{ message?: { content?: string } }>;
      };
      const villaText = villaJson.choices?.[0]?.message?.content ?? "";
      const parsedVilla = ScenePlan.parse(extractJsonObject(villaText));
      expect(parsedVilla.category).toBe("residential-architecture");
      expect(parsedVilla.objects.length).toBeGreaterThanOrEqual(1);
      const villaManifest = assembleManifestFromPlan(parsedVilla, "phase2h1-live-villa");
      expect(villaManifest.assets.length).toBeGreaterThanOrEqual(1);
      console.log(
        `PHASE2H1_VILLA_OK model=${villaJson.model} objects=${parsedVilla.objects.length} assets=${villaManifest.assets.length} usage=${JSON.stringify(villaJson.usage ?? null)}`,
      );

      // Follow-up refinement supplying existing ScenePlan context
      const refineRes = await forwardLibreChatWithTrustedIdentity({
        userId: "phase2h1-live-user",
        bridgeSecret,
        body: {
          model: "Nemotron 3.5 Super VL",
          stream: false,
          conversationId: "22222222-2222-4222-8222-222222222222",
          messages: [
            {
              role: "user",
              content: `Existing ScenePlan:\n${JSON.stringify(parsedVilla)}\n\nRefine it: Improve the exterior materials and lighting, darken the roof, and preserve the existing geometry.\n\n${SCENE_PLAN_SCHEMA_GUIDE}`,
            },
          ],
        },
        handler: (req) => handleLibreChatCompletions(req),
      });
      expect(refineRes.status).toBe(200);
      const refineJson = (await refineRes.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const parsedRefined = ScenePlan.parse(
        extractJsonObject(refineJson.choices?.[0]?.message?.content ?? ""),
      );
      expect(parsedRefined.objects.length).toBeGreaterThanOrEqual(1);
      console.log(`PHASE2H1_REFINE_OK objects=${parsedRefined.objects.length}`);
    }, 90_000);

    it("3. Generates live Sports Coupe Vehicle ScenePlan and assembles SceneManifest", async () => {
      expect(apiKey).toBeTruthy();
      process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = bridgeSecret;
      process.env.OPENROUTER_API_KEY = apiKey;

      const carRes = await forwardLibreChatWithTrustedIdentity({
        userId: "phase2h1-live-user",
        bridgeSecret,
        body: {
          model: "Nemotron 3.5 Super VL",
          stream: false,
          conversationId: "33333333-3333-4333-8333-333333333333",
          messages: [
            {
              role: "user",
              content:
                `Create a realistic modern sports coupe with detailed bodywork, four wheels, glass windows, headlights, and studio lighting.\n\n${SCENE_PLAN_SCHEMA_GUIDE}`,
            },
          ],
        },
        handler: (req) => handleLibreChatCompletions(req),
      });
      expect(carRes.status).toBe(200);
      const carJson = (await carRes.json()) as {
        model?: string;
        choices?: Array<{ message?: { content?: string } }>;
      };
      const parsedCar = ScenePlan.parse(
        extractJsonObject(carJson.choices?.[0]?.message?.content ?? ""),
      );
      expect(parsedCar.category).toBe("vehicle");
      const carManifest = assembleManifestFromPlan(parsedCar, "phase2h1-live-car");
      expect(carManifest.assets.length).toBeGreaterThanOrEqual(1);
      console.log(`PHASE2H1_VEHICLE_OK model=${carJson.model} objects=${parsedCar.objects.length} assets=${carManifest.assets.length}`);
    }, 90_000);

    it("4. Verifies live multimodal Vision image input on nvidia/nemotron-3.5-super-vl:free", async () => {
      expect(apiKey).toBeTruthy();
      // 1x1 red PNG data URL for multimodal input capability probe
      const pngDataUrl =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "nvidia/nemotron-3.5-super-vl:free",
          max_tokens: 60,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: "What dominant color is this image, and are any architectural dimensions shown? Reply concisely.",
                },
                { type: "image_url", image_url: { url: pngDataUrl } },
              ],
            },
          ],
        }),
      });
      if (res.status !== 200) {
        const errBody = await res.text();
        console.log(`PHASE2H1_VISION_STATUS=${res.status} BODY=${errBody.slice(0, 200)}`);
      }
      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: unknown;
      };
      const answer = data.choices?.[0]?.message?.content ?? "";
      expect(answer.length).toBeGreaterThan(0);
      console.log(`PHASE2H1_VISION_OK answer=${JSON.stringify(answer.slice(0, 140))}`);
    }, 60_000);
  },
);
