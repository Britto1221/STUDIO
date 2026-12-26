import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { getConversation } from "@/features/chat/store";
import { UUID_RE } from "@/features/projects/helpers";
import { getConversationModelPreference } from "@/features/librechat-integration/model-preferences";

export async function GET(
  _request: Request,
  context: { params: Promise<{ conversationId: string }> },
) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { conversationId } = await context.params;
  if (!UUID_RE.test(conversationId)) {
    return NextResponse.json({ error: "Invalid conversationId" }, { status: 400 });
  }

  const supabase = await supabaseServer();
  const convo = await getConversation(supabase, conversationId);
  if (!convo) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const preferredModel = await getConversationModelPreference(supabase, convo.id, convo.project_id);

  return NextResponse.json({
    conversationId: convo.id,
    title: convo.title || "New conversation",
    endpoint: "openAI",
    model: preferredModel,
    createdAt: convo.created_at,
    updatedAt: convo.updated_at,
    isArchived: convo.archived,
    projectId: convo.project_id,
  });
}
