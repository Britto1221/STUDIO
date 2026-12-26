/**
 * Phase 4.1 browser-integration harness.
 * Runs the REAL Studio Next.js production build and the REAL /api/agent/coordinator
 * route. Supabase is the local mock server (real migrations on PGlite). External AI
 * providers are intercepted in-process with deterministic mocks so zero paid calls
 * can be made. Any other external fetch is blocked.
 */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import next from "next";
import { startMockSupabase } from "../mock-supabase/server.mjs";

const host = "127.0.0.1";
const port = Number(process.env.E2E_PORT ?? "48330");
const mockPort = Number(process.env.E2E_MOCK_PORT ?? "48329");
const origin = `http://${host}:${port}`;
const mockOrigin = `http://${host}:${mockPort}`;
const ROOT = process.cwd();
const LOG_DIR = `${ROOT}/test-results/phase-4-1`;
const CALL_LOG = `${LOG_DIR}/mock-provider-calls.jsonl`;
const BUILD_MARKER = ".next/PHASE41_BUILD";
const BUILD_MARK = "phase41-agent-e2e-v5";
mkdirSync(LOG_DIR, { recursive: true });
writeFileSync(CALL_LOG, "");

const sharedEnv = {
  NEXT_PUBLIC_SUPABASE_URL: mockOrigin,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "mock-publishable-key-for-local-tests",
  NEXT_PUBLIC_APP_URL: origin,
  E2E_EMAIL: "studio@example.test",
  E2E_PASSWORD: "studio-k-test-pass",
  NEXT_TELEMETRY_DISABLED: "1",
};
const runtimeEnv = {
  ...sharedEnv,
  NODE_ENV: "production",
  STUDIO_SYNTHETIC_E2E: "",
  GEMINI_API_KEY: "phase41-mock-gemini-key",
  GEMINI_MODEL: "gemini-4-hydrogen",
  STUDIO_VISION_PROVIDER: "openai",
  OPENAI_API_KEY: "phase41-mock-openai-key",
  OPENAI_VISION_MODEL: "gpt-4o-mini",
  OPENAI_VISION_INPUT_USD_PER_MILLION: "2.5",
  OPENAI_VISION_OUTPUT_USD_PER_MILLION: "10",
  STUDIO_DESIGN_RECORD_HMAC_KEY: "phase41-e2e-hmac-key-0123456789abcdef",
};
Object.assign(process.env, runtimeEnv);

// ------------------------------------------------------------------ deterministic provider mocks
const SCENARIOS = new Set(["complete", "clarify", "approval", "reject", "error", "progress"]);
let state = newState("complete");
function newState(scenario) {
  return {
    scenario,
    counts: { understand: 0, design: 0, critique: 0 },
    calls: [],
    blockedExternal: [],
  };
}
const now = () => new Date().toISOString();
function logCall(entry) {
  state.calls.push(entry);
  appendFileSync(CALL_LOG, JSON.stringify({ at: now(), scenario: state.scenario, ...entry }) + "\n");
}

const mockProgram = {
  typology: "residence",
  intent: "Compact single-storey courtyard home with clear day/night zoning.",
  siteContext: "Known 10 m by 8 m plot used for Phase 4.1 verification.",
  spaces: [
    { id: "living", name: "Living Room", category: "arrival", zone: "public", level: 0, targetAreaM2: 32, daylight: "high", acoustics: "open", entry: true, adjacentTo: ["bedroom_1"] },
    { id: "bedroom_1", name: "Bedroom 1", category: "program", zone: "restricted", level: 0, targetAreaM2: 18, daylight: "filtered", acoustics: "isolated", adjacentTo: ["living"] },
  ],
  circulation: { primarySpine: "Direct threshold through living hall", verticalCores: [], entrances: ["South street entry"] },
  hierarchy: {
    level1Site: "10 m by 8 m plot", level2Massing: "Single-storey bar", level3Structure: "Load-bearing masonry walls",
    level4Envelope: "Deep recessed openings", level5Detailing: "Limewash plaster finish",
  },
};
const mockPlan = {
  title: "Phase 4.1 Verification House",
  references: [{ source: 0, role: "geometry", side: null, note: "Mock elevation drives the geometry." }],
  strategy: {
    typology: "residence", composition: "courtyard", primary: "Main Wing",
    assemblies: [{ name: "Main Wing", role: "primary-mass", method: "perimeter-walls" }],
  },
  design: {
    intent: "Compact single-storey residence.", confirmed: [], missing: [],
    styles: ["contemporary"], principles: ["proportion"], roofStrategy: "Flat parapet roof.", materialStrategy: "Limewash plaster walls.",
  },
  levels: [{
    name: "Ground Floor", height: 3.2,
    perimeter: [
      { at: [0, 0], thickness: 0.25, openings: [{ kind: "door", offset: 4.5, width: 1.2, height: 2.2, sill: 0 }] },
      { at: [10, 0], thickness: 0.25, openings: [{ kind: "window", offset: 3, width: 2, height: 1.4, sill: 0.9 }] },
      { at: [10, 8], thickness: 0.25 },
      { at: [0, 8], thickness: 0.25 },
    ],
    slabThickness: 0.25,
  }],
  roof: { kind: "flat", pitchDeg: 0 },
  materials: { floor: "#d8d2c6", walls: "#ebe6dc", ceiling: "#f4f1ea", roof: "#4c535c" },
  assumptions: ["Plot orientation assumed north-up pending survey."],
};

