import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { getConversation, updateConversation } from "@/features/chat/store";
import { UUID_RE } from "@/features/projects/helpers";
import {
  getConversationModelPreference,
  setConversationModelPreference,
} from "@/features/librechat-integration/model-preferences";
import { resolveOpenRouterModel } from "@/lib/openrouter/registry";

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { arg?: { conversationId?: string; title?: string; isArchived?: boolean; model?: string } };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const conversationId = body.arg?.conversationId ?? "";
  if (!UUID_RE.test(conversationId)) {
    return NextResponse.json({ error: "Invalid conversationId" }, { status: 400 });
  }

  if (body.arg?.model !== undefined && !resolveOpenRouterModel(body.arg.model)) {
    return NextResponse.json({ error: `Unsupported model: ${body.arg.model}` }, { status: 400 });
  }

  const supabase = await supabaseServer();
  const hasDbPatch = body.arg?.title !== undefined || body.arg?.isArchived !== undefined;
  const convo = hasDbPatch
    ? await updateConversation(supabase, conversationId, {
        ...(body.arg?.title !== undefined ? { title: body.arg.title } : {}),
        ...(body.arg?.isArchived !== undefined ? { archived: body.arg.isArchived } : {}),
      })
    : await getConversation(supabase, conversationId);

  if (!convo) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (body.arg?.model !== undefined) {
    const saved = await setConversationModelPreference(supabase, conversationId, body.arg.model);
    if (!saved.ok) {
      return NextResponse.json({ error: saved.error }, { status: 400 });
    }
  }

  const preferredModel = await getConversationModelPreference(supabase, convo.id, convo.project_id);

  return NextResponse.json({
    conversationId: convo.id,
    title: convo.title || "New conversation",
    endpoint: "openAI",
    model: preferredModel,
    createdAt: convo.created_at,
    updatedAt: convo.updated_at,
    isArchived: convo.archived,
    projectId: convo.project_id,
  });
}
