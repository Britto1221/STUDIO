import {
  createArtifactRecord,
  type ArtifactLifecycleRecord,
  type ArtifactPathway,
} from "@/lib/artifacts/lifecycle";
import type { UnifiedExecutionEvent } from "./execution-contract";

export const MAX_TURN_TOOL_ITERATIONS = 6;
export const DEFAULT_TOOL_TIMEOUT_MS = 15_000;
export const MAX_IMAGE_BASE64_BYTES = 6 * 1024 * 1024;

export interface TurnToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  /**
   * Provider continuation metadata required to replay tool results (for example a Gemini
   * thinking-model thought signature). Never exposed to tool executors.
   */
  thoughtSignature?: string;
}

export interface TurnToolMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  toolCallId?: string;
  toolCalls?: TurnToolCall[];
}

export interface TurnToolInvocationResult {
  ok: boolean;
  data?: unknown;
  error?: string;
  /** True when the tool mutated state and must never be replayed on retry/fallback. */
  nonIdempotent?: boolean;
}

export interface BoundedToolLoopInput {
  initialMessages: TurnToolMessage[];
  maxIterations?: number;
  toolTimeoutMs?: number;
  signal?: AbortSignal;
  invokeModel: (
    messages: TurnToolMessage[],
    iteration: number,
  ) => Promise<{ content: string; toolCalls: TurnToolCall[]; finishReason: string | null }>;
  executeTool: (call: TurnToolCall, signal?: AbortSignal) => Promise<TurnToolInvocationResult>;
  onEvent?: (event: UnifiedExecutionEvent) => void;
}

export interface BoundedToolLoopOutput {
  content: string;
  finishReason: string | null;
  iterations: number;
  toolCallsExecuted: number;
  nonIdempotentExecuted: boolean;
  stoppedBy: "model_done" | "max_iterations" | "cancelled";
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Tool "${label}" timed out after ${timeoutMs}ms.`)), timeoutMs);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/**
 * Bounded, provider-neutral multi-step tool-calling loop.
 * Enforces max iterations, per-tool timeouts, cancellation propagation,
 * duplicate tool-call ID protection, and non-idempotent mutation tracking.
 */
export async function executeBoundedToolLoop(
  input: BoundedToolLoopInput,
): Promise<BoundedToolLoopOutput> {
  const maxIterations = Math.max(1, Math.min(input.maxIterations ?? MAX_TURN_TOOL_ITERATIONS, 10));
  const toolTimeoutMs = Math.max(50, input.toolTimeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS);
  const messages: TurnToolMessage[] = [...input.initialMessages];
  const seenCallIds = new Set<string>();
  let toolCallsExecuted = 0;
  let nonIdempotentExecuted = false;
  let lastContent = "";

  for (let iteration = 0; iteration < maxIterations; iteration++) {
    if (input.signal?.aborted) {
      input.onEvent?.({ type: "cancelled", partialContentSaved: Boolean(lastContent.trim()) });
      return {
        content: lastContent,
        finishReason: "cancelled",
        iterations: iteration,
        toolCallsExecuted,
        nonIdempotentExecuted,
        stoppedBy: "cancelled",
      };
    }

    const turn = await input.invokeModel(messages, iteration);
    lastContent = turn.content;

    if (!turn.toolCalls.length) {
      input.onEvent?.({ type: "completed", finishReason: turn.finishReason });
      return {
        content: turn.content,
        finishReason: turn.finishReason,
        iterations: iteration + 1,
        toolCallsExecuted,
        nonIdempotentExecuted,
        stoppedBy: "model_done",
      };
    }

    messages.push({
      role: "assistant",
      content: turn.content,
      toolCalls: turn.toolCalls,
    });

    for (const call of turn.toolCalls) {
      if (input.signal?.aborted) {
        input.onEvent?.({ type: "cancelled", partialContentSaved: Boolean(lastContent.trim()) });
        return {
          content: lastContent,
          finishReason: "cancelled",
          iterations: iteration + 1,
          toolCallsExecuted,
          nonIdempotentExecuted,
          stoppedBy: "cancelled",
        };
      }

      if (seenCallIds.has(call.id)) {
        input.onEvent?.({ type: "tool_result", name: call.name, status: "error" });
        messages.push({
          role: "tool",
          toolCallId: call.id,
          content: JSON.stringify({ ok: false, error: `Duplicate tool_call_id "${call.id}" rejected.` }),
        });
        continue;
      }
      seenCallIds.add(call.id);

      input.onEvent?.({ type: "tool_start", name: call.name });
      let result: TurnToolInvocationResult;
      try {
        result = await withTimeout(input.executeTool(call, input.signal), toolTimeoutMs, call.name);
      } catch (err) {
        result = {
          ok: false,
          error: err instanceof Error ? err.message : "Tool execution failed.",
        };
      }

      toolCallsExecuted++;
      if (result.nonIdempotent && result.ok) {
        nonIdempotentExecuted = true;
      }

      input.onEvent?.({
        type: "tool_result",
        name: call.name,
        status: result.ok ? "ok" : "error",
      });
      messages.push({
        role: "tool",
        toolCallId: call.id,
        content: JSON.stringify(result.ok ? { ok: true, data: result.data } : { ok: false, error: result.error }),
      });
    }
  }

  return {
    content: lastContent,
    finishReason: "max_iterations",
    iterations: maxIterations,
    toolCallsExecuted,
    nonIdempotentExecuted,
    stoppedBy: "max_iterations",
  };
}

export interface VisionUrlValidationResult {
  ok: boolean;
  reason?: string;
}

/**
 * Validates LibreChat image attachment URLs before passing them to multimodal providers.
 * Permits only safe PNG/JPEG/WebP base64 data URLs (bounded size) or same-origin /api/files/ paths.
 * Rejects arbitrary external URLs, SVG/HTML data URLs, and oversized payloads.
 */
export function validateVisionAttachmentUrl(url: string): VisionUrlValidationResult {
  const trimmed = url.trim();
  if (!trimmed) return { ok: false, reason: "Empty image attachment URL." };

  if (trimmed.startsWith("/api/files/")) {
    if (trimmed.includes("..")) return { ok: false, reason: "Invalid relative attachment path." };
    return { ok: true };
  }

  const dataMatch = trimmed.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!dataMatch) {
    return {
      ok: false,
      reason: "Unsupported image attachment format. Use PNG, JPEG, or WebP upload.",
    };
  }
  const base64Payload = dataMatch[2];
  const approxBytes = Math.floor((base64Payload.length * 3) / 4);
  if (approxBytes > MAX_IMAGE_BASE64_BYTES) {
    return { ok: false, reason: "Image attachment exceeds the 6 MB limit." };
  }
  return { ok: true };
}

/**
 * Builds a normalized secret-free artifact lifecycle record and event using Studio's
 * existing `createArtifactRecord()` contract.
 */
export function buildTurnArtifactEvent(input: {
  artifactId: string;
  conversationId: string | null | undefined;
  title: string;
  pathway: ArtifactPathway;
}): { record: ArtifactLifecycleRecord; event: UnifiedExecutionEvent } {
  const record = createArtifactRecord({
    artifactId: input.artifactId,
    conversationId: input.conversationId,
    title: input.title,
    pathway: input.pathway,
  });
  return {
    record,
    event: {
      type: "artifact_created",
      artifactId: record.artifactId,
      viewerUrl: `/app/artifacts/${encodeURIComponent(record.artifactId)}`,
    },
  };
}

const PATHWAY_LABELS: Record<ArtifactPathway, string> = {
  visual_3d: "3D Visual",
  architectural_3d: "3D Architecture",
  code_html: "Interactive HTML",
  document: "Document",
  image: "Image",
  other: "Deliverable",
};

/**
 * Formats a safe Markdown artifact reference for LibreChat assistant messages.
 * Emits zero raw HTML, escapes bracket characters in titles, and links strictly
 * to Studio's authenticated, sandboxed `/app/artifacts/[id]` viewer.
 */
export function formatArtifactReferenceMarkdown(record: ArtifactLifecycleRecord): string {
  const safeTitle = record.title.replace(/[[\]<>`]/g, "").trim() || "Studio Artifact";
  const label = PATHWAY_LABELS[record.pathway] ?? "Deliverable";
  const rev = record.revisions.latestWorkingRevision;
  const url = `/app/artifacts/${encodeURIComponent(record.artifactId)}`;
  return `[Open ${safeTitle}](${url}) — ${label} · Rev ${rev}`;
}

