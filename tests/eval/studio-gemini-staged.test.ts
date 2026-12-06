import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Content, FunctionDeclaration, Part } from "@google/genai";
import { createHash } from "node:crypto";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/chat/route";
import type { ChatTurnResponse } from "@/lib/chat/schema";
import { evaluateSpatialFulfillment, SpatialProgram } from "@/lib/vision/spatial-program";
import { Geometry } from "@/lib/vision/schemas";
import { renderModelViews } from "@/lib/geometry/software-render";
import { startMockSupabase, TEST_USERS } from "../mock-supabase/server.mjs";

const auth = vi.hoisted(() => ({ database: null as SupabaseClient | null, id: "" }));
vi.mock("@/lib/supabase/server", () => ({ currentUser: async () => ({ id: auth.id }), supabaseServer: async () => auth.database }));

const cases = {
  cinema: [
    "Develop an editable independent cinema for a 28 m × 38 m infill site with a public street to the south. Provide a 48-seat auditorium and a 24-seat screening room, each with a screen and stepped seating. Include an entry lobby, ticket desk, concessions, accessible toilets and a separate projection/service route. Model and furnish the actual rooms and connections, then develop and inspect the exterior.",
    "Continue the same cinema. Inspect the spatial program and geometry first. Add the missing elements identified by the inspection, preserve the existing layout, and capture exterior and interior viewpoints.",
  ],
  school: [
    "I have no concept for a community learning centre on a hot site with strong afternoon sun from the west. It needs two classrooms, a shared resource room, a reception, accessible toilets and an outdoor teaching court. Offer two climate-responsive concepts. Wait before building.",
    "Develop your first concept into an editable model. Include the rooms, doors, shaded teaching court, orientation and climate measures, classroom furnishings and actual connections. Inspect the result and capture relevant views.",
    "Continue the same learning centre, use the spatial check to identify missing requirements, make targeted corrections, and capture the finished views.",
  ],
  mosque: [
    "Develop an original neighbourhood mosque on a corner plot, with a prayer hall, sheltered arrival, separate ablution rooms, an accessible public route and a planted forecourt. Adapt Studio's real source-derived Taj Mahal dome assembly to fit the new roof. This is an original building. Discover and place the pinned source assembly, combine it with independently editable registry components, and inspect the supports, materials and interior.",
    "Inspect and refine the mosque. Verify the recorded source of the dome, its support and scale, and the ablution-to-prayer route. Preserve unrelated geometry and capture exterior and interior views.",
  ],
  assembly: [
    "Design a small editable waterside visitor and repair shelter. Include a reception, a dry repair room and an outdoor covered waiting area. Reuse a known building component and independently design a parametrically repeated device to deflect splash while admitting breezes. Create, save and place that new reusable assembly, and inspect the result.",
    "In this separate conversation in the same project, use the reusable assembly that was saved for the waterside shelter. Adapt one of its parameters to make a smaller instance for a sheltered queue at a new visitor kiosk. Build and inspect the new model, preserving the first design.",
  ],
  organic: [
    "Create an original editable estuary arts centre on a site that bends along the water. Provide a workshop and wash-up room, a sound-separated community hall, two galleries, toilets and an entry spine. Develop meaningful curved walls and an original continuous roof supported by an understandable structural rhythm. Use suitable reusable components, furnish the interior and inspect circulation and roof supports.",
    "Continue the same estuary centre. Reinspect the actual rooms, access, interior fixtures and roof supports. Correct the most consequential validated gaps and capture exterior, roof-off and interior views.",
  ],
} as const;

type RequestBody = { contents?: Content[]; systemInstruction?: Content; tools?: { functionDeclarations?: FunctionDeclaration[] }[] };
const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value ?? null));

