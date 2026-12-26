import { requireUser } from "@/lib/supabase/server";
import { LibreChatStudioShell } from "@/components/librechat/librechat-studio-shell";

export const dynamic = "force-dynamic";

export default async function AppHomePage({
  searchParams,
}: {
  searchParams: Promise<{ c?: string | string[] }>;
}) {
  await requireUser();
  const { c } = await searchParams;
  const initialConversationId = typeof c === "string" ? c : undefined;
  return <LibreChatStudioShell initialConversationId={initialConversationId} />;
}