export interface StreamToolCallDelta {
  index?: number;
  id?: string;
  function?: { name?: string; arguments?: string };
  extra_content?: { google?: { thought_signature?: string } };
}

/**
 * Accumulates fragmented SSE `delta.tool_calls[]` chunks (split IDs, function names,
 * and JSON argument strings) without buffering ordinary assistant text deltas.
 */
export class StreamToolCallAccumulator {
  private readonly slots = new Map<
    number,
    { id: string; name: string; arguments: string; thoughtSignature?: string }
  >();

  push(deltas: readonly StreamToolCallDelta[]): void {
    for (const d of deltas) {
      const idx = typeof d.index === "number" && Number.isInteger(d.index) && d.index >= 0 ? d.index : 0;
      const cur = this.slots.get(idx) ?? { id: "", name: "", arguments: "" };
      if (typeof d.id === "string") {
        // Some providers repeat the complete id in every delta; others split it across
        // chunks. Only append genuinely new fragments.
        if (!cur.id) cur.id = d.id;
        else if (d.id !== cur.id && !cur.id.endsWith(d.id)) cur.id += d.id;
      }
      if (typeof d.function?.name === "string") {
        if (!cur.name) cur.name = d.function.name;
        else if (d.function.name !== cur.name && !cur.name.endsWith(d.function.name)) cur.name += d.function.name;
      }
      if (typeof d.function?.arguments === "string") cur.arguments += d.function.arguments;
      const signature = d.extra_content?.google?.thought_signature;
      if (typeof signature === "string" && signature.length > 0) cur.thoughtSignature = signature;
      this.slots.set(idx, cur);
    }
  }

  get hasCalls(): boolean {
    return this.slots.size > 0;
  }

  finalize(): { calls: TurnToolCall[]; errors: string[] } {
    const calls: TurnToolCall[] = [];
    const errors: string[] = [];
    const ordered = [...this.slots.entries()].sort((a, b) => a[0] - b[0]);

    for (const [idx, slot] of ordered) {
      const id = slot.id.trim() || `call-${idx}`;
      const name = slot.name.trim();
      if (!name) {
        errors.push(`Tool call at index ${idx} is missing a function name.`);
        continue;
      }
      const rawArgs = slot.arguments.trim();
      if (rawArgs.length === 0) {
        errors.push(`Tool call "${name}" has empty arguments; expected a JSON object.`);
        continue;
      }
      let args: Record<string, unknown>;
      try {
        const parsed = JSON.parse(rawArgs);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          errors.push(`Tool call "${name}" arguments must be a JSON object.`);
          continue;
        }
        args = parsed as Record<string, unknown>;
      } catch {
        errors.push(`Tool call "${name}" has malformed JSON arguments.`);
        continue;
      }
      calls.push({
        id,
        name,
        arguments: args,
        ...(slot.thoughtSignature ? { thoughtSignature: slot.thoughtSignature } : {}),
      });
    }

    return { calls, errors };
  }
}