function composition(body: RequestBody) {
  const tools = body.tools?.flatMap(({ functionDeclarations }) => functionDeclarations ?? []) ?? [];
  const parts = body.contents?.flatMap(({ parts }) => parts ?? []) ?? [];
  const initial = parts[0]?.text ? JSON.parse(parts[0].text) : {};
  const inspect = (name?: string) => /^(inspect|validate|compare|capture)_/.test(name ?? "");
  const payloadBytes = (items: Part[]) => items.reduce((sum, part) => sum + bytes(part), 0);
  return {
    systemInstruction: bytes(body.systemInstruction), architecturalKnowledge: bytes(initial.referenceKnowledge),
    conversationHistory: bytes(initial.history), confirmedFacts: bytes(initial.confirmedProjectFacts),
    toolDefinitions: bytes(tools.filter(({ name }) => !/^(create_architectural_program|create_reusable_assembly|apply_targeted_correction)$/.test(name ?? ""))),
    constructionSchema: bytes(tools.find(({ name }) => name === "create_architectural_program")),
    componentAndEditSchemas: bytes(tools.filter(({ name }) => /^(create_reusable_assembly|apply_targeted_correction)$/.test(name ?? ""))),
    constructionArguments: payloadBytes(parts.filter((part) => part.functionCall?.name === "create_architectural_program")),
    toolResults: payloadBytes(parts.filter((part) => part.functionResponse && !inspect(part.functionResponse.name))),
    inspectionResults: payloadBytes(parts.filter((part) => part.functionResponse && inspect(part.functionResponse.name))),
    attachedImages: payloadBytes(parts.filter((part) => part.inlineData)),
  };
}

