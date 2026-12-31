import { randomUUID } from "node:crypto";
import { createSseLineParser } from "@/lib/chat/execution-contract";

export interface LibreChatStreamContext {
  conversationId: string;
  userMessageId: string;
  parentMessageId: string;
  assistantMessageId: string;
  userText: string;
  endpoint: string;
  model: string;
  sender?: string;
}

export function formatLibreChatSseEvent(payload: Record<string, unknown>): string {
  return `event: message\ndata: ${JSON.stringify(payload)}\n\n`;
}

export function buildCreatedFrame(ctx: LibreChatStreamContext): Record<string, unknown> {
  return {
    created: true,
    message: {
      messageId: ctx.userMessageId,
      conversationId: ctx.conversationId,
      parentMessageId: ctx.parentMessageId,
      text: ctx.userText,
      isCreatedByUser: true,
      sender: "User",
    },
  };
}

export function buildTextFrame(ctx: LibreChatStreamContext, accumulatedText: string): Record<string, unknown> {
  return {
    message: true,
    messageId: ctx.assistantMessageId,
    conversationId: ctx.conversationId,
    parentMessageId: ctx.userMessageId,
    text: accumulatedText,
  };
}

export function buildFinalFrame(
  ctx: LibreChatStreamContext,
  accumulatedText: string,
  opts?: { finishReason?: string | null; aborted?: boolean; error?: string | null },
): Record<string, unknown> {
  const isError = Boolean(opts?.error);
  const text = opts?.error ? opts.error : accumulatedText;
  const unfinished = Boolean(opts?.aborted || isError || opts?.finishReason === "length");
  return {
    final: true,
    ...(isError ? { error: true } : {}),
    ...(opts?.aborted ? { aborted: true } : {}),
    conversation: {
      conversationId: ctx.conversationId,
      title: (ctx.userText || "New Chat").slice(0, 54),
      endpoint: ctx.endpoint,
      model: ctx.model,
    },
    requestMessage: {
      messageId: ctx.userMessageId,
      conversationId: ctx.conversationId,
      parentMessageId: ctx.parentMessageId,
      text: ctx.userText,
      isCreatedByUser: true,
      sender: "User",
    },
    responseMessage: {
      messageId: ctx.assistantMessageId,
      conversationId: ctx.conversationId,
      parentMessageId: ctx.userMessageId,
      text,
      isCreatedByUser: false,
      sender: ctx.sender ?? ctx.model,
      model: ctx.model,
      endpoint: ctx.endpoint,
      unfinished,
      error: isError,
      content: isError
        ? [{ type: "error", error: text }]
        : [{ type: "text", text }],
    },
  };
}

/**
 * Incrementally translates Studio's OpenAI-compatible SSE stream (`choices[].delta.content`)
 * into LibreChat v0.9.0's `ResumableSSE` wire protocol (`created` → `message` → `final`).
 *
 * Streams progressively chunk-by-chunk without buffering the full assistant response.
 * Never exposes raw OpenAI SSE frames to the LibreChat client.
 */
export function translateOpenAiSseToLibreChatStream(
  upstreamBody: ReadableStream<Uint8Array>,
  ctx: LibreChatStreamContext,
  abortSignal?: AbortSignal,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const reader = upstreamBody.getReader();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let accumulated = "";
      let finishReason: string | null = null;
      let sawDone = false;
      let streamError: string | null = null;
      let closed = false;

      const emit = (payload: Record<string, unknown>) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(formatLibreChatSseEvent(payload)));
        } catch {
          closed = true;
        }
      };

      emit(buildCreatedFrame(ctx));

      const parser = createSseLineParser((rawPayload) => {
        if (rawPayload === "[DONE]") {
          sawDone = true;
          return;
        }
        try {
          const parsed = JSON.parse(rawPayload) as {
            error?: { message?: string } | string;
            choices?: Array<{
              delta?: { content?: string | null; role?: string };
              finish_reason?: string | null;
            }>;
          };
          if (parsed.error) {
            streamError =
              typeof parsed.error === "string"
                ? parsed.error
                : (parsed.error.message ?? "Provider error");
            return;
          }
          const choice = parsed.choices?.[0];
          if (choice?.finish_reason) finishReason = choice.finish_reason;
          const deltaText = choice?.delta?.content;
          if (typeof deltaText === "string" && deltaText.length > 0) {
            accumulated += deltaText;
            emit(buildTextFrame(ctx, accumulated));
          }
        } catch {
          // Ignore malformed partial SSE frame
        }
      });

      try {
        while (true) {
          if (abortSignal?.aborted) {
            await reader.cancel().catch(() => {});
            emit(buildFinalFrame(ctx, accumulated, { aborted: true }));
            break;
          }
          const { done, value } = await reader.read();
          if (done) break;
          parser.push(value);
          if (sawDone || streamError) {
            await reader.cancel().catch(() => {});
            break;
          }
        }
        parser.flush();
        if (!abortSignal?.aborted) {
          emit(
            buildFinalFrame(ctx, accumulated, {
              finishReason,
              error: streamError,
            }),
          );
        }
      } catch (err) {
        if (abortSignal?.aborted) {
          emit(buildFinalFrame(ctx, accumulated, { aborted: true }));
        } else {
          emit(
            buildFinalFrame(ctx, accumulated, {
              error: err instanceof Error ? err.message : "Stream interrupted",
            }),
          );
        }
      } finally {
        closed = true;
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
    async cancel() {
      await reader.cancel().catch(() => {});
    },
  });
}

export function createStreamContextFromBody(
  body: Record<string, unknown>,
  endpoint: string,
): LibreChatStreamContext {
  const convId =
    typeof body.conversationId === "string" && body.conversationId.trim() && body.conversationId !== "new"
      ? body.conversationId.trim()
      : randomUUID();
  const userMessageId =
    typeof body.messageId === "string" && body.messageId.trim()
      ? body.messageId.trim()
      : randomUUID();
  const parentMessageId =
    typeof body.parentMessageId === "string" && body.parentMessageId.trim()
      ? body.parentMessageId.trim()
      : "00000000-0000-0000-0000-000000000000";
  const model =
    typeof body.model === "string" && body.model.trim()
      ? body.model.trim()
      : "nvidia/nemotron-3-ultra-550b-a55b:free";
  const userText = typeof body.text === "string" ? body.text : "";

  return {
    conversationId: convId,
    userMessageId,
    parentMessageId,
    assistantMessageId: randomUUID(),
    userText,
    endpoint,
    model,
    sender: "Studio",
  };
}
