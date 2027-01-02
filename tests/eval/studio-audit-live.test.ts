/**
 * Studio audit — controlled, bounded live provider verification.
 *
 * Run explicitly with:
 *   VITEST_EVAL=1 STUDIO_LIVE_EVAL=1 npx vitest run --config vitest.config.mts tests/eval/studio-audit-live.test.ts
 *
 * Uses only credentials configured in .env.local, cheapest suitable models, tiny output caps,
 * per-request timeouts, and never prints or records secret values.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  invokeNativeGemini,
  invokeNativeGroq,
  invokeNativeNvidia,
  resolveGoogleApiKey,
} from "@/lib/openrouter/providers";
import { invokeOpenRouterChat } from "@/lib/openrouter/adapter";

function loadEnvLocal(): Record<string, string> {
  const out: Record<string, string> = {};
  if (!existsSync(".env.local")) return out;
  const raw = readFileSync(".env.local", "utf8").replace(/^\uFEFF/, "");
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!m) continue;
    out[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

const LIVE = process.env.VITEST_EVAL === "1" && process.env.STUDIO_LIVE_EVAL === "1";
const EVIDENCE_DIR = join(process.cwd(), "artifacts", "studio-audit", "evidence");
const REQUEST_TIMEOUT_MS = 45_000;

interface ProbeResult {
  target: string;
  provider: string;
  model: string;
  ok: boolean;
  status?: number;
  latencyMs: number;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  detail: string;
}

function safeError(error: unknown): string {
  if (error instanceof Error) {
    const status = (error as { status?: number }).status;
    return `${error.name}${typeof status === "number" ? ` (HTTP ${status})` : ""}: ${error.message.slice(0, 200)}`;
  }
  return "Unknown error";
}

async function listGeminiModels(apiKey: string): Promise<string[]> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000&key=${encodeURIComponent(apiKey)}`,
    { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
  );
  if (!res.ok) throw new Error(`Model listing failed with HTTP ${res.status}`);
  const body = (await res.json()) as { models?: Array<{ name?: string }> };
  return (body.models ?? [])
    .map((m) => (m.name ?? "").replace(/^models\//, ""))
    .filter((name) => name.length > 0);
}

function pickCheapestGemini(models: string[]): { plainText: string | undefined; toolCapable: string | undefined } {
  const usable = models.filter(
    (m) => /flash/i.test(m) && !/thinking|image|tts|embed|audio|live|transcribe|veo|imagen/i.test(m),
  );
  // Prefer a stable numbered flash-lite release (newest first); fall back to the latest alias.
  const stableLite = usable
    .filter((m) => /^gemini-\d+(?:\.\d+)?-flash-lite$/i.test(m))
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  const latestAlias = usable.find((m) => /^gemini-flash-lite-latest$/i.test(m));
  const anyStable = usable
    .filter((m) => /^gemini-\d+(?:\.\d+)?-flash$/i.test(m))
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  const selected = stableLite[0] ?? latestAlias ?? anyStable[0] ?? usable[0];
  return { plainText: selected, toolCapable: selected };
}

describe.skipIf(!LIVE)("Studio audit — live provider probes (bounded)", () => {
  const env = loadEnvLocal();
  const results: ProbeResult[] = [];
  const now = () => Date.now();

  it("verifies configured Gemini keys, genuine tool execution, Groq, NVIDIA, and OpenRouter fallback", async () => {
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    const modelListKey = resolveGoogleApiKey("google_account_a", env);
    const configuredModel = env.GEMINI_MODEL?.trim() || "(unset)";

    let availableModels: string[] = [];
    let modelListNote = "not fetched";
    let selectedModel = configuredModel !== "(unset)" ? configuredModel : "";
    if (modelListKey) {
      try {
        availableModels = await listGeminiModels(modelListKey);
        const picked = pickCheapestGemini(availableModels);
        if (picked.toolCapable) selectedModel = picked.toolCapable;
        modelListNote = `listed ${availableModels.length} accessible models`;
      } catch (error) {
        modelListNote = safeError(error);
      }
    }

    // --- Gemini Account A: non-streaming genuine tool call + tool result continuation ---
    const requestedProjectId = "studio-3d-acceptance";
    const toolDefinition = {
      type: "function" as const,
      function: {
        name: "get_project_program",
        description: "Return the confirmed room program for a Studio project.",
        parameters: {
          type: "object",
          properties: { projectId: { type: "string", description: "Studio project identifier" } },
          required: ["projectId"],
        },
      },
    };

    let toolExecuted = false;
    let toolRoundTripComplete = false;
    let toolDetail = "not attempted";
    if (resolveGoogleApiKey("google_account_a", env) && selectedModel) {
      try {
        const started = now();
        const first = await invokeNativeGemini({
          accountId: "google_account_a",
          env,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          payload: {
            model: selectedModel,
            stream: false,
            max_tokens: 256,
            messages: [
              { role: "system", content: "You are an architectural assistant. When asked to use a tool, always call it." },
              {
                role: "user",
                content: `Call get_project_program with projectId "${requestedProjectId}", then answer using the returned room count.`,
              },
            ],
            tools: [toolDefinition],
          },
        });
        const firstJson = (await first.json()) as {
          choices: Array<{
            finish_reason?: string;
            message: {
              content?: string | null;
              tool_calls?: Array<{
                id: string;
                function: { name: string; arguments: string };
                extra_content?: { google?: { thought_signature?: string } };
              }>;
            };
          }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
        };
        const firstMessage = firstJson.choices?.[0]?.message;
        const call = firstMessage?.tool_calls?.[0];
        if (!call) {
          results.push({
            target: "gemini-a-tool",
            provider: "google",
            model: selectedModel,
            ok: false,
            status: first.status,
            latencyMs: now() - started,
            usage: firstJson.usage,
            detail: `Model did not return a tool call. finish_reason=${firstJson.choices?.[0]?.finish_reason} content=${(firstMessage?.content ?? "").slice(0, 120)}`,
          });
          toolDetail = "no tool call returned";
        } else {
          const parsedArgs = JSON.parse(call.function.arguments) as { projectId?: string };
          expect(call.function.name).toBe("get_project_program");
          expect(parsedArgs.projectId).toBe(requestedProjectId);

          // Genuine local execution of the tool the model requested.
          const roomProgram = ["Living Room", "Dining Room", "Kitchen", "Bedroom 1", "Bedroom 2", "Bathroom 1", "Bathroom 2"];
          const toolOutput = JSON.stringify({
            projectId: parsedArgs.projectId,
            floors: 2,
            rooms: roomProgram,
            roomCount: roomProgram.length,
          });
          toolExecuted = true;
          const signaturePreserved = Boolean(call.extra_content?.google?.thought_signature);

          const second = await invokeNativeGemini({
            accountId: "google_account_a",
            env,
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            payload: {
              model: selectedModel,
              stream: false,
              max_tokens: 256,
              messages: [
                { role: "system", content: "You are an architectural assistant. When asked to use a tool, always call it." },
                {
                  role: "user",
                  content: `Call get_project_program with projectId "${requestedProjectId}", then answer using the returned room count.`,
                },
                {
                  role: "assistant",
                  content: firstMessage?.content ?? "",
                  tool_calls: [
                    {
                      id: call.id,
                      type: "function",
                      function: { name: call.function.name, arguments: call.function.arguments },
                      ...(call.extra_content ? { extra_content: call.extra_content } : {}),
                    },
                  ],
                },
                { role: "tool", tool_call_id: call.id, content: toolOutput },
              ],
            },
          });
          const secondJson = (await second.json()) as {
            choices: Array<{ message: { content?: string | null } }>;
            usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
          };
          const finalText = secondJson.choices?.[0]?.message?.content ?? "";
          toolRoundTripComplete = finalText.length > 0;
          toolDetail = `tool ${call.function.name}(${call.function.arguments}) executed; thoughtSignaturePreserved=${signaturePreserved}; final response: ${finalText.slice(0, 240)}`;
          results.push({
            target: "gemini-a-tool",
            provider: "google",
            model: selectedModel,
            ok: toolExecuted && toolRoundTripComplete,
            status: second.status,
            latencyMs: now() - started,
            usage: secondJson.usage,
            detail: toolDetail,
          });
        }
      } catch (error) {
        toolDetail = safeError(error);
        results.push({
          target: "gemini-a-tool",
          provider: "google",
          model: selectedModel,
          ok: false,
          latencyMs: 0,
          detail: toolDetail,
        });
      }
    }

    // --- Gemini Account A: live streaming through the SSE normalizer ---
    if (resolveGoogleApiKey("google_account_a", env) && selectedModel) {
      const started = now();
      try {
        const res = await invokeNativeGemini({
          accountId: "google_account_a",
          env,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          payload: {
            model: selectedModel,
            stream: true,
            max_tokens: 64,
            messages: [{ role: "user", content: "Reply with the single word OK." }],
          },
        });
        const sse = await res.text();
        const contentChunks = sse
          .split(/\r?\n/)
          .filter((line) => line.startsWith("data:") && !line.includes("[DONE]"))
          .flatMap((line) => {
            try {
              const parsed = JSON.parse(line.slice(5).trim()) as {
                choices?: Array<{ delta?: { content?: string } }>;
              };
              return parsed.choices?.[0]?.delta?.content ? [parsed.choices[0].delta.content] : [];
            } catch {
              return [];
            }
          })
          .join("");
        const hasDone = sse.includes("data: [DONE]");
        results.push({
          target: "gemini-a-stream",
          provider: "google",
          model: selectedModel,
          ok: res.status === 200 && hasDone && contentChunks.length > 0,
          status: res.status,
          latencyMs: now() - started,
          detail: `SSE terminated=${hasDone}; normalized content=${JSON.stringify(contentChunks.slice(0, 80))}`,
        });
      } catch (error) {
        results.push({
          target: "gemini-a-stream",
          provider: "google",
          model: selectedModel,
          ok: false,
          latencyMs: now() - started,
          detail: safeError(error),
        });
      }
    }

    // --- Gemini Accounts B and C: minimal non-streaming probe each ---
    for (const accountId of ["google_account_b", "google_account_c"] as const) {
      const key = resolveGoogleApiKey(accountId, env);
      if (!key) {
        results.push({
          target: `${accountId}-minimal`,
          provider: "google",
          model: selectedModel || configuredModel,
          ok: false,
          latencyMs: 0,
          detail: "Credential not configured in .env.local; probe skipped.",
        });
        continue;
      }
      const started = now();
      try {
        const res = await invokeNativeGemini({
          accountId,
          env,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          payload: {
            model: selectedModel || configuredModel,
            stream: false,
            max_tokens: 32,
            messages: [{ role: "user", content: "Reply with OK." }],
          },
        });
        const json = (await res.json()) as {
          choices: Array<{ message: { content?: string | null } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
        };
        const text = json.choices?.[0]?.message?.content ?? "";
        results.push({
          target: `${accountId}-minimal`,
          provider: "google",
          model: selectedModel || configuredModel,
          ok: res.status === 200 && text.trim().length > 0,
          status: res.status,
          latencyMs: now() - started,
          usage: json.usage,
          detail: `response=${JSON.stringify(text.slice(0, 80))}`,
        });
      } catch (error) {
        results.push({
          target: `${accountId}-minimal`,
          provider: "google",
          model: selectedModel || configuredModel,
          ok: false,
          latencyMs: now() - started,
          detail: safeError(error),
        });
      }
    }

    // --- OpenRouter free model (cheapest suitable tier) ---
    const openRouterKey = env.OPENROUTER_API_KEY?.trim();
    if (openRouterKey) {
      const openRouterModel = "nvidia/nemotron-3.5-super-vl:free";
      const started = now();
      try {
        const res = await invokeOpenRouterChat({
          apiKey: openRouterKey,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          payload: {
            model: openRouterModel,
            stream: false,
            max_tokens: 64,
            messages: [{ role: "user", content: "Reply with OK." }],
          },
        });
        const json = (await res.json().catch(() => ({}))) as {
          choices?: Array<{ message?: { content?: string | null } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
          error?: { message?: string };
        };
        const text = json.choices?.[0]?.message?.content ?? "";
        results.push({
          target: "openrouter-free",
          provider: "openrouter",
          model: openRouterModel,
          ok: res.ok && text.trim().length > 0,
          status: res.status,
          latencyMs: now() - started,
          usage: json.usage,
          detail: res.ok
            ? `response=${JSON.stringify(text.slice(0, 80))}`
            : `error=${(json.error?.message ?? "unknown").slice(0, 160)}`,
        });
      } catch (error) {
        results.push({
          target: "openrouter-free",
          provider: "openrouter",
          model: openRouterModel,
          ok: false,
          latencyMs: now() - started,
          detail: safeError(error),
        });
      }
    } else {
      results.push({
        target: "openrouter-free",
        provider: "openrouter",
        model: "nvidia/nemotron-3.5-super-vl:free",
        ok: false,
        latencyMs: 0,
        detail: "OPENROUTER_API_KEY not configured; skipped.",
      });
    }

    // --- Groq minimal completion ---
    if (env.GROQ_API_KEY?.trim()) {
      const groqModel = "openai/gpt-oss-20b";
      const started = now();
      try {
        const res = await invokeNativeGroq({
          apiKey: env.GROQ_API_KEY,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          payload: {
            model: groqModel,
            stream: false,
            max_tokens: 64,
            messages: [{ role: "user", content: "Reply with OK." }],
          },
        });
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string | null } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
        };
        const text = json.choices?.[0]?.message?.content ?? "";
        results.push({
          target: "groq-minimal",
          provider: "groq",
          model: groqModel,
          ok: res.status === 200 && text.trim().length > 0,
          status: res.status,
          latencyMs: now() - started,
          usage: json.usage,
          detail: `response=${JSON.stringify(text.slice(0, 80))}`,
        });
      } catch (error) {
        results.push({
          target: "groq-minimal",
          provider: "groq",
          model: groqModel,
          ok: false,
          latencyMs: now() - started,
          detail: safeError(error),
        });
      }
    } else {
      results.push({
        target: "groq-minimal",
        provider: "groq",
        model: "openai/gpt-oss-20b",
        ok: false,
        latencyMs: 0,
        detail: "GROQ_API_KEY not configured; skipped.",
      });
    }

    // --- NVIDIA minimal completion ---
    if (env.NVIDIA_API_KEY?.trim()) {
      const nvidiaModel = "nvidia/nemotron-3.5-lightning-30b-a3b";
      const started = now();
      try {
        const res = await invokeNativeNvidia({
          apiKey: env.NVIDIA_API_KEY,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          payload: {
            model: nvidiaModel,
            stream: false,
            max_tokens: 64,
            messages: [{ role: "user", content: "Reply with OK." }],
          },
        });
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string | null } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
        };
        const text = json.choices?.[0]?.message?.content ?? "";
        results.push({
          target: "nvidia-minimal",
          provider: "nvidia",
          model: nvidiaModel,
          ok: res.status === 200 && text.trim().length > 0,
          status: res.status,
          latencyMs: now() - started,
          usage: json.usage,
          detail: `response=${JSON.stringify(text.slice(0, 80))}`,
        });
      } catch (error) {
        results.push({
          target: "nvidia-minimal",
          provider: "nvidia",
          model: nvidiaModel,
          ok: false,
          latencyMs: now() - started,
          detail: safeError(error),
        });
      }
    } else {
      results.push({
        target: "nvidia-minimal",
        provider: "nvidia",
        model: "nvidia/nemotron-3.5-lightning-30b-a3b",
        ok: false,
        latencyMs: 0,
        detail: "NVIDIA_API_KEY not configured; skipped.",
      });
    }

    // Never persist credential values; only booleans about configuration presence and probe outcomes.
    const totalTokens = results.reduce(
      (sum, r) => sum + (r.usage?.total_tokens ?? 0),
      0,
    );
    const evidence = {
      generatedAt: new Date().toISOString(),
      liveGuard: { VITEST_EVAL: process.env.VITEST_EVAL, STUDIO_LIVE_EVAL: process.env.STUDIO_LIVE_EVAL },
      credentialsConfigured: {
        googleAccountA: Boolean(resolveGoogleApiKey("google_account_a", env)),
        googleAccountB: Boolean(resolveGoogleApiKey("google_account_b", env)),
        googleAccountC: Boolean(resolveGoogleApiKey("google_account_c", env)),
        openrouter: Boolean(env.OPENROUTER_API_KEY?.trim()),
        groq: Boolean(env.GROQ_API_KEY?.trim()),
        nvidia: Boolean(env.NVIDIA_API_KEY?.trim()),
      },
      configuredGeminiModel: configuredModel,
      geminiModelListing: {
        note: modelListNote,
        accessibleCount: availableModels.length,
        selectedModel,
      },
      genuineToolExecution: {
        requestedProjectId,
        toolName: "get_project_program",
        toolExecuted,
        toolRoundTripComplete,
        detail: toolDetail,
      },
      probes: results,
      totalTokensObserved: totalTokens,
      budget: {
        capUsd: 0.05,
        strategy: "cheapest flash-lite / free OpenRouter tier / tiny max_tokens caps / 45s per-request timeout",
      },
    };
    writeFileSync(join(EVIDENCE_DIR, "live-api-results.json"), JSON.stringify(evidence, null, 2));

    expect(results.length).toBeGreaterThanOrEqual(6);
    expect(toolExecuted, "Gemini tool call should genuinely execute").toBe(true);
    expect(toolRoundTripComplete, "Gemini tool continuation should complete").toBe(true);
  }, 240_000);
});
