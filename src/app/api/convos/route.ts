import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { listConversations } from "@/features/chat/store";
import { getConversationModelPreference } from "@/features/librechat-integration/model-preferences";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const pageNumber = searchParams.get("pageNumber") ?? "1";
  const isArchived = searchParams.get("isArchived") === "true";

  const supabase = await supabaseServer();
  const rows = await listConversations(supabase, 30);
  const filtered = rows.filter((c) => Boolean(c.archived) === isArchived);

  const conversations = await Promise.all(
    filtered.map(async (c) => ({
      conversationId: c.id,
      title: c.title || "New conversation",
      endpoint: "openAI",
      model: await getConversationModelPreference(supabase, c.id, c.project_id),
      createdAt: c.created_at,
      updatedAt: c.updated_at,
      isArchived: c.archived,
      projectId: c.project_id,
    })),
  );

  return NextResponse.json({
    conversations,
    pageNumber,
    pageSize: 30,
    pages: 1,
  });
}
