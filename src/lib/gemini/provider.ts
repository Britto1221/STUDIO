import "server-only";
import { GoogleGenAI, type Content, type FunctionDeclaration, type GenerateContentResponse, type Part } from "@google/genai";
import type { z } from "zod";
import { AiError, classifyProviderError, parseModelOutput, toGeminiSchema } from "./policy";
import { damagedText } from "@/lib/chat/utf8";

export class ProviderAttemptError extends AiError {
  constructor(failure: ReturnType<typeof classifyProviderError>) {
    const messages = {
      rate_limited: "Gemini has reached its current request limit. Try again later or continue manually.",
      timeout: "The AI request timed out or was cancelled. You can retry or continue manually.",
      provider_error: "Gemini is unavailable. Try again or continue manually.",
    };
    super(failure.code, messages[failure.code], failure.retryAfter);
    this.retryable = failure.retryable;
  }

  readonly retryable: boolean;
}

/** A provider response can consume tokens even when its payload cannot be used. */
export class ProviderOutputError extends AiError {
  constructor(error: AiError, public usage: { tokensIn: number | null; tokensOut: number | null; thinkingTokens: number | null }) {
    super(error.code, error.message, error.retryAfter);
  }
}

function retryAfterSeconds(value: string | null) {
  if (!value) return undefined;
  const delay = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - Date.now()) / 1000);
  return Number.isFinite(delay) ? Math.max(1, Math.min(delay, 86400)) : undefined;
}

const UNAVAILABLE = 503;
/** Wait before the one retry of an overloaded request. Long enough for a demand spike to pass, short enough for the route timeout. */
export const OVERLOAD_RETRY_MS = 5000;

async function sendWithOverloadRetry<T>(send: () => Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  try {
    return await send();
  } catch (error: unknown) {
    if ((error as { status?: unknown })?.status !== UNAVAILABLE) throw error;
    signal.throwIfAborted();
    console.warn(`[gemini] 503, retrying in ${OVERLOAD_RETRY_MS / 1000} s`);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      }, OVERLOAD_RETRY_MS);
      function onAbort() {
        clearTimeout(timer);
        reject(signal.reason);
      }
      signal.addEventListener("abort", onAbort, { once: true });
    });
    signal.throwIfAborted();
    return send();
  }
}

export async function generateJson<T>(input: {
  apiKey: string;
  model: string;
  system: string;
  parts: Part[];
  schema: z.ZodType<T>;
  maxOutputTokens: number;
  signal: AbortSignal;
}) {
  let retryAfter: number | undefined;
  const client = new GoogleGenAI({
    apiKey: input.apiKey,
    vertexai: false,
    httpOptions: {
      retryOptions: { attempts: 1 },
      fetch: async (url, init) => {
        const response = await fetch(url, init);
        if (response.status === 429) retryAfter = retryAfterSeconds(response.headers.get("retry-after"));
        return response;
      },
    },
  });
  let response;
  const send = () => client.models.generateContent({
    model: input.model,
    contents: [{ role: "user", parts: input.parts }],
    config: {
      systemInstruction: input.system,
      abortSignal: input.signal,
      responseMimeType: "application/json",
      responseJsonSchema: toGeminiSchema(input.schema, false),
      maxOutputTokens: input.maxOutputTokens,
    },
  });
  try {
    response = await sendWithOverloadRetry(send, input.signal);
  } catch (error) {
    const result = classifyProviderError(error, input.signal.aborted);
    // The status and the provider's own message (never the request or the key) are needed to tell a quota limit
    // from a schema refusal or an outage; the stored request row keeps only the code.
    const status = (error as { status?: unknown })?.status;
    console.warn(`[gemini] ${result.code}${typeof status === "number" ? ` ${status}` : ""}: ${(error instanceof Error ? error.message : String(error)).slice(0, 300)}`);
    throw new ProviderAttemptError({ ...result, retryAfter: retryAfter ?? result.retryAfter });
  }
  let data: T;
  try {
    if (response.candidates?.[0]?.finishReason === "MAX_TOKENS") throw new AiError("invalid_output", "Truncated structured response.");
    data = parseModelOutput(response.text, input.schema);
  } catch (error) {
    // Why an answer could not be read (cut off at the token limit, or a refusal), without its content.
    console.warn(`[gemini] invalid_output: finish ${response.candidates?.[0]?.finishReason ?? "unknown"}, ${response.text?.length ?? 0} chars, ${response.usageMetadata?.candidatesTokenCount ?? "?"} answer and ${response.usageMetadata?.thoughtsTokenCount ?? 0} thinking tokens`);
    if (error instanceof AiError) throw new ProviderOutputError(error, {
      tokensIn: response.usageMetadata?.promptTokenCount ?? null,
      tokensOut: response.usageMetadata?.candidatesTokenCount ?? null,
      thinkingTokens: response.usageMetadata?.thoughtsTokenCount ?? null,
    });
    throw error;
  }
  return {
    data,
    tokensIn: response.usageMetadata?.promptTokenCount ?? null,
    tokensOut: response.usageMetadata?.candidatesTokenCount ?? null,
    thinkingTokens: response.usageMetadata?.thoughtsTokenCount ?? null,
    model: input.model,
  };
}

