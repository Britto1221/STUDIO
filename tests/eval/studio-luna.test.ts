import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Content } from "@google/genai";
import { createHash } from "node:crypto";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { z } from "zod";
import { POST } from "@/app/api/chat/route";
import { createConversation, saveArtifact } from "@/features/chat/store";
import { renderModelViews } from "@/lib/geometry/software-render";
import type { ChatTurnResponse } from "@/lib/chat/schema";
import { ConstructionPlan, Programs } from "@/lib/vision/construction-schema";
import { SpatialProgram } from "@/lib/vision/spatial-program";
import { startMockSupabase, TEST_USERS } from "../mock-supabase/server.mjs";

const auth = vi.hoisted(() => ({ database: null as SupabaseClient | null, id: "" }));
vi.mock("@/lib/supabase/server", () => ({
  currentUser: async () => ({ id: auth.id }),
  supabaseServer: async () => auth.database,
}));

const model = "gpt-6-luna";
const outputLimit = 8192;
// Rates are in USD nanounits per token and include the maximum cache-write price
// and the 10% regional premium. Leave a margin below the 272K long-context cutoff.
const shortInput = 270_000;
const costRates = (tokens: number) => tokens <= shortInput ? { inputRate: 138, outputRate: 550 } : { inputRate: 275, outputRate: 825 };
const ceiling = 490_000_000; // $0.49.
const maximumInput = 1_050_000;

// Gemini strips JSON Schema size limits to stay within its schema complexity limits.
// Luna can use the original constraints for the three large structured arguments.
const fullSchemas = new Map(Object.entries({
  create_architectural_program: z.object({ plan: ConstructionPlan }),
  create_spatial_program: z.object({ program: SpatialProgram }),
  create_reusable_assembly: z.object({ definition: Programs.shape.definitions.element }),
}).map(([name, schema]) => [name, z.toJSONSchema(schema, { io: "input" })]));

type Usage = { input_tokens: number; output_tokens: number; output_tokens_details?: { reasoning_tokens?: number } };
type ResultItem = {
  type: string; name?: string; call_id?: string; arguments?: string; content?: { type: string; text?: string }[];
};
type GoogleRequest = {
  contents: Content[];
  systemInstruction: Content;
  tools?: { functionDeclarations?: { name: string; description?: string; parametersJsonSchema?: object }[] }[];
};

const briefs: [string, string][] = [
  ["school", "I have no concept for a primary school on a 60 m by 42 m corner site. It needs four classrooms, a library, office, accessible toilet and outdoor teaching space. Give me two different concepts with trade-offs. Wait before building."],
  ["residential", "Create an editable two-storey courtyard home for a three-generation family on a 14 by 22 metre plot. Include a downstairs accessible bedroom, compact wet core, and two upstairs bedrooms."],
  ["stadium", "Build an editable local football stadium concept with two spectator stands, a pitch, accessible viewing, two entrances, and a simple concourse. Work at concept scale."],
  ["cinema", "Create an editable neighbourhood cinema with two small auditoriums, a lobby, concessions, toilets and a staff service route on a long, narrow site."],
  ["hospital", "Create an editable concept for a small rural day hospital with reception, four exam rooms, a minor procedures room, recovery, and separate staff circulation."],
  ["airport", "Create an editable single-level regional airport terminal concept with public check-in, a security transition, two boarding gates, separate arrivals and baggage reclaim."],
  ["skyscraper", "Build an editable six-storey tower study with a gradual shift in floor plates, a vertical service core, a ground-floor lobby and a distinct shaded façade."],
  ["organic", "Create an editable riverside cultural centre with a curved gathering hall, a quieter studio wing, a gallery, and an irregular continuous canopy."],
  ["museum", "Create a small editable ceramics museum with two galleries, a workshop, a service route, controlled entrances and a sheltered courtyard."],
  ["library", "Build an editable library on an L-shaped infill site. Separate a lively children’s area, two quiet rooms and a community meeting room. Connect the rooms to a single clear public route."],
  ["historical", "Build an original editable historical-style garden pavilion with a raised plinth, a shaded arcade, a domed central chamber and entrances from two sides."],
  ["mosque", "Create an original editable neighbourhood mosque with a prayer hall, forecourt, accessible entrance, ablution area and one adapted reusable monument component. Do not reproduce an existing building."],
  ["mixed-use", "Build an editable courtyard block with three street-front shops, two independent upstairs homes, and a service route that stays apart from residential access."],
  ["hybrid", "Create an editable public seed library and bicycle repair co-op sharing a sheltered courtyard. Keep noisy workshop activity separate from storage, advice and reading areas."],
  ["custom-component", "Create an editable lakeside waiting pavilion with a folded reed-inspired shade module. If no existing component fits, create a reusable custom assembly and repeat it around the waiting area."],
];
const cinemaCorrection = "Inspect this cinema model and capture an exterior and interior view. Add a public entrance to the existing lobby wall without replacing the building. Save the edited model and report what remains missing from the brief.";

