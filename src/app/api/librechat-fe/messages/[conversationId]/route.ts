import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { getConversationWithMessages } from "@/features/chat/store";
import { UUID_RE } from "@/features/projects/helpers";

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
  const loaded = await getConversationWithMessages(supabase, conversationId);
  if (!loaded?.conversation) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json(
    loaded.messages.map((m, idx) => ({
      messageId: m.id,
      conversationId: m.conversation_id,
      parentMessageId: idx === 0 ? "00000000-0000-0000-0000-000000000000" : loaded.messages[idx - 1].id,
      text: m.content,
      sender: m.role === "user" ? "User" : "Studio",
      isCreatedByUser: m.role === "user",
      createdAt: m.created_at,
      attachments: m.attachments,
    })),
  );
}
