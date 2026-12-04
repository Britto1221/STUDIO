import { describe, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { generateJson } from "@/lib/gemini/provider";
import { recogniseDrawing, type ModelCall } from "@/lib/gemini/recognition";
import {
  IMPLEMENTED_MODES, planCase, priceCardFor, scoreKinds, SpendGuard, costUsd, worstCaseCallUsd, type BenchmarkMode, type RunRecord,
} from "@/lib/bench/vision-benchmark";

// Opt-in architectural recognition benchmark. It makes no network call unless VISION_BENCH=live is set AND
// VISION_BENCH_APPROVED=yes AND VISION_BENCH_LIMIT_USD is a positive number, the approved spending limit.
//   VISION_BENCH=dry   writes the worst-case plan for every case and mode. No network.
//   VISION_BENCH=live  runs the cases. Every call is priced before it is sent, and the run stops when the next call
//                      cannot fit in what remains of the limit.
// Config (VISION_BENCH_CONFIG, JSON): { model, modes, maxOutputTokens, cases: [{ name, images, expected }] }.
// Results go to VISION_BENCH_OUT, or tests/eval/results/ by default.

const mode = process.env.VISION_BENCH;
const PROMPT_CHARS_ESTIMATE = 6000;

type Config = {
  model: string;
  modes: BenchmarkMode[];
  maxOutputTokens: number;
  cases: { name: string; images: string[]; expected: string }[];
};

class SpendLimitReached extends Error {}

function readApiKey(): string {
  const env = fs.readFileSync(path.join(process.cwd(), ".env.local"), "utf8");
  const line = env.split("\n").find((l) => l.startsWith("GEMINI_API_KEY="));
  if (!line) throw new Error("GEMINI_API_KEY is not set in .env.local.");
  return line.slice("GEMINI_API_KEY=".length).trim();
}

function loadConfig(): Config {
  const file = process.env.VISION_BENCH_CONFIG;
  if (!file) throw new Error("Set VISION_BENCH_CONFIG to a benchmark configuration file.");
  const config = JSON.parse(fs.readFileSync(file, "utf8")) as Config;
  for (const requested of config.modes) {
    if (!IMPLEMENTED_MODES.includes(requested)) throw new Error(`Mode ${requested} is not implemented.`);
  }
  return config;
}

function expectedKinds(file: string): string[] {
  const json = JSON.parse(fs.readFileSync(file, "utf8")) as { items: { kind: string }[] };
  return json.items.map((item) => item.kind);
}

async function sourceFor(file: string) {
  const bytes = await sharp(fs.readFileSync(file)).rotate().jpeg().toBuffer();
  const meta = await sharp(bytes).metadata();
  return { bytes, size: { width: meta.width ?? 1, height: meta.height ?? 1 } };
}

describe.skipIf(!mode)("architectural recognition benchmark", () => {
  it(`runs in ${mode ?? "no"} mode`, async () => {
    const config = loadConfig();
    const card = priceCardFor(config.model);
    if (!card) throw new Error(`No verified price for ${config.model}. Add a price card with its source before any run.`);
    const out = process.env.VISION_BENCH_OUT ?? path.join("tests", "eval", "results", `vision-benchmark-${Date.now()}.json`);
    fs.mkdirSync(path.dirname(out), { recursive: true });

    if (mode === "dry") {
      const plans = config.cases.flatMap((item) => config.modes.map((m) => ({
        case: item.name, ...planCase(card, m, item.images.length, PROMPT_CHARS_ESTIMATE, config.maxOutputTokens),
      })));
      fs.writeFileSync(out, JSON.stringify({ dryRun: true, model: config.model, priceCard: card, plans }, null, 2));
      console.log(`Dry run written to ${out}`, plans);
      return;
    }

    const limit = Number(process.env.VISION_BENCH_LIMIT_USD);
    if (process.env.VISION_BENCH_APPROVED !== "yes" || !(limit > 0)) {
      throw new Error("A live run needs VISION_BENCH_APPROVED=yes and a positive VISION_BENCH_LIMIT_USD. Nothing was sent.");
    }
    const guard = new SpendGuard(limit);
    const apiKey = readApiKey();
    const records: RunRecord[] = [];

    for (const item of config.cases) {
      const expected = expectedKinds(item.expected);
      const sources = await Promise.all(item.images.map(sourceFor));
      for (const runMode of config.modes) {
        // Multipass reads one drawing. Refuse a multi-image case rather than silently dropping its other references.
        if (runMode === "multipass" && sources.length > 1) {
          throw new Error(`Case ${item.name} has ${sources.length} references; multipass reads one drawing. Use "independent" or split the case.`);
        }
        const started = new Date().toISOString();
        let calls = 0, tokensIn = 0, tokensOut = 0, refused = false;
        const startSpend = guard.spentUsd;
        // One drawing per run in multipass. Independent runs every reference alone and keeps their results apart.
        const sourceList = runMode === "independent" ? sources : [sources[0]!];
        const elements: string[] = [];
        try {
          for (const source of sourceList) {
            const call: ModelCall = async (args) => {
              const worst = worstCaseCallUsd(card, {
                imageCount: args.images.length, promptChars: args.prompt.length + args.system.length, maxOutputTokens: config.maxOutputTokens,
              });
              if (!guard.canAfford(worst)) {
                refused = true;
                throw new SpendLimitReached("Spending limit reached before the next call.");
              }
              const parts = [
                ...args.images.flatMap((image) => [{ text: image.label }, { inlineData: { mimeType: "image/jpeg", data: image.bytes.toString("base64") } }]),
                { text: args.prompt },
              ];
              const response = await generateJson({
                apiKey, model: config.model, system: args.system, parts, schema: args.schema,
                maxOutputTokens: config.maxOutputTokens, signal: AbortSignal.timeout(120_000),
              });
              calls++;
              tokensIn += response.tokensIn ?? 0;
              tokensOut += response.tokensOut ?? 0;
              guard.record(costUsd(card, response.tokensIn ?? 0, response.tokensOut ?? 0));
              return response.data;
            };
            const result = await recogniseDrawing(source, call);
            elements.push(...result.elements.map((element) => element.kind));
          }
          records.push({
            id: `${item.name}-${runMode}-${records.length + 1}`, model: config.model, mode: runMode, caseName: item.name,
            startedAt: started, finishedAt: new Date().toISOString(), calls, tokensIn, tokensOut,
            costUsd: guard.spentUsd - startSpend, spendLimitUsd: limit,
            stopped: refused ? "spend_limit" : "completed", scores: scoreKinds(elements, expected),
            notes: refused ? ["Stopped: the next call could not fit in the approved limit."] : [],
          });
        } catch (error) {
          records.push({
            id: `${item.name}-${runMode}-${records.length + 1}`, model: config.model, mode: runMode, caseName: item.name,
            startedAt: started, finishedAt: new Date().toISOString(), calls, tokensIn, tokensOut,
            costUsd: guard.spentUsd - startSpend, spendLimitUsd: limit,
            stopped: error instanceof SpendLimitReached ? "spend_limit" : "error", scores: null,
            notes: [error instanceof Error ? error.message : String(error)],
          });
        }
        if (guard.remainingUsd <= 0) break;
      }
    }

    fs.writeFileSync(out, JSON.stringify({ dryRun: false, model: config.model, priceCard: card, spentUsd: guard.spentUsd, limitUsd: limit, records }, null, 2));
    console.log(`Results written to ${out}. Spent $${guard.spentUsd.toFixed(4)} of $${limit}.`);
  }, 60 * 60 * 1000);
});
