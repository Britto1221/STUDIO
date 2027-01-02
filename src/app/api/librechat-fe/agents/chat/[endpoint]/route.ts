import { NextResponse, after } from "next/server";
import { randomUUID } from "node:crypto";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { createConversation } from "@/features/chat/store";
import { UUID_RE } from "@/features/projects/helpers";
import { POST as handleAskPost } from "@/app/api/librechat-fe/ask/[endpoint]/route";
import {
  createStreamContextFromBody,
  translateOpenAiSseToLibreChatStream,
} from "@/features/librechat-integration/sse-adapter";
import { startAgentGenerationJob } from "@/features/librechat-integration/generation-jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * LibreChat v0.9.0 Phase 1 of two-phase resumable agent streaming (Vercel + Supabase safe):
 * POST /api/agents/chat/:endpoint registers the generation job and immediately returns JSON
 * `{ streamId, conversationId, status: "started", generationCreatedAt }` BEFORE awaiting
 * the full architectural generation. The upstream `handleAskPost` runs asynchronously inside
 * Next.js `after()` so slow v2 revisions never hit a Vercel 504 timeout on POST.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ endpoint: string }> },
) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { endpoint } = await context.params;
  let parsedBody: Record<string, unknown> = {};
  let rawText = "";
  try {
    rawText = await request.text();
    parsedBody = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const supabase = await supabaseServer().catch(() => null);
  const rawConvoId = typeof parsedBody.conversationId === "string" ? parsedBody.conversationId.trim() : "";
  const requestedModel =
    (typeof parsedBody.model === "string" && parsedBody.model.trim()) ||
    (typeof parsedBody.modelName === "string" && parsedBody.modelName.trim()) ||
    null;
  const requestedProjectId = typeof parsedBody.projectId === "string" && UUID_RE.test(parsedBody.projectId.trim())
    ? parsedBody.projectId.trim()
    : null;
  const requestedText = typeof parsedBody.text === "string" ? parsedBody.text.trim() : "";

  // Handle clients that omit conversationId, send "new", or send a non-persisted UUID.
  if (supabase) {
    let needsCreate = !rawConvoId || rawConvoId === "new" || !UUID_RE.test(rawConvoId);
    if (!needsCreate) {
      const { data: existing } = await supabase
        .from("conversations")
        .select("id")
        .eq("id", rawConvoId)
        .maybeSingle();
      if (!existing) needsCreate = true;
    }
    if (needsCreate) {
      const created = await createConversation(supabase, {
        title: requestedText ? requestedText.slice(0, 54) : "New conversation",
        projectId: requestedProjectId,
        modelId: requestedModel,
      }).catch(() => null);
      if (created?.id) {
        parsedBody.conversationId = created.id;
        rawText = JSON.stringify(parsedBody);
      }
    }
  }

  const streamCtx = createStreamContextFromBody(parsedBody, endpoint || "Studio");
  const effectiveStreamId = streamCtx.conversationId || randomUUID();
  const forwardReq = new Request(request.url, {
    method: "POST",
    headers: request.headers,
    body: rawText,
  });

  const encoder = new TextEncoder();
  const deferredStream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emitErrorEvent = (message: string) => {
        try {
          const payload = JSON.stringify({
            event: "on_error",
            error: message,
            message,
            data: { message, error: message },
          });
          controller.enqueue(encoder.encode(`event: error\ndata: ${payload}\n\n`));
          controller.enqueue(
            encoder.encode(
              `event: message\ndata: ${JSON.stringify({
                final: true,
                conversation: { conversationId: streamCtx.conversationId },
                requestMessage: { messageId: streamCtx.userMessageId, isCreatedByUser: true },
                responseMessage: {
                  messageId: streamCtx.assistantMessageId,
                  parentMessageId: streamCtx.userMessageId,
                  conversationId: streamCtx.conversationId,
                  sender: "Studio",
                  text: message,
                  content: [{ type: "text", text: message }],
                  error: true,
                  isCreatedByUser: false,
                },
              })}\n\n`,
            ),
          );
        } catch {
          // stream already closed
        }
      };

      try {
        const upstream = await handleAskPost(forwardReq);
        if (!upstream.ok || !upstream.body) {
          let message = `Studio request failed (${upstream.status}).`;
          try {
            const txt = await upstream.text();
            const j = JSON.parse(txt) as { error?: string | { message?: string } };
            if (typeof j.error === "string") message = j.error;
            else if (j.error?.message) message = j.error.message;
          } catch {
            // keep default error message
          }
          emitErrorEvent(message);
          controller.close();
          return;
        }

        const upstreamConversationId = upstream.headers.get("X-Studio-Conversation-Id")?.trim();
        const alignedCtx = upstreamConversationId
          ? { ...streamCtx, conversationId: upstreamConversationId }
          : streamCtx;

        const translated = translateOpenAiSseToLibreChatStream(upstream.body, alignedCtx);
        const reader = translated.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          controller.enqueue(value);
        }
        controller.close();
      } catch (err) {
        const message = err instanceof Error ? err.message : "Studio generation failed unexpectedly.";
        emitErrorEvent(message);
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
  });

  const job = startAgentGenerationJob({
    userId: user.id,
    conversationId: streamCtx.conversationId,
    stream: deferredStream,
    streamId: effectiveStreamId,
    supabase,
    scheduleBackgroundTask: (task) => after(task),
  });

  const outHeaders = new Headers({
    "Cache-Control": "no-store",
    "X-Studio-Conversation-Id": streamCtx.conversationId,
  });

  return NextResponse.json(
    {
      streamId: job.streamId,
      conversationId: job.conversationId,
      status: "started",
      generationCreatedAt: job.createdAt,
    },
    { status: 200, headers: outHeaders },
  );
}
