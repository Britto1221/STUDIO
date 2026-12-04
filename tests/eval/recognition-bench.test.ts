import { it } from "vitest";
import fs from "node:fs";
import { generateJson } from "@/lib/gemini/provider";
import { recogniseDrawing, sourceFromBase64, type ModelCall } from "@/lib/gemini/recognition";
import { readEnv } from "./recognition-lab.test";

// Opt-in live benchmark of the multipass recognition (VITEST_EVAL=1 RECOG_BENCH=1 SKETCH_OUT=<dir>).
// Scores the recognised elements against the reviewed expectations in tests/fixtures/sketches, by
// element kind: how many expected elements were found (recall) and how many found elements are expected
// (precision). The expectations come from a developer's visual review, so the scores are indicative.
// Writes one JSON result per photo and a summary line to bench-results.jsonl.

const ROOM_FAMILY = new Set(["classroom", "staff_room", "art_room", "toilet", "room"]);

type Expected = { items: { kind: string; label: string }[] };

function score(found: { kind: string }[], expected: Expected["items"]) {
  const count = (list: { kind: string }[]) => {
    const map = new Map<string, number>();
    for (const item of list) map.set(item.kind, (map.get(item.kind) ?? 0) + 1);
    return map;
  };
  const want = count(expected), got = count(found);
  let matched = 0, familyMatched = 0;
  for (const [kind, n] of want) matched += Math.min(n, got.get(kind) ?? 0);
  const wantRooms = expected.filter((e) => ROOM_FAMILY.has(e.kind)).length;
  const gotRooms = found.filter((e) => ROOM_FAMILY.has(e.kind)).length;
  familyMatched = Math.min(wantRooms, gotRooms);
  const foundTotal = found.length;
  return {
    expected: expected.length,
    found: foundTotal,
    recall: +(matched / expected.length).toFixed(2),
    precision: foundTotal ? +(matched / foundTotal).toFixed(2) : 0,
    roomRecall: wantRooms ? +(familyMatched / wantRooms).toFixed(2) : null,
    roomCount: { expected: wantRooms, found: gotRooms },
  };
}

it("recognition benchmark", async () => {
  const out = process.env.SKETCH_OUT;
  if (!out || !process.env.RECOG_BENCH) return;
  const env = readEnv(".env.local");
  const model = process.env.RECOG_MODEL || env.GEMINI_MODEL;
  const photos = (process.env.RECOG_PHOTOS ?? "school-plan-a").split(",");

  for (const photo of photos) {
    const bytes = fs.readFileSync(`tests/fixtures/sketches/${photo}.jpg`);
    const source = await sourceFromBase64(bytes.toString("base64"));
    let modelCalls = 0, tokensIn = 0, tokensOut = 0, failures = 0;
    const call: ModelCall = async ({ system, prompt, schema, images }) => {
      modelCalls++;
      try {
        const result = await generateJson({
          apiKey: env.GEMINI_API_KEY, model, system, schema, maxOutputTokens: 8000,
          parts: [
            { text: prompt },
            ...images.flatMap((image) => [
              { text: image.label },
              { inlineData: { mimeType: "image/jpeg", data: image.bytes.toString("base64") } },
            ]),
          ],
          signal: AbortSignal.timeout(120_000),
        });
        fs.appendFileSync(`${out}/raw-calls-${photo}.jsonl`, `${JSON.stringify({ system: system.slice(0, 20), prompt: prompt.slice(0, 80), data: result.data })}
`);
        tokensIn += result.tokensIn ?? 0;
        tokensOut += result.tokensOut ?? 0;
        return result.data;
      } catch (error) {
        failures++;
        throw error;
      }
    };
    const started = Date.now();
    const result = await recogniseDrawing(source, call);
    const seconds = (Date.now() - started) / 1000;
    const expected = JSON.parse(fs.readFileSync(`tests/fixtures/sketches/${photo}.expected.json`, "utf8")) as Expected;
    const metrics = score(result.elements, expected.items);
    const report = {
      photo, model, seconds: +seconds.toFixed(1), modelCalls, failures, tokensIn, tokensOut,
      recognition: { calls: result.calls, tiles: result.tiles },
      metrics,
      elements: result.elements.map((e) => ({ id: e.id, kind: e.kind, label: e.label, source: e.source, shape: e.shape?.kind ?? null })),
      corrections: result.corrections,
      limitations: result.limitations,
    };
    fs.writeFileSync(`${out}/bench-${photo}-${model.replace(/[^a-z0-9.-]/gi, "_")}.json`, JSON.stringify(report, null, 2));
    fs.appendFileSync(`${out}/bench-results.jsonl`, `${JSON.stringify({ photo, model, seconds: report.seconds, modelCalls, failures, tokensOut, ...metrics })}\n`);
  }
}, 3_600_000);
