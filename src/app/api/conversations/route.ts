import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/env";
import { isAllowedSameOrigin } from "@/lib/security/origin";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { deleteConversation, listConversations, updateConversation } from "@/features/chat/store";

const PatchConversation = z.object({
  id: z.uuid(),
  title: z.string().trim().min(1).max(160).optional(),
  archived: z.boolean().optional(),
});

export async function GET() {
  if (!isSupabaseConfigured()) return NextResponse.json({ conversations: [] });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const sb = await supabaseServer();
  const conversations = await listConversations(sb);
  return NextResponse.json({ conversations });
}

export async function PATCH(request: Request) {
  if (!isAllowedSameOrigin(request)) return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  if (!isSupabaseConfigured()) return NextResponse.json({ ok: false }, { status: 400 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const raw = await request.json().catch(() => null);
  const parsed = PatchConversation.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Invalid conversation update payload" }, { status: 400 });
  const sb = await supabaseServer();
  const updated = await updateConversation(sb, parsed.data.id, {
    title: parsed.data.title,
    archived: parsed.data.archived,
  });
  return NextResponse.json({ conversation: updated });
}

export async function DELETE(request: Request) {
  if (!isAllowedSameOrigin(request)) return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  if (!isSupabaseConfigured()) return NextResponse.json({ ok: true });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const url = new URL(request.url);
  const id = z.uuid().safeParse(url.searchParams.get("id"));
  if (!id.success) return NextResponse.json({ error: "Invalid conversation id" }, { status: 400 });
  const sb = await supabaseServer();
  const ok = await deleteConversation(sb, id.data);
  return NextResponse.json({ ok });
}
