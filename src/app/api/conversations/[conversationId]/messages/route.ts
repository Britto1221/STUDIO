import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { isAllowedSameOrigin } from "@/lib/security/origin";
import { getConversation, getActiveBranchMessages, editMessageAndBranch } from "@/features/chat/store";
import { UUID_RE } from "@/features/projects/helpers";

const EditMessageRequest = z.object({
  messageId: z.uuid(),
  content: z.string().trim().min(1).max(8000),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ conversationId: string }> },
) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { conversationId } = await context.params;
  if (!UUID_RE.test(conversationId)) return NextResponse.json({ error: "Invalid conversation id" }, { status: 400 });
  const supabase = await supabaseServer();
  const conversation = await getConversation(supabase, conversationId);
  if (!conversation) return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  const messages = await getActiveBranchMessages(supabase, conversationId);
  return NextResponse.json({
    messages: messages.map((message) => ({
      id: message.id,
      role: message.role,
      content: message.content,
      attachments: message.attachments,
      blocks: message.blocks,
      toolCalls: message.tool_calls,
      errorCode: message.error_code,
      createdAt: message.created_at,
      parentMessageId: message.parent_message_id,
      branchId: message.branch_id,
      modelId: message.model_name,
      effort: message.reasoning_effort,
    })),
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ conversationId: string }> },
) {
  if (!isAllowedSameOrigin(request)) return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { conversationId } = await context.params;
  if (!UUID_RE.test(conversationId)) return NextResponse.json({ error: "Invalid conversation id" }, { status: 400 });
  const parsed = EditMessageRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid message edit" }, { status: 400 });
  const supabase = await supabaseServer();
  const edited = await editMessageAndBranch(supabase, {
    conversationId,
    originalMessageId: parsed.data.messageId,
    newContent: parsed.data.content,
  });
  if (!edited) return NextResponse.json({ error: "Could not create an edited conversation branch." }, { status: 404 });
  return NextResponse.json({ messageId: edited.id, branchId: edited.branch_id });
}
