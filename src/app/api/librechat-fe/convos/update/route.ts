import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { updateConversation } from "@/features/chat/store";
import { UUID_RE } from "@/features/projects/helpers";

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    arg?: { conversationId?: string; title?: string; isArchived?: boolean; model?: string };
    conversationId?: string;
    title?: string;
    isArchived?: boolean;
    model?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const payload = body.arg ?? body;
  const conversationId = payload.conversationId ?? "";
  if (!UUID_RE.test(conversationId)) {
    return NextResponse.json({ error: "Invalid conversationId" }, { status: 400 });
  }

  const supabase = await supabaseServer();
  const updated = await updateConversation(supabase, conversationId, {
    ...(payload.title !== undefined ? { title: payload.title } : {}),
    ...(payload.isArchived !== undefined ? { archived: payload.isArchived } : {}),
    ...(payload.model !== undefined ? { model_id: payload.model } : {}),
  });

  if (!updated) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({
    conversationId: updated.id,
    title: updated.title,
    isArchived: updated.archived,
    model: updated.model_id,
  });
}
