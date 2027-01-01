import type { ChatMessageRow } from "@/types/db";

type ModelConfigMessage = Pick<ChatMessageRow, "role" | "is_active_branch" | "model_name" | "reasoning_effort">;

/** Restore the last model and effort actually used on the selected conversation branch. */
export function getActiveConversationModelConfig(
  messages: readonly ModelConfigMessage[],
) {
  const activeAssistantMessages = messages.filter(
    (message) => message.role === "assistant" && message.is_active_branch !== false,
  );
  const latestWithModel = [...activeAssistantMessages].reverse().find((message) => message.model_name);
  const latestWithEffort = [...activeAssistantMessages].reverse().find((message) => message.reasoning_effort);

  return {
    modelId: latestWithModel?.model_name ?? undefined,
    effort: latestWithEffort?.reasoning_effort ?? undefined,
  };
}
