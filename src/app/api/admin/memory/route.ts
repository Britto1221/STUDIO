import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin/auth";
import { persistAdminAudit } from "@/lib/admin/audit-log";
import { listMemories } from "@/lib/memory/store";
import { buildMemoryCacheKey } from "@/lib/memory/conversation-memory";

export const dynamic = "force-dynamic";

const runtimeClosedSet = new Set<string>();

export async function GET(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const { user, supabase } = auth;
  const url = new URL(request.url);
  const conversationId = url.searchParams.get("conversationId")?.trim() || "";
  const search = url.searchParams.get("search")?.trim() || "";
  const scope = url.searchParams.get("scope")?.trim() || "all";

  const [allMemories, conversationsRes] = await Promise.all([
    listMemories(supabase, { search: search || undefined, limit: 200 }),
    supabase
      .from("conversations")
      .select("id,title,updated_at,created_at,project_id")
      .order("updated_at", { ascending: false })
      .limit(50),
  ]);

  const conversations = (conversationsRes.data ?? []).map((c) => {
    const row = c as {
      id: string;
      title?: string | null;
      updated_at?: string;
      created_at?: string;
      project_id?: string | null;
    };
    const ns = buildMemoryCacheKey(user.id, row.id);
    return {
      id: row.id,
      title: row.title || "Untitled conversation",
      updatedAt: row.updated_at ?? row.created_at ?? null,
      projectId: row.project_id ?? null,
      cacheNamespace: ns,
      runtimeState: runtimeClosedSet.has(ns) ? "cleared" : "active",
    };
  });

  // Strict scope separation: never expose another conversation's memories when inspecting one.
  const globalMemories = allMemories.filter((m) => !m.sourceConversationId);
  const conversationMemories = conversationId
    ? allMemories.filter((m) => m.sourceConversationId === conversationId)
    : allMemories.filter((m) => Boolean(m.sourceConversationId));

  const visibleMemories =
    scope === "global"
      ? globalMemories
      : scope === "conversation"
        ? conversationMemories
        : conversationId
          ? [...globalMemories, ...conversationMemories]
          : allMemories;

  return NextResponse.json(
    {
      scope,
      selectedConversationId: conversationId || null,
      counts: {
        total: allMemories.length,
        global: globalMemories.length,
        conversation: conversationMemories.length,
        activeNamespaces: conversations.filter((c) => c.runtimeState === "active").length,
      },
      globalMemories,
      conversationMemories,
      visibleMemories,
      conversations,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  let body: { action?: string; memoryId?: string; content?: string; conversationId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (body.action === "close_runtime" && body.conversationId) {
    const ns = buildMemoryCacheKey(auth.user.id, body.conversationId);
    runtimeClosedSet.add(ns);
    await persistAdminAudit(auth.supabase, auth.user.id, {
      actor: auth.user.email ?? auth.user.id,
      action: "memory.runtime.clear",
      target: ns,
      summary: "Cleared transient runtime memory context (persisted memories preserved).",
    });
    return NextResponse.json({ ok: true, cacheNamespace: ns, runtimeState: "cleared" });
  }

  if (body.action === "restore_runtime" && body.conversationId) {
    const ns = buildMemoryCacheKey(auth.user.id, body.conversationId);
    runtimeClosedSet.delete(ns);
    await persistAdminAudit(auth.supabase, auth.user.id, {
      actor: auth.user.email ?? auth.user.id,
      action: "memory.runtime.restore",
      target: ns,
      summary: "Restored runtime memory namespace.",
    });
    return NextResponse.json({ ok: true, cacheNamespace: ns, runtimeState: "active" });
  }

  if (!body.memoryId || !body.content?.trim()) {
    return NextResponse.json({ error: "memoryId and non-empty content are required." }, { status: 400 });
  }

  const { data, error } = await auth.supabase
    .from("conversational_memories")
    .update({ content: body.content.trim(), updated_at: new Date().toISOString() })
    .eq("id", body.memoryId)
    .select("id,content,updated_at")
    .maybeSingle();

  if (error || !data) {
    return NextResponse.json({ error: "Could not update memory record." }, { status: 404 });
  }

  await persistAdminAudit(auth.supabase, auth.user.id, {
    actor: auth.user.email ?? auth.user.id,
    action: "memory.update",
    target: body.memoryId,
    summary: "Updated persisted memory record.",
  });

  return NextResponse.json({ ok: true, memory: data });
}

export async function DELETE(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const memoryId = url.searchParams.get("memoryId")?.trim();
  if (!memoryId) {
    return NextResponse.json({ error: "memoryId query param is required." }, { status: 400 });
  }

  const { error } = await auth.supabase
    .from("conversational_memories")
    .delete()
    .eq("id", memoryId);

  if (error) {
    return NextResponse.json({ error: "Failed to delete memory record." }, { status: 500 });
  }

  await persistAdminAudit(auth.supabase, auth.user.id, {
    actor: auth.user.email ?? auth.user.id,
    action: "memory.delete",
    target: memoryId,
    summary: "Deleted persisted memory record.",
  });

  return NextResponse.json({ ok: true, deletedId: memoryId });
}
