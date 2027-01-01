import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import {
  getAgentGenerationJobForUser,
  subscribeToAgentGenerationJob,
  subscribeToAgentGenerationJobFromSupabase,
} from "@/features/librechat-integration/generation-jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * LibreChat v0.9.0 Phase 2 of two-phase resumable agent streaming (Vercel + Supabase safe):
 * Checks same-instance in-memory job first for zero-latency delivery, then transparently
 * falls back to Supabase (`agent_generation_jobs` + `agent_generation_job_events`) under
 * strict RLS (`user_id = auth.uid()`) for cross-instance Vercel serverless requests.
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
  const localJob = getAgentGenerationJobForUser(streamId, user.id);

  if (localJob) {
    return new Response(subscribeToAgentGenerationJob(localJob), {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
        "X-Studio-Conversation-Id": localJob.conversationId,
        "X-Studio-Stream-Backend": "memory",
      },
    });
  }

  const supabase = await supabaseServer().catch(() => null);
  const remoteStream = await subscribeToAgentGenerationJobFromSupabase(
    supabase,
    streamId,
    user.id,
  );
  if (!remoteStream) {
    return NextResponse.json({ error: "Stream not found" }, { status: 404 });
  }

  return new Response(remoteStream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      "X-Studio-Stream-Backend": "supabase",
    },
  });
}