function understandPayload() {
  return {
    observations: [
      { sourceRefId: "ref-1", view: "elevation", label: "Overall elevation width (mock drawing)", value: "10.0", unit: "m", confidence: "high", competingReadings: [] },
    ],
    assumptions: [{ statement: "North is assumed upward pending a survey.", basis: "typology_norm", confidence: "low", impact: "Orientation only." }],
    questions: state.scenario === "clarify"
      ? [{ question: "What are the plot width and depth?", reason: "Design cannot begin without site dimensions.", blocksDesign: true }]
      : [],
    summary: "Mock drawing interpreted as a 10 m by 8 m single-storey building.",
  };
}

function designPayload() {
  return {
    conceptTitle: "Phase 4.1 Courtyard Study",
    conceptExplanation: "A compact single-storey bar around a small courtyard. No structural, code, energy, daylight or ventilation performance is claimed.",
    spatialProgramArgs: { program: mockProgram },
    constructionPlanArgs: { plan: mockPlan },
    decisions: [{
      title: "Single-storey courtyard organisation",
      explanation: "Group living and sleeping spaces around a small court using the known 10 m by 8 m plot.",
      affectedElementIds: [],
      evidenceSummary: "Derived from the user brief and mock drawing observation.",
    }],
  };
}

function critiquePayload() {
  const n = state.counts.critique;
  if ((state.scenario === "approval" || state.scenario === "reject") && n === 1) {
    return {
      summary: "Removing the south wall would open the living space to the court.",
      findings: [{
        kind: "design_weakness", category: "circulation", severity: "issue",
        message: "Wall level-1-wall-1 closes the living space from the south approach.", elementIds: ["level-1-wall-1"],
      }],
      performanceClaims: [],
      proposal: {
        toolName: "apply_architectural_operation",
        args: { operation: { kind: "remove_wall", wallId: "level-1-wall-1" }, rationale: "Open the south living space to the courtyard." },
        rationale: "Open the south living space to the courtyard.",
        expectedOutcome: "South wall level-1-wall-1 is removed.",
        findingIndices: [0],
      },
    };
  }
  return { summary: "No further targeted corrections needed (mock critique).", findings: [], performanceClaims: [] };
}

function geminiResponse(payload) {
  return {
    candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(payload) }] }, finishReason: "STOP", index: 0 }],
    usageMetadata: { promptTokenCount: 2000, candidatesTokenCount: 400, thoughtsTokenCount: 100, totalTokenCount: 2500 },
    modelVersion: "gemini-4-hydrogen",
    responseId: "phase41-mock-gemini",
  };
}
function openAiResponse(payload) {
  return {
    id: "resp_phase41_mock",
    status: "completed",
    output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(payload) }] }],
    usage: { input_tokens: 1500, output_tokens: 260, output_tokens_details: { reasoning_tokens: 40 } },
  };
}
const jsonResponse = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const originalFetch = globalThis.fetch.bind(globalThis);

async function readRequestBody(input, init) {
  if (init?.body && typeof init.body === "string") return init.body;
  if (input instanceof Request) return await input.clone().text();
  return "";
}

