import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin/auth";
import { listPromptInspectionSnapshots } from "@/lib/admin/inspector-store";
import { buildPromptInspectionSnapshot, isPromptInspectionAuthorized } from "@/lib/chat/prompt-inspector";
import { getChatAgentSystem, getEffectiveStudioPersonalitySystem } from "@/lib/chat/system-prompts";
import { listMemories } from "@/lib/memory/store";
import { buildMemoryCacheKey } from "@/lib/memory/conversation-memory";
import { DEFAULT_VERIFIED_CHAT_MODEL_ID } from "@/lib/chat/execution-contract";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const conversationId = url.searchParams.get("conversationId")?.trim() || undefined;
  const inspectorEnvEnabled = isPromptInspectionAuthorized();

  const recordedSnapshots = listPromptInspectionSnapshots(20);

  // Build an honest, clearly labeled local reconstructed preview using the real central compiler
  const allMemories = await listMemories(auth.supabase, { status: "active", limit: 50 });
  const globalMemories = allMemories
    .filter((m) => !m.sourceConversationId)
    .map((m) => ({
      id: m.id,
      category: "preference" as const,
      source: "global_memory",
      content: m.content,
      relevanceScore: m.importance,
    }));
  const conversationMemories = conversationId
    ? allMemories
        .filter((m) => m.sourceConversationId === conversationId)
        .map((m) => ({
          id: m.id,
          category: "conversational" as const,
          source: `conversation:${conversationId}`,
          content: m.content,
          relevanceScore: m.importance,
        }))
    : [];

  const systemPrompt = getChatAgentSystem();
  const preview = {
    ...buildPromptInspectionSnapshot({
      provider: "openrouter",
      modelId: DEFAULT_VERIFIED_CHAT_MODEL_ID,
      conversationId,
      cacheNamespace: conversationId ? buildMemoryCacheKey(auth.user.id, conversationId) : undefined,
      conversationSummary: null,
      restoredFromSession: conversationMemories.length > 0,
      systemPrompt,
      retrievedMemories: [...globalMemories, ...conversationMemories],
      globalMemories,
      conversationMemories,
      excludedMemoryCount: Math.max(0, allMemories.length - globalMemories.length - conversationMemories.length),
      conversationHistory: [],
      currentUserMessage: "[Preview only — no user message dispatched]",
      finalMessages: [
        { role: "system", content: systemPrompt },
        ...(globalMemories.length > 0
          ? [{ role: "system" as const, content: `GLOBAL MEMORY:\n${globalMemories.map((m) => `- ${m.content}`).join("\n")}` }]
          : []),
        ...(conversationMemories.length > 0
          ? [{ role: "system" as const, content: `CONVERSATION MEMORY:\n${conversationMemories.map((m) => `- ${m.content}`).join("\n")}` }]
          : []),
      ],
    }),
    id: "local-preview",
    source: "local_preview" as const,
    personalityLength: getEffectiveStudioPersonalitySystem().length,
  };

  return NextResponse.json(
    {
      inspectorEnvEnabled,
      liveSnapshotCount: recordedSnapshots.length,
      snapshots: recordedSnapshots,
      localPreview: preview,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
