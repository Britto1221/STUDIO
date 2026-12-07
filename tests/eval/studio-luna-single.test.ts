import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { runLunaStudioTurn } from "./support/luna-single-workflow";

const auth = vi.hoisted(() => ({ database: null as SupabaseClient | null, id: "" }));
vi.mock("@/lib/supabase/server", () => ({ currentUser: async () => ({ id: auth.id }), supabaseServer: async () => auth.database }));

it.skipIf(process.env.STUDIO_LUNA_SINGLE_LIVE !== "1")("runs one authorised turn of the independent Studio library evaluation", async () => {
  const key = process.env.OPENAI_API_KEY;
  const message = process.env.STUDIO_LUNA_SINGLE_MESSAGE?.trim();
  if (process.env.STUDIO_LUNA_SINGLE_APPROVED_USD !== "0.45" || !key || !message) {
    throw new Error("This live evaluation requires explicit authorisation, a configured credential and the next user message.");
  }
  const network = globalThis.fetch;
  const controller = new AbortController();
  const stop = () => controller.abort(new Error("The evaluation was interrupted."));
  process.once("SIGINT", stop);
  try {
    const { turn, ledger } = await runLunaStudioTurn({ directory: join(process.cwd(), "test-results", "studio-luna-single"),
      message, signal: controller.signal,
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
