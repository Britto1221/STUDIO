import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { deleteConversation, getConversation } from "@/features/chat/store";
import { UUID_RE } from "@/features/projects/helpers";
import { DEFAULT_VERIFIED_CHAT_MODEL_ID } from "@/lib/chat/execution-contract";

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

  return NextResponse.json({
    conversationId: convo.id,
    title: convo.title || "New conversation",
    endpoint: "Studio",
    model: convo.model_id ?? DEFAULT_VERIFIED_CHAT_MODEL_ID,
    createdAt: convo.created_at,
    updatedAt: convo.updated_at,
    isArchived: convo.archived,
    projectId: convo.project_id,
  });
}

export async function DELETE(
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
  const ok = await deleteConversation(supabase, conversationId);
  if (!ok) {
    return NextResponse.json({ error: "Failed to delete conversation" }, { status: 500 });
  }

  return NextResponse.json({ acknowledged: true, deletedCount: 1, conversationId });
}
