import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { getConversation } from "@/features/chat/store";
import { UUID_RE } from "@/features/projects/helpers";
import { abortActiveGeneration, recordCrossInstanceAbort } from "@/features/librechat-integration/active-generations";

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { abortKey?: string; conversationId?: string; generationId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const conversationId = body.conversationId ?? body.abortKey?.split(":")[0] ?? "";
  if (!UUID_RE.test(conversationId)) {
    return NextResponse.json({ error: "Invalid conversationId" }, { status: 400 });
  }

  const supabase = await supabaseServer();
  const convo = await getConversation(supabase, conversationId);
  if (!convo) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const aborted = abortActiveGeneration(user.id, conversationId, {
    generationId: body.generationId,
    abortKey: body.abortKey,
  });
  const remoteSignaled = await recordCrossInstanceAbort(supabase, conversationId, body.generationId);
  return NextResponse.json({
    aborted: true,
    activeStreamAborted: aborted,
    remoteAbortSignaled: remoteSignaled,
    conversationId,
  });
}
