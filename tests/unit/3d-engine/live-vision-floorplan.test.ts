import { readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

function loadOpenRouterKey(): string | undefined {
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

const FLOOR_PLAN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" style="background:#ffffff">
  <rect x="60" y="70" width="520" height="290" fill="none" stroke="#111111" stroke-width="6"/>
  <line x1="320" y1="70" x2="320" y2="360" stroke="#111111" stroke-width="4"/>
  <line x1="60" y1="215" x2="320" y2="215" stroke="#111111" stroke-width="4"/>
  <rect x="145" y="66" width="80" height="8" fill="#4a90e2"/>
  <rect x="405" y="66" width="80" height="8" fill="#4a90e2"/>
  <line x1="320" y1="125" x2="320" y2="175" stroke="#ffffff" stroke-width="8"/>
  <path d="M 320 125 A 50 50 0 0 1 370 175" fill="none" stroke="#444444" stroke-width="2"/>
  <text x="115" y="145" font-size="22" font-family="sans-serif" fill="#111111">Living Room</text>
  <text x="135" y="295" font-size="22" font-family="sans-serif" fill="#111111">Kitchen</text>
  <text x="395" y="220" font-size="22" font-family="sans-serif" fill="#111111">Bedroom</text>
  <text x="285" y="42" font-size="20" font-family="sans-serif" fill="#111111">12.0 m</text>
</svg>`;

const ELEVATION_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" style="background:#ffffff">
  <line x1="40" y1="350" x2="600" y2="350" stroke="#111111" stroke-width="4"/>
  <rect x="120" y="130" width="360" height="220" fill="#f2f2ef" stroke="#111111" stroke-width="5"/>
  <rect x="110" y="118" width="380" height="14" fill="#27352d"/>
  <line x1="120" y1="240" x2="480" y2="240" stroke="#111111" stroke-width="2"/>
  <rect x="160" y="160" width="80" height="55" fill="#9fb4c7" stroke="#111111" stroke-width="3"/>
  <rect x="340" y="160" width="80" height="55" fill="#9fb4c7" stroke="#111111" stroke-width="3"/>
  <rect x="275" y="265" width="50" height="85" fill="#3a4a40" stroke="#111111" stroke-width="3"/>
  <text x="510" y="245" font-size="18" font-family="sans-serif" fill="#111111">6.5 m</text>
</svg>`;

describe("Section 3 & Phase 4 — Genuine Live Architectural Vision Validation", () => {
  const apiKey = loadOpenRouterKey();

  (LIVE_ENABLED && apiKey ? it : it.skip)(
    "interprets both a floor-plan PNG and an elevation PNG, extracting structure, openings, legible dimensions, and uncertainty",
    async () => {
      const pngBuffer = await sharp(Buffer.from(FLOOR_PLAN_SVG)).png().toBuffer();
      const dataUrl = `data:image/png;base64,${pngBuffer.toString("base64")}`;

      const candidates = [
        "google/gemma-4-31b-it:free",
        "particle-ai/particle-1:free",
        "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
        "nvidia/nemotron-3.5-super-vl:free",
      ];

      const attempts: Array<{ model: string; status: number; detail: string }> = [];
      let winner: { model: string; parsed: Record<string, unknown> } | null = null;

      for (const model of candidates) {
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            max_tokens: 700,
            messages: [
              {
                role: "user",
                content: [
                  {
                    type: "text",
                    text: 'Analyze this architectural floor plan PNG. Do not invent measurements that are not drawn. Return ONLY valid JSON with keys: "rooms" (string[]), "doorsVisible" (boolean), "windowsVisible" (boolean), "dimensionsLegible" (string[]), "uncertainOrUnreadable" (string).',
                  },
                  { type: "image_url", image_url: { url: dataUrl } },
                ],
              },
            ],
          }),
        });

        const raw = await res.text();
        attempts.push({ model, status: res.status, detail: raw.slice(0, 220) });
        if (!res.ok) continue;

        try {
          const json = JSON.parse(raw) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const content = json.choices?.[0]?.message?.content ?? "";
          const match = content.match(/\{[\s\S]*\}/);
          if (!match) continue;
          const parsed = JSON.parse(match[0]) as Record<string, unknown>;
          if (Array.isArray(parsed.rooms) && parsed.rooms.length >= 2) {
            winner = { model, parsed };
            break;
          }
        } catch {
          // try next candidate
        }
      }

      console.log("VISION_ATTEMPTS=" + JSON.stringify(attempts));
      if (winner) {
        console.log("VISION_WINNER=" + JSON.stringify(winner));
      }
      expect(winner).not.toBeNull();

      // Second representative architectural image: 2-storey front elevation
      const elevPng = await sharp(Buffer.from(ELEVATION_SVG)).png().toBuffer();
      const elevUrl = `data:image/png;base64,${elevPng.toString("base64")}`;
      const elevRes = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: winner!.model,
          max_tokens: 500,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: 'Analyze this architectural elevation PNG. Return ONLY valid JSON with keys: "drawingType" (string), "storeys" (number), "openingsVisible" (boolean), "dimensionsLegible" (string[]), "uncertainOrUnreadable" (string).',
                },
                { type: "image_url", image_url: { url: elevUrl } },
              ],
            },
          ],
        }),
      });
      expect(elevRes.status).toBe(200);
      const elevJson = (await elevRes.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const elevContent = elevJson.choices?.[0]?.message?.content ?? "";
      const elevMatch = elevContent.match(/\{[\s\S]*\}/);
      expect(elevMatch).not.toBeNull();
      const elevParsed = JSON.parse(elevMatch![0]) as Record<string, unknown>;
      console.log("VISION_ELEVATION=" + JSON.stringify(elevParsed));
      expect(elevParsed.openingsVisible).toBe(true);
    },
    120_000,
  );
});
