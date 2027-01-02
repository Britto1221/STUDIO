import type { SupabaseClient } from "@supabase/supabase-js";
import { getChatAgentSystem } from "@/lib/chat/system-prompts";
import type { GenUiBlock } from "@/lib/chat/schema";
import { buildTurnArtifactEvent, formatArtifactReferenceMarkdown } from "@/lib/chat/turn-tools";
import { estimateContentTokens } from "@/lib/context-engine";
import {
  createConversationBrief,
  updateConversationBrief,
  type ConversationBrief,
} from "@/lib/context-engine/conversation-brief";
import {
  loadConversationBriefAsync,
  saveConversationBriefAsync,
} from "@/lib/context-engine/conversation-brief-store";
import {
  prepareModelContext,
  type ContinuityMessage,
  type PreparedModelRequest,
} from "@/lib/openrouter/continuity";
import type { ConversationalMemoryContextInput } from "@/lib/context-engine/types";
import {
  buildNormalizedOpenRouterCatalog,
  classifyPricingTier,
  executeWithModelRouting,
  normalizeCanonicalKey,
  resolveConfiguredProviderAccounts,
  type ExecuteRoutingResult,
  type ProviderModelRecord,
  type RequiredCapabilities,
} from "@/lib/openrouter/routing";
import type { OpenRouterModelEntry } from "@/lib/openrouter/registry";
import { invokeNativeProviderChat } from "@/lib/openrouter/providers";
import type { OpenRouterRequestPayload } from "@/lib/openrouter/adapter";
import { appendChatMessage } from "@/features/chat/store";

export interface UnifiedContextRequest {
  conversationId: string;
  userId: string;
  projectId?: string;
  activeArtifactId?: string;
  designDecisions?: string[];
  modelEntry: OpenRouterModelEntry;
  reasoningEffort?: string;
  messages: ContinuityMessage[];
  memories?: ConversationalMemoryContextInput[];
  conversationBrief?: ConversationBrief | null;
  maxOutputTokens?: number;
  hasTools?: boolean;
}

/**
 * Shared context-preparation entry point using Studio's Context Engine (P0-P4),
 * preserving authoritative `projectId`, `designDecisions`, `activeArtifactId`,
 * `conversationBrief` (subordinate to DesignRecord), and memories.
 */
export function prepareUnifiedTurnContext(input: UnifiedContextRequest): PreparedModelRequest {
  return prepareModelContext(
    {
      conversationId: input.conversationId,
      userId: input.userId,
      projectId: input.projectId,
      activeArtifactId: input.activeArtifactId,
      designDecisions: input.designDecisions ?? [],
      messages: input.messages,
      memories: input.memories ?? [],
      conversationBrief: input.conversationBrief,
    },
    input.modelEntry.displayName,
    input.reasoningEffort,
    {
      maxOutputTokens: input.maxOutputTokens,
      reservedSystemTokens: estimateContentTokens(getChatAgentSystem()),
      hasTools: input.hasTools,
    },
  );
}

export interface UnifiedRoutedExecutionInput {
  modelEntry: OpenRouterModelEntry;
  requestedModelId: string;
  basePayload: OpenRouterRequestPayload;
  requiredCapabilities: RequiredCapabilities;
  openRouterApiKey?: string;
  fetcher?: typeof fetch;
  signal?: AbortSignal;
  webSearchEnabled?: boolean;
  env?: Record<string, string | undefined>;
}

/**
 * Executes a prepared turn through the unified model-aware routing policy and
 * native multi-provider dispatcher (Gemini A->B->C, Groq, NVIDIA, OpenRouter).
 */
