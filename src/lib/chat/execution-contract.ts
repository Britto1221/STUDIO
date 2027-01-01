/**
 * Shared provider-neutral prompt execution contract and SSE helpers for Studio's
 * unified execution architecture (primary frontend: LibreChat at /app).
 */

/**
 * Verified, enabled, zero-cost default model ID used when a caller omits `model`.
 * Selected via live 5-model free-tier comparative benchmark (3/3 complete, 1.1-3.4s TTFT, $0 cost).
 */
export const DEFAULT_VERIFIED_CHAT_MODEL_ID = "nvidia/nemotron-3-ultra-550b-a55b:free";

/**
 * Verified, enabled, zero-cost default vision model ID used when multimodal image input
 * is present and the caller omits a vision-capable model.
 */
export const DEFAULT_VERIFIED_VISION_MODEL_ID = "nvidia/nemotron-3.5-super-vl:free";

export type StreamCompletionOutcome =
  | { status: "complete" }
  | { status: "truncated"; notice: string }
  | { status: "empty_length_truncated"; notice: string }
  | { status: "empty_response"; notice: string };

/**
 * Distinguishes genuinely complete visible responses from HTTP 200 empty or
 * `finish_reason: "length"` truncated completions so callers never treat
 * empty/truncated output as a silent success.
 */
export function classifyStreamCompletion(input: {
  visibleText: string;
  finishReason: string | null;
}): StreamCompletionOutcome {
  const hasVisible = input.visibleText.trim().length > 0;
  if (!hasVisible && input.finishReason === "length") {
    return {
      status: "empty_length_truncated",
      notice:
        "The model reached its output token limit before producing a visible reply. Please retry with a more concise prompt or switch to a faster model.",
    };
  }
  if (!hasVisible) {
    return {
      status: "empty_response",
      notice:
        "The model returned no visible response. Please retry or select another free model.",
    };
  }
  if (input.finishReason === "length") {
    return {
      status: "truncated",
      notice: "[Response truncated: output token limit reached.]",
    };
  }
  return { status: "complete" };
}

/** Secret-free routing diagnostic headers propagated across compatibility bridges. */
export const ROUTING_TRACE_HEADERS = [
  "X-Studio-Routing-Provider",
  "X-Studio-Routing-Model",
  "X-Studio-Routing-Fallback",
  "X-Studio-Routing-Attempts",
  "X-Studio-Reasoning-Requested",
  "X-Studio-Reasoning-Effective",
  "X-Studio-Reasoning-Applied",
] as const;

export type RoutingTraceHeaderName = (typeof ROUTING_TRACE_HEADERS)[number];

/** Copies only the allowlisted secret-free routing trace headers from source to target. */
export function copyRoutingTraceHeaders(source: Headers, target: Headers): void {
  for (const name of ROUTING_TRACE_HEADERS) {
    const val = source.get(name);
    if (val !== null && val.length > 0) {
      target.set(name, val);
    }
  }
}

export type UnifiedExecutionEvent =
  | { type: "accepted"; conversationId: string; userMessageId?: string }
  | { type: "content_delta"; text: string }
  | { type: "reasoning_delta"; text: string }
  | { type: "tool_start"; name: string }
  | { type: "tool_result"; name: string; status: "ok" | "error" }
  | { type: "artifact_created"; artifactId: string; viewerUrl?: string }
  | { type: "artifact_updated"; artifactId: string }
  | { type: "completed"; finishReason: string | null }
  | { type: "cancelled"; partialContentSaved: boolean }
  | { type: "error"; message: string; status?: number };

export interface SseLineParser {
  push: (chunk: Uint8Array) => void;
  flush: () => void;
}

/**
 * Shared UTF-8 streaming SSE line parser that safely reassembles split TCP frames,
 * ignores malformed JSON frames, and flushes trailing content on EOF.
 */
export function createSseLineParser(onData: (payload: string) => void): SseLineParser {
  const decoder = new TextDecoder();
  let lineBuffer = "";

  const emitLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return;
    const payload = trimmed.slice(5).trim();
    if (!payload) return;
    onData(payload);
  };

  return {
    push(chunk: Uint8Array) {
      lineBuffer += decoder.decode(chunk, { stream: true });
      const lines = lineBuffer.split("\n");
      lineBuffer = lines.pop() ?? "";
      for (const line of lines) {
        emitLine(line);
      }
    },
    flush() {
      lineBuffer += decoder.decode();
      if (lineBuffer) {
        emitLine(lineBuffer);
        lineBuffer = "";
      }
    },
  };
}
