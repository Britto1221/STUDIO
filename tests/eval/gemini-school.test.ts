import { it } from "vitest";
import fs from "node:fs";
import sharp from "sharp";
import { generateJson } from "@/lib/gemini/provider";
import { ANALYZE_SYSTEM } from "@/lib/gemini/prompts";
import { Analysis, TaskMode } from "@/lib/vision/schemas";

// Opt-in live check of Gemini on the four real school photos (VITEST_EVAL=1 SKETCH_OUT=<dir>).
// Reads GEMINI_API_KEY and GEMINI_MODEL from .env.local; the key is never printed or written out.
// Calls the same analysis system prompt and response schema the Vision route uses, without the
// Supabase bookkeeping, and writes each raw analysis plus a metrics summary to SKETCH_OUT.
const PHOTOS = ["school-plan-a", "school-plan-b", "school-pergola-plan", "school-curved-elevation"];

function readEnv(path: string) {
  const values: Record<string, string> = {};
  for (const line of fs.readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = /^([A-Z_]+)=(.*)$/.exec(line.trim());
    if (match) values[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
  return values;
}

// A request that asks for every part of the drawing as its own element; the model must find them.
const INSTRUCTION =
  "Understand this school drawing. List every room, block, corridor, stair, pergola, column and opening as its own element with its outline. Give geometry only where sizes are stated. Do not invent dimensions.";

it("Gemini analysis of the school photos", async () => {
  const out = process.env.SKETCH_OUT;
  if (!out) return;
  const env = readEnv(".env.local");
  const apiKey = env.GEMINI_API_KEY;
  const model = env.GEMINI_MODEL;
  if (!apiKey || !model) throw new Error(".env.local must define GEMINI_API_KEY and GEMINI_MODEL.");
  const taskMode = TaskMode.options.find((mode) => /plan/.test(mode)) ?? TaskMode.options[0];
  const summary: string[] = [];

  for (const name of PHOTOS) {
    const bytes = await sharp(`tests/fixtures/sketches/${name}.jpg`).rotate()
      .resize({ width: 1600, height: 1600, fit: "inside" }).jpeg({ quality: 88 }).toBuffer();
    const started = performance.now();
    const data = await generateJson({
      apiKey,
      model,
      system: ANALYZE_SYSTEM,
      parts: [
        { text: JSON.stringify({ instruction: INSTRUCTION, taskMode, depth: "guided", projectFacts: [], requestedDeliverables: [] }) },
        { text: "Primary original reference" },
        { inlineData: { mimeType: "image/jpeg", data: bytes.toString("base64") } },
      ],
      schema: Analysis,
      maxOutputTokens: 12_000,
      signal: AbortSignal.timeout(170_000),
    });
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    const analysis = data.data;
    fs.writeFileSync(`${out}/gemini-${name}.json`, JSON.stringify(analysis, null, 2));
    const kinds: Record<string, number> = {};
    for (const element of analysis.elements) kinds[element.type] = (kinds[element.type] ?? 0) + 1;
    summary.push(
      `${name} ${seconds} s · imageKind ${analysis.imageKind} · elements ${analysis.elements.length} ${JSON.stringify(kinds)} · ` +
        `dimensions ${analysis.visibleDimensions.length} · questions ${analysis.questions?.length ?? 0} · tokens in ${data.tokensIn ?? "?"} out ${data.tokensOut ?? "?"}`,
    );
  }
  fs.appendFileSync(`${out}/gemini-results.txt`, `${new Date().toISOString()}\n  ${summary.join("\n  ")}\n`);
}, 900_000);
