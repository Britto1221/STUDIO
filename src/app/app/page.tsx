import { requireUser } from "@/lib/supabase/server";
import { ChatWorkspace } from "@/components/chat/chat-workspace";
import { getConversationWithMessages, listArtifacts } from "@/features/chat/store";
import { GenUiBlock, ToolCallSummary, ChatAttachment, type ChatMessageView } from "@/lib/chat/schema";
import { Geometry } from "@/lib/vision/schemas";

export const dynamic = "force-dynamic";

export default async function AppHomePage({
  searchParams,
}: {
  searchParams: Promise<{ c?: string }>;
}) {
  const { user, supabase } = await requireUser();
  const { c: conversationParam } = await searchParams;

  const [{ data: profile }, loaded] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
    conversationParam ? getConversationWithMessages(supabase, conversationParam) : Promise.resolve(null),
  ]);

  const initialMessages: ChatMessageView[] = (loaded?.messages ?? []).map((row) => ({
    id: row.id,
    role: row.role,
    content: row.content,
    attachments: Array.isArray(row.attachments)
      ? row.attachments.flatMap((a) => {
          const parsed = ChatAttachment.safeParse(a);
          return parsed.success ? [parsed.data] : [];
        })
      : [],
    blocks: Array.isArray(row.blocks)
      ? row.blocks.flatMap((b) => {
          const parsed = GenUiBlock.safeParse(b);
          return parsed.success ? [parsed.data] : [];
        })
      : [],
    toolCalls: Array.isArray(row.tool_calls)
      ? row.tool_calls.flatMap((t) => {
          const parsed = ToolCallSummary.safeParse(t);
          return parsed.success ? [parsed.data] : [];
        })
      : [],
    errorCode: row.error_code,
    createdAt: row.created_at,
  }));

  let initialActiveGeometry: Geometry | null = null;
  let initialActiveTitle: string | undefined;
  let initialActiveArtifactId: string | undefined;

  if (loaded?.conversation?.id) {
    const models = await listArtifacts(supabase, {
      conversationId: loaded.conversation.id,
      kind: "3d_model",
      limit: 1,
    });
    if (models[0]?.payload) {
      const candidate = (models[0].payload as { geometry?: unknown }).geometry ?? models[0].payload;
      const parsed = Geometry.safeParse(candidate);
      if (parsed.success) {
        initialActiveGeometry = parsed.data;
        initialActiveTitle = models[0].title;
        initialActiveArtifactId = models[0].id;
      }
    }
  }

  return (
    <ChatWorkspace
      key={loaded?.conversation?.id ?? "new"}
      initialConversationId={loaded?.conversation?.id}
      initialMessages={initialMessages}
      initialActiveGeometry={initialActiveGeometry}
      initialActiveTitle={initialActiveTitle}
      initialActiveArtifactId={initialActiveArtifactId}
      userName={profile?.display_name ?? null}
      userId={user.id}
    />
  );
}
