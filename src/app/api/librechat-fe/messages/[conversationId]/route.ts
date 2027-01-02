import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { getConversationWithMessages } from "@/features/chat/store";
import { UUID_RE } from "@/features/projects/helpers";

export async function GET(
  request: Request,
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
  const url = new URL(request.url);
  const branchOnly = url.searchParams.get("branch") === "active";
  const loaded = await getConversationWithMessages(supabase, conversationId);
  if (!loaded?.conversation) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const rows = branchOnly
    ? loaded.messages.filter((m) => m.is_active_branch !== false)
    : loaded.messages;

  return NextResponse.json(
    rows.map((m, idx) => ({
      messageId: m.id,
      conversationId: m.conversation_id,
      parentMessageId:
        m.parent_message_id ??
        (idx === 0 ? "00000000-0000-0000-0000-000000000000" : rows[idx - 1].id),
      branchId: m.branch_id ?? null,
      isActiveBranch: m.is_active_branch ?? true,
      model: m.model_name ?? null,
      reasoningEffort: m.reasoning_effort ?? null,
      status: m.status ?? "completed",
      text: m.content,
      sender: m.role === "user" ? "User" : "Studio",
      isCreatedByUser: m.role === "user",
      createdAt: m.created_at,
      attachments: m.attachments,
      files: m.attachments,
    })),
  );
}