export async function executeUnifiedRoutedCall(
  input: UnifiedRoutedExecutionInput,
): Promise<ExecuteRoutingResult<Response>> {
  const catalog = buildNormalizedOpenRouterCatalog();
  const existingRecord = catalog.find((c) => c.modelId === input.requestedModelId);
  const requestedRecord: ProviderModelRecord = existingRecord ?? {
    provider: "openrouter",
    modelId: input.requestedModelId,
    displayName: input.modelEntry.displayName,
    canonicalModelKey: normalizeCanonicalKey(input.requestedModelId),
    pricingTier: classifyPricingTier(
      input.modelEntry.pricing?.inputPerMillionUsd ?? null,
      input.modelEntry.pricing?.outputPerMillionUsd ?? null,
    ),
    inputPerMillionUsd: input.modelEntry.pricing?.inputPerMillionUsd ?? null,
    outputPerMillionUsd: input.modelEntry.pricing?.outputPerMillionUsd ?? null,
    capabilities: {
      text: true,
      vision: Boolean(input.modelEntry.capabilities?.imageInput),
      audio: false,
      tools: Boolean(input.modelEntry.capabilities?.tools ?? input.modelEntry.supportsTools),
      structuredJson: Boolean(
        input.modelEntry.capabilities?.structuredOutputs || input.modelEntry.capabilities?.jsonMode,
      ),
      streaming: Boolean(input.modelEntry.capabilities?.streaming ?? true),
      contextWindow: input.modelEntry.contextWindow,
    },
    source: "studio-registry",
    checkedAt: new Date().toISOString(),
  };

  const envSource = input.env ?? process.env;
  const configuredAccounts = resolveConfiguredProviderAccounts({
    ...envSource,
    ...(input.openRouterApiKey ? { OPENROUTER_API_KEY: input.openRouterApiKey } : {}),
  });

  return executeWithModelRouting<Response>({
    requested: requestedRecord,
    catalog: existingRecord ? catalog : [requestedRecord, ...catalog],
    requiredCapabilities: input.requiredCapabilities,
    configuredAccounts,
    signal: input.signal,
    invoke: async (candidate) => {
      const payload: OpenRouterRequestPayload = {
        ...input.basePayload,
        model: candidate.modelId,
      };
      const res = await invokeNativeProviderChat({
        provider: candidate.provider,
        accountId: candidate.accountId,
        apiKey: candidate.provider === "openrouter" ? input.openRouterApiKey : undefined,
        fetcher: input.fetcher,
        signal: input.signal,
        env: input.env,
        payload:
          candidate.provider === "openrouter" && input.webSearchEnabled
            ? { ...payload, plugins: [{ id: "web", max_results: 5 }] }
            : payload,
      });
      if (candidate.provider === "openrouter" && input.webSearchEnabled && !res.ok && res.status >= 500) {
        return invokeNativeProviderChat({
          provider: "openrouter",
          apiKey: input.openRouterApiKey,
          fetcher: input.fetcher,
          signal: input.signal,
          env: input.env,
          payload,
        });
      }
      return res;
    },
  });
}

/**
 * Safely persists an assistant message (including meaningful partial output on abort/disconnect)
 * without ever throwing or masking cancellation semantics.
 */
