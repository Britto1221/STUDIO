import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { deleteConversation } from "@/features/chat/store";
import { UUID_RE } from "@/features/projects/helpers";

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { arg?: { conversationId?: string } };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const conversationId = body.arg?.conversationId ?? "";
  if (!UUID_RE.test(conversationId)) {
    return NextResponse.json({ error: "Invalid conversationId" }, { status: 400 });
  }

  const supabase = await supabaseServer();
  const deleted = await deleteConversation(supabase, conversationId);
  if (!deleted) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({ acknowledged: true, deletedCount: 1 });
}
