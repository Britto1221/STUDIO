import type { OpenRouterContentPart } from "@/lib/openrouter/adapter";
import type { OpenRouterModelEntry, ReasoningEffortLevel } from "@/lib/openrouter/registry";
import type { ConversationBrief } from "./conversation-brief";

export type ContextPriority = 0 | 1 | 2 | 3 | 4 | 5;

export interface ConversationalMemoryContextInput {
  id: string;
  content: string;
  category: string;
  importance: number;
  confidence: number;
  sourceConversationId: string;
  sourceMessageIds: string[];
  createdAt: string;
  updatedAt: string;
  lastAccessedAt: string | null;
  score: number;
  estimatedTokens: number;
}

export interface ContextMessageInput {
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
  toolCallIds?: string[];
  isToolResult?: boolean;
}

export interface ProjectContextInput {
  projectId: string;
  projectName?: string;
  ownerUserId?: string;
  authorizedUserId?: string;
  constraints?: string[];
  instructions?: string;
}

export interface SceneContextInput {
  activeArtifactId?: string;
  activeRevisionNumber?: number;
  previousRevisionIds?: string[];
  designRecordSummary?: {
    recordId: string;
    version: number;
    decisions: string[];
    constraints: string[];
    openQuestions: string[];
  };
  sceneManifestSummary?: {
    category: string;
    title: string;
    dimensionsLabel?: string;
    elementCount?: number;
    materials?: string[];
  };
}

export interface TokenBudgetAllocation {
  modelDisplayName: string;
  contextWindow: number;
  reservedOutputTokens: number;
  reservedSystemTokens: number;
  toolReserveTokens: number;
  safetyMarginTokens: number;
  availableInputBudget: number;
  usedInputTokens: number;
  estimatorMode: "conservative-char-ratio";
}

export interface RetrievedHistoricalReference {
  messageId: string;
  createdAt?: string;
  role: "user" | "assistant";
  excerpt: string;
  matchReason: string;
  score: number;
  estimatedTokens: number;
}

export interface ContextOmission {
  sourceId: string;
  priority: ContextPriority;
  reason: "budget_exceeded" | "deduplicated" | "unrelated_branch" | "low_relevance";
  estimatedTokens: number;
}

export interface ContextProvenanceEntry {
  sourceId: string;
  priority: ContextPriority;
  authority: "system" | "confirmed" | "inferred" | "historical" | "artifact";
  estimatedTokens: number;
}

export interface ContextDiagnostics {
  modelDisplayName: string;
  contextWindow: number;
  availableInputBudget: number;
  estimatedContextTokens: number;
  conversationBriefIncluded: boolean;
  conversationBriefWords: number;
  recentMessagesIncluded: number;
  historicalMessagesRetrieved: number;
  conversationalMemoriesIncluded: number;
  projectContextIncluded: boolean;
  sceneContextIncluded: boolean;
  attachmentsReferenced: number;
  toolResultsIncluded: number;
  deduplicatedCount: number;
  budgetReduced: boolean;
  provenance: ContextProvenanceEntry[];
  omitted: ContextOmission[];
  warnings: string[];
}

export interface ContextAssemblyInput {
  conversationId: string;
  userId?: string;
  model: OpenRouterModelEntry;
  effort: ReasoningEffortLevel;
  systemInstructions?: string;
  conversationBrief?: ConversationBrief | null;
  messages: ContextMessageInput[];
  project?: ProjectContextInput;
  scene?: SceneContextInput;
  memories?: ConversationalMemoryContextInput[];
  maxOutputTokens?: number;
  reservedSystemTokens?: number;
  hasTools?: boolean;
  maxRecentMessages?: number;
  maxHistoricalRetrievals?: number;
}

export interface ProviderNeutralContextMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string | OpenRouterContentPart[];
  priority: ContextPriority;
  sourceMessageId?: string;
}

export interface AssembledContext {
  conversationId: string;
  model: OpenRouterModelEntry;
  effort: ReasoningEffortLevel;
  messages: ProviderNeutralContextMessage[];
  retrievedHistory: RetrievedHistoricalReference[];
  retrievedMemories: ConversationalMemoryContextInput[];
  preservedArtifactRefs: string[];
  preservedAttachments: string[];
  budget: TokenBudgetAllocation;
  diagnostics: ContextDiagnostics;
}
