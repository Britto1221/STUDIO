import { it } from "vitest";
import fs from "node:fs";
import { GoogleGenAI } from "@google/genai";
import { readEnv } from "./recognition-lab.test";

it("list models available to the configured key", async () => {
  const out = process.env.SKETCH_OUT;
  if (!out || !process.env.RECOG_LIST) return;
  const env = readEnv(".env.local");
  const client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY, vertexai: false });
  const names: string[] = [];
  const pager = await client.models.list({ config: { pageSize: 100 } });
  for await (const model of pager) {
    const methods = (model.supportedActions ?? []).join(",");
    if (methods.includes("generateContent")) names.push(`${model.name} | ${model.inputTokenLimit ?? "?"} in | ${model.outputTokenLimit ?? "?"} out`);
  }
  fs.writeFileSync(`${out}/models.txt`, names.join("\n"));
}, 120_000);
