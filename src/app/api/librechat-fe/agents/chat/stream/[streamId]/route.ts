import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";
import {
  getAgentGenerationJobForUser,
  subscribeToAgentGenerationJob,
} from "@/features/librechat-integration/generation-jobs";

export const dynamic = "force-dynamic";

/**
 * LibreChat v0.9.0 Phase 2 of two-phase resumable agent streaming:
 * GET /api/agents/chat/stream/:streamId attaches to the authenticated owner's live
 * generation job and streams `event: message` (`created` → `message` → `final`) SSE frames.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ streamId: string }> },
) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { streamId } = await context.params;
  const job = getAgentGenerationJobForUser(streamId, user.id);
  if (!job) {
    return NextResponse.json({ error: "Stream not found" }, { status: 404 });
  }

  const sseStream = subscribeToAgentGenerationJob(job);
  return new Response(sseStream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      "X-Studio-Conversation-Id": job.conversationId,
    },
  });
}
