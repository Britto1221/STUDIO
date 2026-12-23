import { join } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { POST } from "@/app/api/chat/route";
import { createConversation, getConversationWithMessages } from "@/features/chat/store";
import { ChatTurnResponse, type ChatAttachment } from "@/lib/chat/schema";
import { vi } from "vitest";
import { startMockSupabase, TEST_USERS } from "../../mock-supabase/server.mjs";
import { LUNA_SINGLE, openLunaSingleAdapter, openStudioComparisonArm, STUDIO_COMPARISON, type StudioComparisonArm } from "./luna-single-adapter";

export async function runLunaStudioTurn(options: {
  directory: string;
  message: string;
  attachments?: ChatAttachment[];
  send: Parameters<typeof openLunaSingleAdapter>[1];
  setAuth: (database: SupabaseClient, userId: string) => void;
  ceiling?: number;
  execution?: Parameters<typeof openLunaSingleAdapter>[3];
  comparison?: { arm: StudioComparisonArm; phase: string };
  signal?: AbortSignal;
}) {
  const comparison = options.comparison;
  const model = comparison ? STUDIO_COMPARISON[comparison.arm].model : LUNA_SINGLE.model;
  const ledger = comparison ? openStudioComparisonArm(options.directory, options.send, comparison.arm, comparison.phase)
    : openLunaSingleAdapter(options.directory, options.send, options.ceiling, options.execution);
  let mock: Awaited<ReturnType<typeof startMockSupabase>> | undefined;
  try {
    options.signal?.throwIfAborted();
    mock = await startMockSupabase({ port: 0, host: "127.0.0.1", log: false, dataDir: join(options.directory, "studio-db") });
    const url = mock.url;
    const network = globalThis.fetch;
    const database = createClient(url, "local-single-evaluation", { auth: { persistSession: false, autoRefreshToken: false } });
    const auth = await database.auth.signInWithPassword({ email: TEST_USERS[0].email, password: TEST_USERS[0].password });
    if (auth.error || !auth.data.user) throw new Error(`Could not sign in to the local Studio evaluation database: ${auth.error?.message ?? "the test user is missing"}.`);
    options.setAuth(database, auth.data.user.id);
    const profile = await database.from("profiles").update({ ai_enabled: true, ai_consent_at: new Date().toISOString() }).eq("id", auth.data.user.id);
    if (profile.error) throw new Error("Could not enable the local evaluation profile.");
    const conversations = await database.from("conversations").select("id").limit(2);
    if (conversations.error || conversations.data.length > 1) throw new Error("The single evaluation must use exactly one saved conversation.");
    const id = conversations.data[0]?.id ?? (await createConversation(database, { title: "Independent Studio library evaluation" }))?.id;
    if (!id) throw new Error("Could not save the local evaluation conversation.");
    const saved = await getConversationWithMessages(database, id);
    if (!saved.conversation) throw new Error("Could not reload the evaluation conversation.");

    for (const [key, value] of Object.entries({ NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "local-single-evaluation",
      GEMINI_API_KEY: "local-adapter-only", GEMINI_MODEL: model, STUDIO_SYNTHETIC_E2E: "0",
      AI_TIMEOUT_MS: "55000" })) vi.stubEnv(key, value);
    vi.stubGlobal("fetch", async (request: RequestInfo | URL, init?: RequestInit) => {
      const endpoint = new URL(typeof request === "string" ? request : request instanceof URL ? request.href : request.url);
      if (endpoint.origin === url) return network(request, init);
      if (endpoint.origin !== "https://generativelanguage.googleapis.com" || !endpoint.pathname.endsWith(":generateContent")) {
        throw new Error("Unexpected network destination in the single Studio evaluation.");
      }
      return ledger.generate(JSON.parse(String(init?.body)), init?.signal);
    });
    const history = saved.messages.filter(({ role }) => role === "user" || role === "assistant").slice(-6)
      .map(({ role, content }) => ({ role, content: content.slice(0, 1000) }));
    const response = await POST(new Request("http://127.0.0.1/api/chat", {
      method: "POST", headers: { "content-type": "application/json" }, signal: options.signal,
      body: JSON.stringify({ message: options.message, attachments: options.attachments, conversationId: id, history }),
    }));
    if (!response.ok) throw new Error(`The local Studio Chat turn returned ${response.status}.`);
    return { turn: ChatTurnResponse.parse(await response.json()), ledger: ledger.status() };
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    try { await mock?.close(); } finally { ledger.close(); }
  }
}
