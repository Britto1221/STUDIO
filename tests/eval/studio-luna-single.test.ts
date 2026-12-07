import { join } from "node:path";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { runLunaStudioTurn } from "./support/luna-single-workflow";
import { LUNA_CONTINUATION, LUNA_SINGLE } from "./support/luna-single-adapter";

const auth = vi.hoisted(() => ({ database: null as SupabaseClient | null, id: "" }));
vi.mock("@/lib/supabase/server", () => ({ currentUser: async () => ({ id: auth.id }), supabaseServer: async () => auth.database }));

it.skipIf(process.env.STUDIO_LUNA_CONTINUATION_REPLAY !== "1")("reopens the actual selected library using a controlled provider", async () => {
  const directory = mkdtempSync(join(tmpdir(), "luna-continuation-replay-"));
  try {
    cpSync(join(process.cwd(), "test-results", "studio-luna-continuation", "studio-db"), join(directory, "studio-db"), { recursive: true });
    const local = new PGlite(join(directory, "studio-db"));
    try {
      await local.exec(readFileSync(join(process.cwd(), "supabase", "migrations", "20261207000030_ai_usage_metering.sql"), "utf8"));
    } finally { await local.close(); }
    const previews: Buffer[] = [];
    let generations = 0;
    const { turn } = await runLunaStudioTurn({ directory, message: "Inspect the exterior and plan functional rooms for the saved design.",
      ceiling: 150_000_000, execution: { limits: LUNA_CONTINUATION, phase: "planning" },
      setAuth: (database, id) => { auth.database = database; auth.id = id; },
      send: async (path, body) => {
        if (path) return Response.json({ input_tokens: 100 });
        const request = JSON.stringify(body);
        expect(request).toContain("add_stair");
        expect(request).toContain("compose_room");
        if (!generations) {
          expect(request).toContain('"type":"input_image"');
          expect(request).toContain('data:image/png;base64,iVBOR');
          for (const [, encoded] of request.matchAll(/data:image\/png;base64,([A-Za-z0-9+/=]+)/g)) {
            const image = Buffer.from(encoded, "base64");
            expect(image.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
            expect([image.readUInt32BE(16), image.readUInt32BE(20)]).toEqual([384, 256]);
            previews.push(image);
          }
          expect(previews).toHaveLength(2);
        } else expect(request).not.toContain('"type":"input_image"');
        expect(request).not.toContain('"name":"explore_architectural_concepts"');
        if (generations++) expect(request).toContain("24 walls");
        const output = generations === 1 ? [{ type: "function_call", name: "inspect_geometry", call_id: "baseline_check", arguments: "{}" }]
          : [{ type: "message", content: [{ type: "output_text", text: "Reviewed the saved baseline." }] }];
        return Response.json({ status: "completed", model: "gpt-6-luna", service_tier: "default", output });
      },
    });
    expect(generations).toBe(2);
    expect(turn.assistantMessage.toolCalls).toContainEqual(expect.objectContaining({ name: "inspect_geometry", status: "ok" }));
    expect(turn.assistantMessage.errorCode).toBeNull();
    const evidence = join(process.cwd(), "test-results", "studio-execution-follow-up");
    mkdirSync(evidence, { recursive: true });
    previews.forEach((image, index) => writeFileSync(join(evidence, `mock-responses-preview-${index + 1}.png`), image));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 60_000);

it.skipIf(process.env.STUDIO_LUNA_SINGLE_LIVE !== "1")("runs one authorised turn of the independent Studio library evaluation", async () => {
  const key = process.env.OPENAI_API_KEY;
  const message = process.env.STUDIO_LUNA_SINGLE_MESSAGE?.trim();
  if (process.env.STUDIO_LUNA_SINGLE_APPROVED_USD !== "0.25" || !key || !message) {
    throw new Error("This live evaluation requires explicit authorisation, a configured credential and the next user message.");
  }
  const network = globalThis.fetch;
  process.stdout.write(`${JSON.stringify({ evaluation: "single Luna", model: LUNA_SINGLE.model, ceilingUsd: 0.25,
    maximumGenerationAttempts: LUNA_SINGLE.attempts, maximumInputTokens: LUNA_SINGLE.input, maximumOutputTokens: LUNA_SINGLE.output })}\n`);
  const controller = new AbortController();
  const stop = () => controller.abort(new Error("The evaluation was interrupted."));
  process.once("SIGINT", stop);
  try {
    const { turn, ledger } = await runLunaStudioTurn({ directory: join(process.cwd(), "test-results", "studio-luna-single"),
      message, ceiling: 250_000_000, signal: controller.signal,
      setAuth: (database, id) => { auth.database = database; auth.id = id; },
      send: (path, body, signal) => network(`https://api.openai.com/v1/responses${path}`, {
        method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(body), signal, redirect: "error",
      }),
    });
    expect(turn.conversationId).toBeTruthy();
    console.log(JSON.stringify({ conversationId: turn.conversationId, text: turn.assistantMessage.content,
      error: turn.assistantMessage.errorCode, tools: turn.assistantMessage.toolCalls, artifactId: turn.savedArtifactId, ledger }));
  } finally {
    process.off("SIGINT", stop);
  }
}, 120_000);

it.skipIf(process.env.STUDIO_LUNA_CONTINUATION_LIVE !== "1")("runs one separately authorised Monsoon Courtyard continuation turn", async () => {
  const key = process.env.OPENAI_API_KEY;
  const message = process.env.STUDIO_LUNA_SINGLE_MESSAGE?.trim();
  const phase = process.env.STUDIO_LUNA_CONTINUATION_PHASE;
  const directory = join(process.cwd(), "test-results", "studio-luna-continuation");
  if (process.env.STUDIO_LUNA_CONTINUATION_APPROVED_USD !== "0.15" || !key || !message || !phase ||
      !["planning", "envelope", "site", "review"].includes(phase) || !existsSync(join(directory, "studio-db", "PG_VERSION"))) {
    throw new Error("Continuation requires new spending authorisation, a copied Studio database, a stage and a user message.");
  }
  const network = globalThis.fetch;
  process.stdout.write(`${JSON.stringify({ evaluation: "Luna continuation", model: LUNA_SINGLE.model, ceilingUsd: 0.15,
    ...LUNA_CONTINUATION, maximumInputTokens: LUNA_SINGLE.input, maximumOutputTokens: LUNA_SINGLE.output })}\n`);
  const trace = join(directory, "provider-trace.jsonl");
  const controller = new AbortController();
  const stop = () => controller.abort(new Error("The continuation was interrupted."));
  process.once("SIGINT", stop);
  try {
    const { turn, ledger } = await runLunaStudioTurn({ directory, message, ceiling: 150_000_000, signal: controller.signal,
      execution: { limits: LUNA_CONTINUATION, phase },
      setAuth: (database, id) => { auth.database = database; auth.id = id; },
      send: async (path, body, signal) => {
        const started = Date.now();
        const record = (fields: object) => appendFileSync(trace, JSON.stringify({ phase, path, started, ...fields }) + "\n");
        record({ request: body });
        const response = await network(`https://api.openai.com/v1/responses${path}`, {
          method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify(body), signal, redirect: "error",
        });
        record({ status: response.status, elapsedMs: Date.now() - started, response: await response.clone().text() });
        return response;
      },
    });
    expect(turn.conversationId).toBeTruthy();
    console.log(JSON.stringify({ conversationId: turn.conversationId, error: turn.assistantMessage.errorCode, tools: turn.assistantMessage.toolCalls,
      artifactId: turn.savedArtifactId, ledger }));
  } finally {
    process.off("SIGINT", stop);
  }
}, 120_000);
