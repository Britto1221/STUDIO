import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { isAllowedSameOrigin } from "@/lib/security/origin";
import { switchConversationBranch } from "@/features/chat/store";
import { UUID_RE } from "@/features/projects/helpers";

const SwitchBranchRequest = z.object({ messageId: z.uuid() });

export async function POST(
  request: Request,
  context: { params: Promise<{ conversationId: string }> },
) {
  if (!isAllowedSameOrigin(request)) return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { conversationId } = await context.params;
  if (!UUID_RE.test(conversationId)) return NextResponse.json({ error: "Invalid conversation id" }, { status: 400 });
  const parsed = SwitchBranchRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid branch selection" }, { status: 400 });
  const supabase = await supabaseServer();
  const messages = await switchConversationBranch(supabase, conversationId, parsed.data.messageId);
  if (!messages.length) return NextResponse.json({ error: "Could not switch to this conversation branch." }, { status: 404 });
  return NextResponse.json({ messages });
}
