import {
  assembleContext,
  type ContextDiagnostics,
  type ProjectContextInput,
  type SceneContextInput,
  type ConversationalMemoryContextInput,
} from "@/lib/context-engine";
import type { ConversationBrief } from "@/lib/context-engine/conversation-brief";
import type { OpenRouterContentPart } from "./adapter";
import {
  resolveOpenRouterModel,
  validateReasoningEffort,
  type OpenRouterModelEntry,
  type ReasoningEffortLevel,
} from "./registry";

export interface ContinuityMessage {
  id: string;
  parentMessageId?: string | null;
  branchId?: string | null;
  isActiveBranch?: boolean;
  role: "user" | "assistant" | "system";
  content: string | OpenRouterContentPart[];
  createdAt?: string;
  model?: string;
  attachments?: string[];
  artifactRefs?: string[];
  isToolResult?: boolean;
}

export interface ConversationContinuityState {
  conversationId: string;
  userId?: string;
  projectId?: string;
  activeArtifactId?: string;
  designDecisions: string[];
  project?: ProjectContextInput;
  scene?: SceneContextInput;
  messages: ContinuityMessage[];
  memories?: ConversationalMemoryContextInput[];
  conversationBrief?: ConversationBrief | null;
}

export interface PreparedModelRequest {
  conversationId: string;
  model: OpenRouterModelEntry;
  effort: ReasoningEffortLevel;
  projectId?: string;
  activeArtifactId?: string;
  contextMessages: Array<{ role: "user" | "assistant" | "system"; content: string | OpenRouterContentPart[] }>;
  preservedArtifactRefs: string[];
  preservedAttachments: string[];
  diagnostics: ContextDiagnostics;
}

/**
 * Prepares a model-compatible request from Studio's canonical conversation state
 * using the token-budgeted Context Engine without resetting history, attachments,
 * project context, or artifact references when switching between models.
 */
export function prepareModelContext(
  state: ConversationContinuityState,
  targetModelName: string,
  requestedEffort?: string,
  options: {
    maxRecentMessages?: number;
    maxOutputTokens?: number;
    reservedSystemTokens?: number;
    hasTools?: boolean;
  } = {},
): PreparedModelRequest {
  const model = resolveOpenRouterModel(targetModelName);
  if (!model) {
    throw new Error(`Unsupported model "${targetModelName}"`);
  }
  const effortCheck = validateReasoningEffort(model, requestedEffort);
  if (!effortCheck.ok) {
    throw new Error(effortCheck.error);
  }

  const scene: SceneContextInput | undefined =
    state.scene ??
    (state.activeArtifactId || state.designDecisions.length > 0
      ? {
          activeArtifactId: state.activeArtifactId,
          designRecordSummary: state.designDecisions.length
            ? {
                recordId: `conv-${state.conversationId}`,
                version: 1,
                decisions: state.designDecisions,
                constraints: [],
                openQuestions: [],
              }
            : undefined,
        }
      : undefined);

  const assembled = assembleContext({
    conversationId: state.conversationId,
    userId: state.userId,
    model,
    effort: effortCheck.effort,
    messages: state.messages,
    project:
      state.project ??
      (state.projectId ? { projectId: state.projectId } : undefined),
    scene,
    memories: state.memories,
    conversationBrief: state.conversationBrief,
    maxRecentMessages: options.maxRecentMessages,
    maxOutputTokens: options.maxOutputTokens,
    reservedSystemTokens: options.reservedSystemTokens,
    hasTools: options.hasTools,
  });

  return {
    conversationId: state.conversationId,
    model,
    effort: effortCheck.effort,
    projectId: state.projectId,
    activeArtifactId: state.activeArtifactId,
    contextMessages: assembled.messages.map((m) => ({
      role: m.role,
      content: m.content,
    })),
    preservedArtifactRefs: assembled.preservedArtifactRefs,
    preservedAttachments: assembled.preservedAttachments,
    diagnostics: assembled.diagnostics,
  };
}