async function patchedFetch(input, init) {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  let parsed;
  try { parsed = new URL(url); } catch { return originalFetch(input, init); }
  if (parsed.hostname === "generativelanguage.googleapis.com") {
    const bodyText = await readRequestBody(input, init);
    let body = {};
    try { body = JSON.parse(bodyText); } catch {}
    const system = body.systemInstruction?.parts?.map((p) => p.text ?? "").join(" ") ?? "";
    const serialized = JSON.stringify(body);
    const model = /\/models\/([^:]+):/.exec(parsed.pathname)?.[1] ?? "unknown";
    let stage = "design";
    if (/architectural critic/i.test(system)) stage = "critique";
    else if (/architectural design coordinator/i.test(system)) stage = "design";
    else if (/visualInspection/i.test(serialized) && /critique/i.test(system)) stage = "critique";
    if (/no rendered image was inspected/i.test(serialized)) stage = "critique";
    state.counts[stage] += 1;
    logCall({ provider: "gemini", stage, model, url: `${parsed.origin}${parsed.pathname}`, authPresent: Boolean(/(?:key=)[^&]+/.test(parsed.search)), status: 200 });
    if (stage === "critique") return jsonResponse(geminiResponse(critiquePayload()));
    if (state.scenario === "error" && stage === "design") {
      state.calls[state.calls.length - 1].status = 500;
      return jsonResponse({ error: { code: 500, message: "Mock provider outage", status: "INTERNAL" } }, 500);
    }
    if (state.scenario === "progress" && stage === "design") await sleep(5500);
    return jsonResponse(geminiResponse(designPayload()));
  }
  if (parsed.hostname === "api.openai.com") {
    const bodyText = await readRequestBody(input, init);
    let body = {};
    try { body = JSON.parse(bodyText); } catch {}
    const headers = init?.headers ?? (input instanceof Request ? input.headers : undefined);
    const auth = headers ? new Headers(headers).get("authorization") : null;
    state.counts.understand += 1;
    logCall({ provider: "openai", stage: "understand", model: body.model ?? "unknown", url: `${parsed.origin}${parsed.pathname}`, authPresent: Boolean(auth), status: 200 });
    return jsonResponse(openAiResponse(understandPayload()));
  }
  if (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") return originalFetch(input, init);
  state.blockedExternal.push({ url: `${parsed.origin}${parsed.pathname}`, at: now() });
  logCall({ provider: "blocked", stage: "external", model: "", url: `${parsed.origin}${parsed.pathname}`, status: 599 });
  throw new Error(`Blocked external request during Phase 4.1 mocked verification: ${parsed.hostname}`);
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return {}; }
}

let handler = (_request, response) => response.writeHead(503).end("Starting Phase 4.1 agent E2E server");
const server = createServer((request, response) => handler(request, response));
server.listen(port, host);
await once(server, "listening");

let mock;
let app;
try {
  mock = await startMockSupabase({ port: mockPort, host, log: false });
  const needsBuild = !existsSync(`${ROOT}/${BUILD_MARKER}`) || readFileSync(`${ROOT}/${BUILD_MARKER}`, "utf8").trim() !== BUILD_MARK;
  if (needsBuild) {
    console.log("Phase 4.1 agent E2E: building production Studio app...");
    const buildEnv = { ...process.env, ...sharedEnv, NODE_ENV: "production", STUDIO_SYNTHETIC_E2E: "", GEMINI_API_KEY: "", OPENAI_API_KEY: "", STUDIO_DESIGN_RECORD_HMAC_KEY: "" };
    const build = spawn(process.execPath, [createRequire(import.meta.url).resolve("next/dist/bin/next"), "build", "--webpack"], { stdio: "inherit", windowsHide: true, env: buildEnv });
    const [code] = await once(build, "exit");
    if (code !== 0) throw new Error(`Phase 4.1 Next build failed (exit ${code}).`);
    writeFileSync(`${ROOT}/${BUILD_MARKER}`, BUILD_MARK);
  }

  // Install the provider mock before and after Next prepares (Next may wrap global fetch).
  globalThis.fetch = patchedFetch;
  app = next({ dev: false, hostname: host, port });
  await app.prepare();
  globalThis.fetch = patchedFetch;

  const nextHandler = app.getRequestHandler();
  handler = async (request, response) => {
    const url = new URL(request.url, origin);
    if (url.pathname === "/__phase41/control" && request.method === "POST") {
      const body = await readJson(request);
      if (typeof body.scenario !== "string" || !SCENARIOS.has(body.scenario)) {
        response.writeHead(400, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ error: "unknown scenario" }));
        return;
      }
      state = newState(body.scenario);
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ ok: true, scenario: state.scenario }));
      return;
    }
    if (url.pathname === "/__phase41/state" && request.method === "GET") {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(state));
      return;
    }
    return nextHandler(request, response);
  };

  const ready = await fetch(`${origin}/login`, { redirect: "error", signal: AbortSignal.timeout(8000) });
  const csp = ready.headers.get("content-security-policy") ?? "";
  if (!ready.ok || !csp.includes(mockOrigin)) throw new Error("Phase 4.1 agent E2E server readiness failed.");
  process.on("SIGINT", () => server.close());
  process.on("SIGTERM", () => server.close());
  console.log("Phase 4.1 agent E2E server ready");
  await once(server, "close");
} finally {
  server.close();
  server.closeAllConnections();
  await app?.close();
  await mock?.close();
}
