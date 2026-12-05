import "server-only";
import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { deleteConversation, listConversations, updateConversation } from "@/features/chat/store";

export async function GET() {
  if (!isSupabaseConfigured()) return NextResponse.json({ conversations: [] });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const sb = await supabaseServer();
  const conversations = await listConversations(sb);
  return NextResponse.json({ conversations });
}

export async function PATCH(request: Request) {
  if (!isSupabaseConfigured()) return NextResponse.json({ ok: false }, { status: 400 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { id?: string; title?: string; archived?: boolean } | null;
  if (!body?.id) return NextResponse.json({ error: "Missing conversation id" }, { status: 400 });
  const sb = await supabaseServer();
  const updated = await updateConversation(sb, body.id, {
    title: body.title,
    archived: body.archived,
  });
  return NextResponse.json({ conversation: updated });
}

export async function DELETE(request: Request) {
  if (!isSupabaseConfigured()) return NextResponse.json({ ok: true });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing conversation id" }, { status: 400 });
  const sb = await supabaseServer();
  const ok = await deleteConversation(sb, id);
  return NextResponse.json({ ok });
}
