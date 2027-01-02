import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { getAgentGenerationJobForUser } from "@/features/librechat-integration/generation-jobs";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ streamId: string }> },
) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { streamId } = await context.params;
  const localJob = getAgentGenerationJobForUser(streamId, user.id);
  if (localJob) {
    const active = localJob.status === "active" && !localJob.done;
    return NextResponse.json(
      {
        streamId: localJob.streamId,
        conversationId: localJob.conversationId,
        status: active ? "active" : localJob.status,
        active,
        generationCreatedAt: localJob.createdAt,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const supabase = await supabaseServer().catch(() => null);
  if (supabase) {
    try {
      const { data } = await supabase
        .from("agent_generation_jobs")
        .select("id,conversation_id,status,created_at,expires_at")
        .eq("id", streamId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (data) {
        const row = data as {
          id: string;
          conversation_id: string;
          status: string;
          created_at: string;
          expires_at: string;
        };
        const notExpired = new Date(row.expires_at).getTime() > Date.now();
        const active = row.status === "active" && notExpired;
        return NextResponse.json(
          {
            streamId: row.id,
            conversationId: row.conversation_id,
            status: active ? "active" : row.status === "active" ? "error" : row.status,
            active,
            generationCreatedAt: new Date(row.created_at).getTime(),
          },
          { headers: { "Cache-Control": "no-store" } },
        );
      }
    } catch {
      // ignore if table not migrated
    }
  }

  return NextResponse.json(
    { streamId, status: "idle", active: false },
    { headers: { "Cache-Control": "no-store" } },
  );
}