it.skipIf(process.env.STUDIO_FREE_GEMINI_EVAL !== "1")("runs held-out Studio briefs with a verified free Gemini credential", async () => {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || createHash("sha256").update(key).digest("hex") !== process.env.STUDIO_FREE_GEMINI_KEY_SHA256) {
    throw new Error("Verify the runtime key's project and free billing tier before running this suite.");
  }
  const model = process.env.STUDIO_FREE_GEMINI_MODEL ?? "gemini-4-hydrogen";
  if (!["gemini-4-hydrogen", "gemini-3.5-flash-lite"].includes(model)) throw new Error("Unverified free-tier model selection.");
  const selected = process.env.STUDIO_FREE_GEMINI_BRIEF ?? "cinema";
  if (!(selected in cases)) throw new Error(`Unknown brief: ${selected}`);
  const brief = selected as keyof typeof cases;
  const dir = join(process.cwd(), "test-results", "studio-gemini-staged");
  await mkdir(dir, { recursive: true });
  const journal = join(dir, "attempts.jsonl");
  const maxAttempts = 18;
  const recorded = await readFile(journal, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return "";
    throw error;
  });
  const attempts = recorded.trim().split("\n").filter(Boolean).map((line) => JSON.parse(line) as { at: number });
  let lastRequest = attempts.at(-1)?.at ?? 0;
  let stopped = false;
  let calls = 0;
  const nativeFetch = globalThis.fetch;
  const server = await startMockSupabase({ port: 0, host: "127.0.0.1", log: false });
  try {
    const database = createClient(server.url, "mock-key", { auth: { persistSession: false, autoRefreshToken: false } });
    const login = await database.auth.signInWithPassword({ email: TEST_USERS[0].email, password: TEST_USERS[0].password });
    expect(login.error).toBeNull();
    if (!login.data.user) throw new Error("The isolated account could not sign in.");
    auth.database = database;
    auth.id = login.data.user.id;
    expect((await database.from("profiles").update({ ai_enabled: true, ai_consent_at: new Date().toISOString() }).eq("id", auth.id)).error).toBeNull();
    const project = await database.from("projects").insert({ name: `Held-out ${brief}` }).select("id").single();
    if (project.error || !project.data) throw new Error("The isolated evaluation project could not be created.");
    const settings = { NEXT_PUBLIC_SUPABASE_URL: server.url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "mock-publishable-key-for-local-tests",
      GEMINI_API_KEY: key, GEMINI_MODEL: model, STUDIO_SYNTHETIC_E2E: "0", AI_DAILY_REQUEST_LIMIT: String(maxAttempts),
      AI_SESSION_REQUEST_LIMIT: String(maxAttempts), AI_TIMEOUT_MS: "55000", AI_DAILY_COST_LIMIT_USD: "", AI_SESSION_COST_LIMIT_USD: "" };
    for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
    vi.stubGlobal("fetch", async (request: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof request === "string" ? request : request instanceof URL ? request.href : request.url);
      if (url.origin === server.url) return nativeFetch(request, init);
      if (url.origin !== "https://generativelanguage.googleapis.com" || !url.pathname.endsWith(`/models/${model}:generateContent`)) {
        throw new Error("Unexpected network destination in the free-tier evaluation.");
      }
      if (stopped || attempts.filter(({ at }) => Date.now() - at < 24 * 60 * 60_000).length >= maxAttempts) {
        stopped = true;
        return Response.json({ error: { code: 429, message: "Local free-tier evaluation allowance reached." } }, { status: 429 });
      }
      await delay(Math.max(0, lastRequest + 12_500 - Date.now()), undefined, { signal: init?.signal ?? undefined });
      lastRequest = Date.now();
      await appendFile(journal, JSON.stringify({ at: lastRequest, brief, model }) + "\n");
      attempts.push({ at: lastRequest });
      calls++;
      const body = JSON.parse(String(init?.body)) as RequestBody;
      const response = await nativeFetch(request, { ...init, redirect: "error" });
      const wire = await response.clone().json().catch(() => null);
      stopped ||= response.status === 429;
      await appendFile(join(dir, "requests.jsonl"), JSON.stringify({ brief, model, httpStatus: response.status,
        payloadBytesBySection: composition(body), usage: wire?.usageMetadata, candidates: wire?.candidates, errorCode: wire?.error?.status }) + "\n");
      return response;
    });

    let conversationId: string | undefined;
    const history: { role: "user" | "assistant"; content: string }[] = [];
    for (const [index, message] of cases[brief].entries()) {
      if (stopped) break;
      if (brief === "assembly" && index === 1) { conversationId = undefined; history.length = 0; }
      const response = await POST(new Request("http://127.0.0.1/api/chat", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ conversationId, projectId: project.data.id, message, history }) }));
      expect(response.status).toBe(200);
      const turn = await response.json() as ChatTurnResponse;
      conversationId = turn.conversationId;
      history.push({ role: "user", content: message }, { role: "assistant", content: turn.assistantMessage.content });
      await appendFile(join(dir, "turns.jsonl"), JSON.stringify({ brief, index, message, artifactId: turn.savedArtifactId,
        response: turn.assistantMessage.content, tools: turn.assistantMessage.toolCalls, errorCode: turn.assistantMessage.errorCode }) + "\n");
      if (!turn.savedArtifactId) continue;
      const artifact = await database.from("artifacts").select("payload").eq("id", turn.savedArtifactId).single();
      if (artifact.error || !artifact.data) throw new Error("The saved artifact could not be reopened under the evaluation account.");
      const payload = artifact.data.payload;
      const geometry = Geometry.safeParse(payload.geometry);
      const program = SpatialProgram.safeParse(payload.source?.spatialProgram ?? payload.architecturalDraft?.spatialProgram);
      await writeFile(join(dir, `${brief}-${index + 1}.json`), JSON.stringify({ payload,
        ...(geometry.success && program.success ? { requirements: evaluateSpatialFulfillment(program.data, geometry.data) } : {}) }, null, 2));
      if (geometry.success) for (const image of renderModelViews(geometry.data, ["perspective", "top", "front", "interior"])) {
        await writeFile(join(dir, `${brief}-${index + 1}-${image.view}.png`), Buffer.from(image.pngBase64, "base64"));
      }
    }
    expect(calls).toBeGreaterThan(0);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await server.close();
  }
}, 8 * 60_000);