function openAiInput(contents: Content[]) {
  return contents.flatMap((content) => {
    const items: object[] = [];
    for (const part of content.parts ?? []) {
      if (part.functionCall) {
        const call = part.functionCall;
        items.push({ type: "function_call", name: call.name, call_id: call.id, arguments: JSON.stringify(call.args ?? {}) });
      } else if (part.functionResponse) {
        const response = part.functionResponse;
        items.push({ type: "function_call_output", call_id: response.id, output: JSON.stringify(response.response ?? {}) });
      } else if (part.inlineData?.data) {
        items.push({ role: "user", content: [{ type: "input_image", image_url: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`, detail: "low" }] });
      } else if (part.text) {
        items.push({ role: content.role === "model" ? "assistant" : "user", content: part.text });
      }
    }
    return items;
  });
}

it.skipIf(process.env.STUDIO_LUNA_LIVE !== "1")("evaluates live Luna in Studio's chat route against an isolated Supabase database", async () => {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("A configured OpenAI credential is required.");
  const dir = join(process.cwd(), "test-results", "studio-luna-live");
  await mkdir(dir, { recursive: true });
  const journal = join(dir, "budget.json");
  let spending = 0;
  let calls = 0;
  const persist = () => writeFile(journal, JSON.stringify({ version: 3, spending, calls, ceiling }, null, 2));
  try {
    const prior = JSON.parse(await readFile(journal, "utf8"));
    if (!Number.isSafeInteger(prior.spending) || prior.spending < 0 || !Number.isSafeInteger(prior.calls)) throw new Error("Invalid Luna budget journal.");
    ({ spending, calls } = prior);
    if (prior.version !== 3) {
      if (prior.version !== 2) throw new Error("Unsupported Luna budget journal version.");
      // Keep all unmeasured reservations at their earlier value. Reprice measured
      // short-context responses using the higher cache-write and regional rates.
      const oldRequests = (await readFile(join(dir, "requests.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line));
      for (const item of oldRequests) {
        if (item.model === model && Number.isSafeInteger(item.inputTokens) && item.inputTokens > 0 && item.inputTokens <= shortInput
          && Number.isSafeInteger(item.outputTokens) && item.outputTokens >= 0 && item.outputTokens <= outputLimit) {
          const { inputRate, outputRate } = costRates(item.inputTokens);
          spending -= item.inputTokens * (250 - inputRate) + item.outputTokens * (750 - outputRate);
        }
      }
      if (spending < 0) throw new Error("Luna budget reconciliation returned a negative balance.");
      await persist();
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    await writeFile(journal, JSON.stringify({ version: 3, spending, calls, ceiling }), { flag: "wx" });
  }
  const reserve = async (cost: number) => {
    if (spending + cost >= ceiling) return false;
    spending += cost;
    await persist();
    return true;
  };
  const sdkFetch = globalThis.fetch;
  const mock = await startMockSupabase({ port: 0, host: "127.0.0.1", log: false });
  const database = createClient(mock.url, "mock-key", { auth: { persistSession: false, autoRefreshToken: false } });
  const login = await database.auth.signInWithPassword({ email: TEST_USERS[0].email, password: TEST_USERS[0].password });
  expect(login.error).toBeNull();
  auth.id = login.data.user!.id;
  auth.database = database;
  expect((await database.from("profiles").update({ ai_enabled: true, ai_consent_at: new Date().toISOString() }).eq("id", auth.id)).error).toBeNull();
  const settings = {
    NEXT_PUBLIC_SUPABASE_URL: mock.url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "mock-key-for-local-evaluation",
    GEMINI_API_KEY: "local-evaluation-route-adapter", GEMINI_MODEL: model, STUDIO_SYNTHETIC_E2E: "0",
    AI_DAILY_REQUEST_LIMIT: "120", AI_SESSION_REQUEST_LIMIT: "20", AI_TIMEOUT_MS: "55000",
  };
  for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
  let caseId = "", budgetStopped = false, providerStopped = false;
  const api = async (path: string, body: object, signal?: AbortSignal | null) => {
    const result = await sdkFetch(`https://api.openai.com/v1/responses${path}`, {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body), signal, redirect: "error",
    });
    if (!result.ok) {
      const failure = await result.json().catch(() => ({}));
      await appendFile(join(dir, "requests.jsonl"), JSON.stringify({ caseId, endpoint: path || "/", status: result.status, code: failure.error?.code, parameter: failure.error?.param }) + "\n");
    }
    return result;
  };
  const denied = (status: number) => Response.json({ error: { code: status, message: "The evaluation provider could not complete this request." } }, { status });
  vi.stubGlobal("fetch", async (request: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof request === "string" ? request : request instanceof URL ? request.href : request.url);
    if (url.origin === mock.url) return sdkFetch(request, init);
    if (url.hostname !== "generativelanguage.googleapis.com" || !url.pathname.endsWith(":generateContent")) throw new Error("Unexpected evaluation network destination.");
    if (providerStopped || budgetStopped) return denied(429);
    const body = JSON.parse(String(init?.body)) as GoogleRequest;
    const input = {
      model, instructions: body.systemInstruction.parts?.map(({ text }) => text).filter(Boolean).join("\n"),
      input: openAiInput(body.contents),
      tools: (body.tools ?? []).flatMap((tool) => (tool.functionDeclarations ?? []).map((declaration) => ({
        type: "function", name: declaration.name, description: declaration.description,
        parameters: fullSchemas.get(declaration.name) ?? declaration.parametersJsonSchema, strict: false,
      }))),
    };
    const start = performance.now();
    const counted = await api("/input_tokens", input, init?.signal);
    if (!counted.ok) { providerStopped = true; return denied(400); }
    const { input_tokens: tokensIn } = await counted.json();
    if (!Number.isSafeInteger(tokensIn) || tokensIn < 0 || tokensIn > maximumInput) { providerStopped = true; return denied(400); }
    const { inputRate, outputRate } = costRates(tokensIn);
    if (!await reserve(tokensIn * inputRate + outputLimit * outputRate)) { budgetStopped = true; return denied(429); }
    calls++;
    await persist();
    const result = await api("", { ...input, reasoning: { effort: "low" }, store: false, service_tier: "default", max_output_tokens: outputLimit }, init?.signal);
    if (!result.ok) { providerStopped = true; return denied(result.status); }
    const response = await result.json() as { model: string; status: string; usage: Usage; output: ResultItem[] };
    const callsMade = response.output.filter((item) => item.type === "function_call");
    const usage = response.usage;
    const thinking = usage.output_tokens_details?.reasoning_tokens ?? 0;
    const trace = { caseId, model: response.model, status: response.status, milliseconds: Math.round(performance.now() - start),
      inputTokens: usage.input_tokens, outputTokens: usage.output_tokens, thinkingTokens: thinking, tools: callsMade.map(({ name }) => name) };
    await appendFile(join(dir, "requests.jsonl"), JSON.stringify(trace) + "\n");
    expect(usage.input_tokens).toBeLessThanOrEqual(tokensIn);
    expect(usage.output_tokens).toBeLessThanOrEqual(outputLimit);
    spending -= (tokensIn - usage.input_tokens) * inputRate + (outputLimit - usage.output_tokens) * outputRate;
    await persist();
    return Response.json({
      candidates: [{ content: { role: "model", parts: [
        ...response.output.flatMap((item) => (item.content ?? []).filter(({ type }) => type === "output_text").map(({ text }) => ({ text }))),
        ...callsMade.map((item) => ({ functionCall: { id: item.call_id, name: item.name, args: JSON.parse(item.arguments ?? "{}") } })),
      ] }, finishReason: response.status === "completed" ? "STOP" : "MAX_TOKENS" }],
      usageMetadata: { promptTokenCount: usage.input_tokens, candidatesTokenCount: usage.output_tokens - thinking, thoughtsTokenCount: thinking },
    });
  });
  try {
    const already = new Set((await readFile(join(dir, "cases.jsonl"), "utf8").catch(() => "")).split("\n").filter(Boolean)
      .map((line) => JSON.parse(line)).filter((entry) => !entry.providerStopped && !entry.budgetStopped).map((entry) => entry.id));
    const selected = process.env.STUDIO_LUNA_CASE?.split(",");
    const cases = selected
      ? selected.map((id) => {
          if (id === "cinema-correction") return [id, cinemaCorrection] as const;
          const brief = briefs.find(([candidate]) => candidate === id);
          if (!brief) throw new Error(`Unknown evaluation case: ${id}`);
          return brief;
        })
      : briefs.filter(([id]) => !already.has(id));
    for (const [id, prompt] of cases) {
      if (providerStopped || budgetStopped) break;
      caseId = id;
      const turns = [prompt, ...(id === "school" ? [
        "Develop the first concept. Create and compile the editable school with its spatial program and reusable components. Inspect the geometry and return the model.",
        "Continue developing the selected concept. If you saved a model, inspect it, capture an exterior and an interior view, and make one scoped correction without replacing it. If the model is missing, address the last tool feedback and save the editable design.",
      ] : []), ...(id === "custom-component" ? [
        "Start a separate concept for a nearby smaller weather shelter and reuse the custom shade assembly from the pavilion.",
      ] : [])];
      let conversationId: string | undefined;
      if (id === "cinema-correction") {
        const payload = JSON.parse(await readFile(join(dir, "cinema-1-artifact.json"), "utf8"));
        const title = payload.source.constructionPlan.title;
        const conversation = await createConversation(database, { title });
        if (!conversation) throw new Error("Could not reopen the evaluation conversation.");
        conversationId = conversation.id;
        const model = await saveArtifact(database, { kind: "3d_model", conversationId, title, payload });
        if (!model) throw new Error("Could not reopen the live-generated cinema.");
      }
      const history: { role: "user" | "assistant"; content: string }[] = [];
      const snapshots: { error?: string | null; text: string; tools: unknown; artifactId?: string | null }[] = [];
      for (const [index, message] of turns.entries()) {
        if (providerStopped || budgetStopped) break;
        // The reuse case deliberately starts a new chat under the same owner.
        if (id === "custom-component" && index === 1) { conversationId = undefined; history.length = 0; }
        const res = await POST(new Request("http://127.0.0.1/api/chat", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ conversationId, message, history }),
        }));
        expect(res.status).toBe(200);
        const turn = await res.json() as ChatTurnResponse;
        conversationId = turn.conversationId;
        history.push({ role: "user", content: message }, { role: "assistant", content: turn.assistantMessage.content });
        snapshots.push({ error: turn.assistantMessage.errorCode, text: turn.assistantMessage.content, tools: turn.assistantMessage.toolCalls, artifactId: turn.savedArtifactId });
        const geometry = turn.assistantMessage.blocks.find((block) => block.type === "artifact_3d")?.geometry;
        if (geometry && turn.savedArtifactId) {
          const saved = await database.from("artifacts").select("payload").eq("id", turn.savedArtifactId).single();
          expect(saved.error).toBeNull();
          if (!saved.data) throw new Error(`Model artifact ${turn.savedArtifactId} could not be reopened.`);
          await writeFile(join(dir, `${id}-${index + 1}-artifact.json`), JSON.stringify(saved.data.payload, null, 2));
          const views = renderModelViews(geometry, ["perspective", "front", "top", "interior"]);
          for (const view of views) await writeFile(join(dir, `${id}-${index + 1}-${view.view}.png`), Buffer.from(view.pngBase64, "base64"));
        }
      }
      const checkpoint = { id, promptDigest: createHash("sha256").update(prompt).digest("hex"), turns: snapshots, providerStopped, budgetStopped };
      await appendFile(join(dir, "cases.jsonl"), JSON.stringify(checkpoint) + "\n");
      console.log(JSON.stringify({ id, turns: snapshots.length, artifacts: snapshots.filter(({ artifactId }) => artifactId).length, errors: snapshots.map(({ error }) => error).filter(Boolean), spending, providerStopped, budgetStopped }));
    }
    expect(calls).toBeGreaterThan(0);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await mock.close();
  }
}, 20 * 60_000);
