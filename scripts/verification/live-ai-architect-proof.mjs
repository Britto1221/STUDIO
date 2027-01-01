import { existsSync, readFileSync } from "node:fs";

function loadEnvKey(name) {
  if (process.env[name]?.trim()) return process.env[name].trim();
  if (!existsSync(".env.local")) return undefined;
  const lines = readFileSync(".env.local", "utf8").split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(new RegExp(`^${name}=(.*)$`));
    if (m) return m[1].trim().replace(/^["']|["']$/g, "");
  }
  return undefined;
}

const apiKey = loadEnvKey("OPENROUTER_API_KEY");
if (!apiKey) {
  console.error(JSON.stringify({ status: "BLOCKED", reason: "OPENROUTER_API_KEY is not configured." }));
  process.exit(1);
}

const MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free";
const BRIEF =
  "Design a three-bedroom courtyard residence on a 12m × 18m site. Include living, dining, kitchen, three bedrooms, bathrooms, natural ventilation, and a private courtyard.";

const t0 = performance.now();
const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer": "http://localhost:3000",
    "X-Title": "Studio Live AI Architect Proof",
  },
  body: JSON.stringify({
    model: MODEL,
    stream: false,
    max_tokens: 1600,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content:
          'You are Studio\'s Architectural Design Intelligence. Return ONLY a single valid JSON object matching: {"title":"string","arrangement":"courtyard|linear|clustered|central_corridor|double_loaded_corridor|open_plan|atrium|radial","stairType":"straight|dog_legged|u_shaped|l_shaped","rationale":"string","assumptions":["string"],"rooms":[{"name":"string","roomType":"living|dining|kitchen|bedroom|bathroom|courtyard","floor":0,"privacy":"public|semi-private|private|service","daylightRequired":true,"adjacentTo":["string"]}]}',
      },
      { role: "user", content: BRIEF },
    ],
  }),
});
const latencyMs = Math.round(performance.now() - t0);

if (!res.ok) {
  const errBody = await res.text().catch(() => "");
  console.error(
    JSON.stringify({
      status: "FAILED",
      provider: "openrouter",
      model: MODEL,
      httpStatus: res.status,
      latencyMs,
      errorPreview: errBody.slice(0, 300),
    }),
  );
  process.exit(1);
}

const data = await res.json();
const raw = data?.choices?.[0]?.message?.content?.trim() ?? "";
const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();

let parsedPlan = null;
let parseError = null;
try {
  parsedPlan = JSON.parse(cleaned);
} catch (err) {
  parseError = err instanceof Error ? err.message : String(err);
}

console.log(
  JSON.stringify(
    {
      status: parsedPlan ? "PASS" : "PARSE_ERROR",
      decisionSource: parsedPlan ? "ai" : "invalid-ai-output",
      provider: "openrouter",
      model: data?.model ?? MODEL,
      httpStatus: res.status,
      latencyMs,
      finishReason: data?.choices?.[0]?.finish_reason ?? null,
      usage: data?.usage ?? null,
      parseError,
      plan: parsedPlan,
    },
    null,
    2,
  ),
);

if (!parsedPlan) process.exit(1);