export async function persistAssistantResponseSafely(
  supabase: SupabaseClient,
  input: {
    conversationId: string;
    content: string;
    interrupted?: boolean;
  },
): Promise<boolean> {
  const trimmed = input.content.trim();
  if (!trimmed) return false;
  const content = input.interrupted
    ? `${input.content}\n\n[Response interrupted]`
    : input.content;
  try {
    await appendChatMessage(supabase, {
      conversationId: input.conversationId,
      role: "assistant",
      content,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Loads or creates the compact ConversationBrief (<= 100 words, subordinate to DesignRecord)
 * for any unified Studio turn. Never throws on missing optional brief storage.
 */
export async function loadOrCreateTurnBrief(
  supabase: SupabaseClient,
  input: {
    conversationId: string;
    userId: string;
    latestUserMessage: string;
  },
): Promise<ConversationBrief | null> {
  try {
    let brief = await loadConversationBriefAsync(supabase, input.conversationId);
    if (!brief) {
      brief = createConversationBrief(input.conversationId, {
        objective: input.latestUserMessage.slice(0, 200),
      });
      await saveConversationBriefAsync(supabase, input.userId, brief);
    } else if (input.latestUserMessage.trim().length > 0 && !brief.objective) {
      const updated = updateConversationBrief(brief, {
        objective: input.latestUserMessage.slice(0, 200),
        meaningfulChange: true,
      });
      if (updated.updated) {
        brief = updated.brief;
        await saveConversationBriefAsync(supabase, input.userId, brief);
      }
    }
    return brief;
  } catch {
    return null;
  }
}

/**
 * Updates ConversationBrief after an assistant reply completes without blocking persistence.
 */
export async function updateAndPersistTurnBrief(
  supabase: SupabaseClient,
  input: {
    userId: string;
    brief: ConversationBrief | null;
    latestUserMessage: string;
    latestAssistantMessage: string;
  },
): Promise<void> {
  if (!input.brief) return;
  try {
    const summaryLine = input.latestAssistantMessage.trim().replace(/\s+/g, " ").slice(0, 110);
    if (!summaryLine) return;
    const updated = updateConversationBrief(input.brief, {
      addCompletedWork: [summaryLine],
      meaningfulChange: true,
    });
    if (updated.updated) {
      await saveConversationBriefAsync(supabase, input.userId, updated.brief);
    }
  } catch {
    // Non-blocking: never break successful response persistence
  }
}

const DETERMINISTIC_INTENT_RE =
  /\b(staircase|stair\s+riser|riser\s+height|tread\s+width|ramp\s+slope|scale\s+convert|convert\s+\d|1\s*:\s*(?:10|20|25|50|100|200|500|1000)|cad\s+unit|room\s+area|built[\s-]up\s+area|floor\s+area|site\s+coverage|parking\s+space|concrete\s+mix|masonry|sheet\s+size|print\s+resolution|calculate\s+(?:area|volume|riser|scale|stair|ramp|parking|coverage))\b/i;

/**
 * Lightweight intent gate so ordinary conversational turns bypass orchestration overhead
 * and stream directly through native multi-provider routing.
 */
export function shouldInvokeDeterministicOrchestrator(message: string): boolean {
  return DETERMINISTIC_INTENT_RE.test(message);
}

/**
 * Wires Studio's Universal Architectural 3D Engine into the real chat execution pipeline.
 * Returns null for ordinary chat so callers fall through to native multi-provider routing.
 */
export async function tryRunUniversalArchitectural3DTurn(input: {
  message: string;
  userId?: string;
  conversationId?: string;
  projectId?: string;
  targetArtifactId?: string;
  supabase?: SupabaseClient;
  modelLabel: string;
  stream: boolean;
}): Promise<Response | null> {
  const {
    executeArchitectural3DTurn,
    isArchitectural3DIntent,
  } = await import("@/lib/universal-architecture/chat-3d-service");
  if (!isArchitectural3DIntent(input.message)) {
    return null;
  }

  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  const { DEFAULT_VERIFIED_CHAT_MODEL_ID } = await import("@/lib/chat/execution-contract");
  const invokeAiArchitect = openRouterKey
    ? async (messages: Array<{ role: "system" | "user" | "assistant"; content: string }>) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15_000);
        try {
          const res = await invokeNativeProviderChat({
            provider: "openrouter",
            apiKey: openRouterKey,
            signal: controller.signal,
            payload: {
              model: DEFAULT_VERIFIED_CHAT_MODEL_ID,
              messages,
              stream: false,
              response_format: { type: "json_object" },
            },
          });
          if (!res.ok) {
            throw new Error(`OpenRouter architect request failed with HTTP ${res.status}`);
          }
          const json = (await res.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const raw = json.choices?.[0]?.message?.content?.trim() ?? "";
          const cleaned = raw
            .replace(/^```(?:json)?\s*/i, "")
            .replace(/\s*```$/, "")
            .trim();
          return JSON.parse(cleaned) as unknown;
        } finally {
          clearTimeout(timer);
        }
      }
    : undefined;

  const result = await executeArchitectural3DTurn({
    message: input.message,
    userId: input.userId,
    conversationId: input.conversationId,
    projectId: input.projectId,
    targetArtifactId: input.targetArtifactId,
    supabase: input.supabase,
    invokeAiArchitect,
    aiProviderLabel: openRouterKey ? "openrouter" : undefined,
  });

  const res = formatOrchestratorResponse(result.replyMarkdown, input.modelLabel, input.stream);
  res.headers.set("X-Studio-Routing-Provider", "universal-architecture-engine");
  res.headers.set("X-Studio-Artifact-Id", result.artifactId);
  res.headers.set("X-Studio-Artifact-Version", String(result.version));
  res.headers.set("X-Studio-Artifact-Persisted", String(result.persisted));
  return res;
}

function formatBlocksMarkdown(blocks: GenUiBlock[], conversationId?: string): string {
  const sections: string[] = [];
  const seenArtifactIds = new Set<string>();
  for (const b of blocks) {
    if (b.type === "calculator") {
      if (b.outcome.ok) {
        const lines = b.outcome.values.map((r) => `- **${r.label}**: ${r.value}${r.unit ? ` ${r.unit}` : ""}`);
        sections.push(`### ${b.title}\n${b.outcome.summary}${lines.length ? `\n${lines.join("\n")}` : ""}`);
      } else {
        sections.push(`### ${b.title}\n${b.outcome.error}`);
      }
    } else if (b.type === "artifact_3d" && b.title) {
      const artifactId = "artifactId" in b && typeof b.artifactId === "string" && b.artifactId.trim()
        ? b.artifactId.trim()
        : null;
      if (artifactId) {
        if (seenArtifactIds.has(artifactId)) continue;
        seenArtifactIds.add(artifactId);
        const safeConvId =
          typeof conversationId === "string" && conversationId.trim().length > 0
            ? conversationId.trim()
            : null;
        const { record } = buildTurnArtifactEvent({
          artifactId,
          conversationId: safeConvId,
          title: b.title,
          pathway: "architectural_3d",
        });
        sections.push(formatArtifactReferenceMarkdown(record));
      } else {
        sections.push(`> **3D Artifact:** ${b.title}`);
      }
    }
  }
  return sections.join("\n\n");
}

function formatOrchestratorResponse(
  replyText: string,
  modelLabel: string,
  stream: boolean,
): Response {
  const id = `chatcmpl-studio-orch-${Date.now()}`;
  const created = Math.floor(Date.now() / 1000);
  const headers = new Headers({
    "X-Studio-Routing-Provider": "studio-orchestrator",
    "X-Studio-Routing-Model": modelLabel,
    "X-Studio-Routing-Fallback": "false",
    "X-Studio-Routing-Attempts": "1",
  });

  if (stream) {
    const encoder = new TextEncoder();
    const chunk = {
      id,
      object: "chat.completion.chunk",
      created,
      model: modelLabel,
      choices: [{ index: 0, delta: { role: "assistant", content: replyText }, finish_reason: "stop" }],
    };
    headers.set("Content-Type", "text/event-stream; charset=utf-8");
    headers.set("Cache-Control", "no-cache, no-transform");
    return new Response(encoder.encode(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`), {
      status: 200,
      headers,
    });
  }

  headers.set("Content-Type", "application/json");
  return new Response(
    JSON.stringify({
      id,
      object: "chat.completion",
      created,
      model: modelLabel,
      choices: [{ index: 0, message: { role: "assistant", content: replyText }, finish_reason: "stop" }],
    }),
    { status: 200, headers },
  );
}

/**
 * Runs Studio's existing deterministic `runChatOrchestrator()` for calculator/architectural
 * tool prompts inside the unified Turn Executor. Returns null for ordinary chat so callers
 * proceed seamlessly to native multi-provider execution.
 */
export async function tryRunStudioOrchestratorTurn(input: {
  message: string;
  history: Array<{ role: "user" | "assistant" | "system"; content: string }>;
  conversationId?: string;
  projectId?: string;
  modelLabel: string;
  stream: boolean;
  signal?: AbortSignal;
}): Promise<Response | null> {
  if (!shouldInvokeDeterministicOrchestrator(input.message)) {
    return null;
  }

  // Lazy-load the architectural orchestrator so ordinary chat turns never pay
  // the geometry/Three.js/vision module graph import cost on cold start.
  const { runChatOrchestrator } = await import("@/lib/chat/orchestrator");
  const out = await runChatOrchestrator({
    message: input.message,
    history: input.history,
    projectContext: input.projectId ? { name: input.projectId } : null,
    signal: input.signal,
  });

  const hasDeterministicResult =
    out.blocks.some((b) => b.type === "calculator" || b.type === "artifact_3d") ||
    out.toolCalls.length > 0 ||
    Boolean(out.createdGeometry);

  if (!hasDeterministicResult) {
    return null;
  }

  const blockMd = formatBlocksMarkdown(out.blocks, input.conversationId);
  const combined = blockMd ? `${out.replyText}\n\n${blockMd}` : out.replyText;
  return formatOrchestratorResponse(combined.trim(), input.modelLabel, input.stream);
}