export type ToolImageAttachment = {
  name: string;
  mimeType: "image/png" | "image/jpeg" | "image/webp";
  data: string;
};

/**
 * Bounded multi-turn Gemini tool-use loop within one caller-budgeted session.
 * Executes declared architectural tools deterministically and returns the final text summary + token counts.
 */
export async function generateWithTools(input: {
  apiKey: string;
  model: string;
  system: string;
  parts: Part[];
  declarations: FunctionDeclaration[];
  declarationsForTurn?: () => FunctionDeclaration[];
  onToolCall: (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>> | Record<string, unknown>;
  /** Reserve and record each HTTP attempt, including an overload retry for the same turn. */
  runProviderCall: (turn: number, send: () => Promise<GenerateContentResponse>) => Promise<GenerateContentResponse>;
  maxTurns?: number;
  checkpoint?: () => "complete" | "stalled" | undefined;
  recoverStage?: (reason: "truncated" | "missing_call") => string | undefined;
  initialReviewParts?: Part[];
  reviewParts?: () => Part[] | Promise<Part[]>;
  maxOutputTokens: number;
  signal: AbortSignal;
}) {
  let retryAfter: number | undefined;
  const client = new GoogleGenAI({
    apiKey: input.apiKey,
    vertexai: false,
    httpOptions: {
      retryOptions: { attempts: 1 },
      fetch: async (url, init) => {
        const response = await fetch(url, init);
        if (response.status === 429) retryAfter = retryAfterSeconds(response.headers.get("retry-after"));
        return response;
      },
    },
  });

  const maxTurns = Math.max(1, Math.min(input.maxTurns ?? 6, 10));
  const contents: Content[] = [{ role: "user", parts: input.parts }];
  let review = input.initialReviewParts ?? [];
  let totalIn = 0;
  let totalOut = 0;
  let totalThinking = 0;
  let lastText = "";
  let toolCallCount = 0;
  let recoveries = 0;
  const executed = new Set<string>();
  let stop: "response" | "turn_limit" | "output_limit" | "no_progress" = "turn_limit";

  try {
    for (let turn = 0; turn < maxTurns; turn++) {
      input.signal.throwIfAborted();
      if (review.length) {
        const last = contents.at(-1)!;
        last.parts = [...(last.parts ?? []), ...review];
        review = [];
      }
      const send = () => client.models.generateContent({
        model: input.model,
        contents,
        config: {
          systemInstruction: input.system,
          abortSignal: input.signal,
          tools: [{ functionDeclarations: input.declarationsForTurn?.() ?? input.declarations }],
          maxOutputTokens: input.maxOutputTokens,
        },
      });
      const response = await sendWithOverloadRetry(() => input.runProviderCall(turn, send), input.signal);
      input.signal.throwIfAborted();
      totalIn += response.usageMetadata?.promptTokenCount ?? 0;
      totalOut += response.usageMetadata?.candidatesTokenCount ?? 0;
      totalThinking += response.usageMetadata?.thoughtsTokenCount ?? 0;
      // A response can contain syntactically complete calls before its truncated tail.
      // Discard the entire candidate before reading or dispatching any of them.
      const reason = response.candidates?.[0]?.finishReason;
      const truncated = reason === "MAX_TOKENS";
      if (reason && reason !== "STOP" && !truncated) throw new AiError("invalid_output", "The provider stopped before completing the operation.");
      const calls = truncated ? [] : response.functionCalls ?? [];
      if (!calls.length) {
        const hint = turn + 1 < maxTurns && recoveries < 2
          ? input.recoverStage?.(truncated ? "truncated" : "missing_call") : undefined;
        if (hint) {
          recoveries++;
          const previous = contents.at(-1)!;
          previous.parts = [...(previous.parts ?? []), { text: hint }];
          continue;
        }
        lastText = truncated ? "" : response.text ?? "";
        if (damagedText(lastText)) throw new AiError("invalid_output", "The response contains damaged text.");
        stop = truncated ? "output_limit" : "response";
        break;
      }
      toolCallCount += calls.length;
      if (toolCallCount > 32) throw new AiError("invalid_output", "The AI reached the maximum number of tool operations.");

      const modelContent = response.candidates?.[0]?.content;
      contents.push(modelContent ?? {
        role: "model",
        parts: calls.map((c) => ({ functionCall: { name: c.name, args: c.args } })),
      });

      const responseParts: Part[] = [];
      const extraImageParts: Part[] = [];
      for (const call of calls) {
        input.signal.throwIfAborted();
        const name = call.name ?? "unknown";
        const args = (call.args && typeof call.args === "object" ? call.args : {}) as Record<string, unknown>;
        const duplicate = call.id && executed.has(call.id);
        if (call.id) executed.add(call.id);
        const rawOutput = damagedText(JSON.stringify(args)) ? { ok: false, error: "Resend this operation with original UTF-8 labels." }
          : duplicate ? { ok: false, error: "Duplicate operation ID. Use the last accepted checkpoint." }
          : await input.onToolCall(name, args);
        const { _images, ...cleanOutput } = rawOutput as Record<string, unknown> & { _images?: ToolImageAttachment[] };
        responseParts.push({
          functionResponse: {
            id: call.id,
            name,
            response: cleanOutput,
          },
        });
        if (Array.isArray(_images)) {
          for (const img of _images) {
            if (img?.data && img?.mimeType) {
              extraImageParts.push(
                { text: `Model visual capture: ${img.name}` },
                { inlineData: { mimeType: img.mimeType, data: img.data } },
              );
            }
          }
        }
      }
      const checkpoint = input.checkpoint?.();
      if (checkpoint) {
        stop = checkpoint === "complete" ? "response" : "no_progress";
        break;
      }
      review = turn + 1 < maxTurns && !extraImageParts.length ? (await input.reviewParts?.()) ?? [] : [];
      contents.push({ role: "user", parts: [...responseParts, ...extraImageParts] });
    }
    input.signal.throwIfAborted();
  } catch (error) {
    if (error instanceof AiError) throw error;
    const result = classifyProviderError(error, input.signal.aborted);
    throw new ProviderAttemptError({ ...result, retryAfter: retryAfter ?? result.retryAfter });
  }

  return {
    summary: lastText,
    stop,
    tokensIn: totalIn || null,
    tokensOut: totalOut || null,
    thinkingTokens: totalThinking || null,
    model: input.model,
  };
}
