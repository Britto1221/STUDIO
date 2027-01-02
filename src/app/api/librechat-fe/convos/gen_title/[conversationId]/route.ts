import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { getConversation } from "@/features/chat/store";

export async function GET(
  _request: Request,
  context: { params: Promise<{ conversationId: string }> },
) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { conversationId } = await context.params;
  const supabase = await supabaseServer();
  const convo = await getConversation(supabase, conversationId).catch(() => null);
  return NextResponse.json({ title: convo?.title ?? "New conversation" });
}
