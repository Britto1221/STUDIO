import {
  resolveOpenRouterModel,
  validateReasoningEffort,
  type OpenRouterModelEntry,
  type ReasoningEffortLevel,
} from "./registry";

export interface ContinuityMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  model?: string;
  attachments?: string[];
  artifactRefs?: string[];
}

export interface ConversationContinuityState {
  conversationId: string;
  projectId?: string;
  activeArtifactId?: string;
  designDecisions: string[];
  messages: ContinuityMessage[];
}

export interface PreparedModelRequest {
  conversationId: string;
  model: OpenRouterModelEntry;
  effort: ReasoningEffortLevel;
  projectId?: string;
  activeArtifactId?: string;
  contextMessages: Array<{ role: "user" | "assistant" | "system"; content: string }>;
  preservedArtifactRefs: string[];
  preservedAttachments: string[];
}

/**
 * Prepares a model-compatible request from Studio's canonical conversation state
 * without resetting history, attachments, project context, or artifact references
 * when switching between models.
 */
export function prepareModelContext(
  state: ConversationContinuityState,
  targetModelName: string,
  requestedEffort?: string,
  options: { maxRecentMessages?: number } = {},
): PreparedModelRequest {
  const model = resolveOpenRouterModel(targetModelName);
  if (!model) {
    throw new Error(`Unsupported model "${targetModelName}"`);
  }
  const effortCheck = validateReasoningEffort(model, requestedEffort);
  if (!effortCheck.ok) {
    throw new Error(effortCheck.error);
  }

  const maxRecent = options.maxRecentMessages ?? 24;
  const allMessages = state.messages;
  const preservedArtifactRefs = Array.from(
    new Set(allMessages.flatMap((m) => m.artifactRefs ?? []).concat(state.activeArtifactId ? [state.activeArtifactId] : [])),
  );
  const preservedAttachments = Array.from(new Set(allMessages.flatMap((m) => m.attachments ?? [])));

  const contextMessages: Array<{ role: "user" | "assistant" | "system"; content: string }> = [];

  if (allMessages.length > maxRecent) {
    const older = allMessages.slice(0, allMessages.length - maxRecent);
    const summaryParts = [
      `[Studio Context Summary: ${older.length} earlier turns]`,
      state.designDecisions.length ? `Decisions: ${state.designDecisions.join("; ")}` : "",
      preservedArtifactRefs.length ? `Artifacts: ${preservedArtifactRefs.join(", ")}` : "",
      preservedAttachments.length ? `Attachments: ${preservedAttachments.join(", ")}` : "",
    ].filter(Boolean);
    contextMessages.push({ role: "system", content: summaryParts.join(" | ") });
  }

  const recent = allMessages.slice(-maxRecent);
  for (const m of recent) {
    contextMessages.push({ role: m.role, content: m.content });
  }

  return {
    conversationId: state.conversationId,
    model,
    effort: effortCheck.effort,
    projectId: state.projectId,
    activeArtifactId: state.activeArtifactId,
    contextMessages,
    preservedArtifactRefs,
    preservedAttachments,
  };
}
