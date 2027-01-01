import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { listConversations } from "@/features/chat/store";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const search = new URL(request.url).searchParams.get("search")?.trim().toLowerCase() ?? "";
  const supabase = await supabaseServer();
  const allRows = await listConversations(supabase, 50);
  const rows = search
    ? allRows.filter((c) => (c.title || "").toLowerCase().includes(search))
    : allRows;

  return NextResponse.json({
    conversations: rows.map((c) => ({
      conversationId: c.id,
      title: c.title || "New conversation",
      endpoint: "Studio",
      model: c.model_id ?? "nvidia/nemotron-3-ultra-550b-a55b:free",
      createdAt: c.created_at,
      updatedAt: c.updated_at,
      isArchived: c.archived,
      projectId: c.project_id,
    })),
    pageNumber: "1",
    pageSize: 30,
    pages: 1,
  });
}
