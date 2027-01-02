import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { deleteConversation, listConversations } from "@/features/chat/store";
import { UUID_RE } from "@/features/projects/helpers";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const params = new URL(request.url).searchParams;
  const search = params.get("search")?.trim().toLowerCase() ?? "";
  const projectId = params.get("projectId")?.trim() ?? "";
  const isArchivedParam = params.get("isArchived");
  const pinnedParam = params.get("pinned");
  if (pinnedParam === "true") {
    return NextResponse.json({ conversations: [], pageNumber: "1", pageSize: 30, pages: 1 });
  }
  const supabase = await supabaseServer();
  let rows = await listConversations(supabase, 100);
  if (projectId === "unassigned" || projectId === "none" || projectId === "null") {
    rows = rows.filter((c) => !c.project_id);
  } else if (projectId) {
    rows = rows.filter((c) => c.project_id === projectId);
  }
  if (isArchivedParam === "true") {
    rows = rows.filter((c) => c.archived);
  } else if (isArchivedParam === "false") {
    rows = rows.filter((c) => !c.archived);
  }
  if (search) {
    rows = rows.filter((c) => (c.title || "").toLowerCase().includes(search));
  }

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

export async function DELETE(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { arg?: { conversationId?: string }; conversationId?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const conversationId = (body.arg?.conversationId ?? body.conversationId ?? "").trim();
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
