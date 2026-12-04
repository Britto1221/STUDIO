import { it } from "vitest";
import fs from "node:fs";
import sharp from "sharp";
import { GoogleGenAI, type Part, type PartMediaResolutionLevel } from "@google/genai";
import { z } from "zod";
import { toGeminiSchema } from "@/lib/gemini/policy";

// Opt-in recognition experiments against the live Gemini API (VITEST_EVAL=1 SKETCH_OUT=<dir>).
// Reads GEMINI_API_KEY and GEMINI_MODEL from .env.local; the key is never printed or written out.
// Each experiment writes its raw response text, finish reason, token usage and parsed counts so the
// diagnosis rests on the model's actual output rather than on assumptions.

type Env = Record<string, string>;

export function readEnv(path: string): Env {
  const values: Env = {};
  for (const line of fs.readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = /^([A-Z_]+)=(.*)$/.exec(line.trim());
    if (match) values[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
  return values;
}

export type Experiment = {
  name: string;
  model: string;
  system: string;
  prompt: string;
  schema: z.ZodType;
  imageMaxSide: number;
  mediaResolution?: "MEDIA_RESOLUTION_LOW" | "MEDIA_RESOLUTION_MEDIUM" | "MEDIA_RESOLUTION_HIGH";
  maxOutputTokens: number;
};

export type Outcome = {
  name: string;
  photo: string;
  seconds: number;
  finishReason: string | null;
  imageBytes: number;
  imageSize: string;
  textChars: number;
  tokensIn: number | null;
  tokensOut: number | null;
  parsedOk: boolean;
  parseError: string | null;
  items: number | null;
};

const CONTROL = "Output only the JSON object described by the schema.";

export async function runOnce(client: GoogleGenAI, exp: Experiment, photo: string): Promise<{ outcome: Outcome; text: string }> {
  const meta = await sharp(`tests/fixtures/sketches/${photo}.jpg`).rotate().metadata();
  const bytes = await sharp(`tests/fixtures/sketches/${photo}.jpg`).rotate()
    .resize({ width: exp.imageMaxSide, height: exp.imageMaxSide, fit: "inside" }).jpeg({ quality: 90 }).toBuffer();
  const sized = await sharp(bytes).metadata();
  const image: Part = { inlineData: { mimeType: "image/jpeg", data: bytes.toString("base64") } };
  if (exp.mediaResolution) image.mediaResolution = { level: exp.mediaResolution as PartMediaResolutionLevel };
  const started = performance.now();
  let text = "";
  let finishReason: string | null = null;
  let tokensIn: number | null = null;
  let tokensOut: number | null = null;
  try {
    const response = await client.models.generateContent({
      model: exp.model,
      contents: [{ role: "user", parts: [{ text: `${exp.prompt}\n${CONTROL}` }, image] }],
      config: {
        systemInstruction: exp.system,
        responseMimeType: "application/json",
        responseJsonSchema: toGeminiSchema(exp.schema) as never,
        maxOutputTokens: exp.maxOutputTokens,
      },
    });
    text = response.text ?? "";
    finishReason = response.candidates?.[0]?.finishReason ?? null;
    tokensIn = response.usageMetadata?.promptTokenCount ?? null;
    tokensOut = response.usageMetadata?.candidatesTokenCount ?? null;
  } catch (error) {
    text = `ERROR ${String((error as Error)?.message ?? error).slice(0, 300).replace(/AIza[0-9A-Za-z_-]+/g, "<key>")}`;
  }
  const seconds = (performance.now() - started) / 1000;
  let parsedOk = false;
  let parseError: string | null = null;
  let items: number | null = null;
  try {
    const parsed = exp.schema.safeParse(JSON.parse(text));
    parsedOk = parsed.success;
    if (!parsed.success) parseError = parsed.error.issues[0]?.path.join(".") ?? "invalid";
    const value = parsed.success ? parsed.data as { items?: unknown[] } : (JSON.parse(text) as { items?: unknown[] });
    items = Array.isArray(value.items) ? value.items.length : null;
  } catch {
    parseError = "not json";
  }
  return {
    text,
    outcome: {
      name: exp.name, photo, seconds: +seconds.toFixed(1), finishReason, imageBytes: bytes.length,
      imageSize: `${sized.width}x${sized.height} (source ${meta.width}x${meta.height})`,
      textChars: text.length, tokensIn, tokensOut, parsedOk, parseError, items,
    },
  };
}

export const ENV = (): Env => readEnv(".env.local");

it("recognition experiments", async () => {
  const out = process.env.SKETCH_OUT;
  if (!out || !process.env.RECOG_EXPERIMENTS) return;
  const env = ENV();
  const client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY, vertexai: false, httpOptions: { retryOptions: { attempts: 1 } } });
  const experiments = (await import(`./experiments/${process.env.RECOG_EXPERIMENTS}.ts`)).default as Experiment[];
  const photos = (process.env.RECOG_PHOTOS ?? "school-plan-a").split(",");
  for (const exp of experiments) {
    for (const photo of photos) {
      const { text, outcome } = await runOnce(client, { ...exp, model: exp.model || env.GEMINI_MODEL }, photo);
      const tag = `${exp.name}-${photo}`;
      fs.writeFileSync(`${out}/raw-${tag}.json`, text);
      fs.appendFileSync(`${out}/recog-results.jsonl`, `${JSON.stringify(outcome)}\n`);
    }
  }
}, 1_800_000);
