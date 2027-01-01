import { NextResponse, after } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { POST as handleAskPost } from "@/app/api/librechat-fe/ask/[endpoint]/route";
import {
  createStreamContextFromBody,
  translateOpenAiSseToLibreChatStream,
} from "@/features/librechat-integration/sse-adapter";
import { startAgentGenerationJob } from "@/features/librechat-integration/generation-jobs";
import { copyRoutingTraceHeaders } from "@/lib/chat/execution-contract";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * LibreChat v0.9.0 Phase 1 of two-phase resumable agent streaming (Vercel + Supabase safe):
 * POST /api/agents/chat/:endpoint starts the authoritative Studio generation job,
 * persists transient events to Supabase when migrated, and immediately returns JSON
 * `{ streamId, conversationId, status: "started", generationCreatedAt }`.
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

  const streamCtx = createStreamContextFromBody(parsedBody, endpoint || "Studio");
  const forwardReq = new Request(request.url, {
    method: "POST",
    headers: request.headers,
    body: rawText,
  });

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
    return NextResponse.json({ error: message }, { status: upstream.status || 502 });
  }

  const upstreamConversationId = upstream.headers.get("X-Studio-Conversation-Id")?.trim();
  const alignedCtx = upstreamConversationId
    ? { ...streamCtx, conversationId: upstreamConversationId }
    : streamCtx;

  const supabase = await supabaseServer().catch(() => null);
  const translatedStream = translateOpenAiSseToLibreChatStream(upstream.body, alignedCtx);
  const job = startAgentGenerationJob({
    userId: user.id,
    conversationId: alignedCtx.conversationId,
    stream: translatedStream,
    streamId: alignedCtx.conversationId,
    supabase,
    scheduleBackgroundTask: (task) => after(task),
  });

  const outHeaders = new Headers({
    "Cache-Control": "no-store",
    "X-Studio-Conversation-Id": alignedCtx.conversationId,
  });
  copyRoutingTraceHeaders(upstream.headers, outHeaders);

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
