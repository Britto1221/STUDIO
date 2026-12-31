export type AdminSectionId =
  | "overview"
  | "personality"
  | "memory"
  | "inspector"
  | "providers"
  | "usage"
  | "benchmarks"
  | "health";

export interface OverviewData {
  owner: { email: string | null; id: string };
  defaultModel: string;
  activeProvider: string;
  providerAvailability: { configured: number; total: number };
  metrics: {
    totalInputTokens: number;
    totalOutputTokens: number;
    reasoningTokens: number;
    totalSpendUsd: number;
    unavailableCostCount: number;
    requestCount: number;
    avgLatencyMs: number | null;
    memoryRecords: number;
    conversationCount: number;
    projectCount: number;
    artifactCount: number;
  };
  systemHealth: {
    supabaseConfigured: boolean;
    databaseOk: boolean;
    recentErrorCount: number;
    personalityVersionCount: number;
    activePersonalityVersionId: string;
  };
  recentActivity: Array<{
    id: string;
    kind: "audit" | "health";
    label: string;
    detail: string;
    createdAt: string;
  }>;
}

export interface PersonalityVersion {
  id: string;
  version: number;
  content: string;
  note: string;
  author: string;
  createdAt: string;
  isDefault?: boolean;
  rolledBackFromVersion?: number;
}

export interface PersonalityState {
  activeVersionId: string;
  activePrompt: string;
  defaultPrompt: string;
  compiledAgentSystem: string;
  versions: PersonalityVersion[];
}

export interface MemoryRecordView {
  id: string;
  content: string;
  category: string;
  importance: number;
  confidence: number;
  sourceConversationId: string | null;
  sourceMessageIds: string[];
  createdAt: string;
  updatedAt: string;
  lastAccessedAt: string | null;
  status: string;
}

export interface ConversationNamespaceView {
  id: string;
  title: string;
  updatedAt: string | null;
  projectId: string | null;
  cacheNamespace: string;
  runtimeState: "active" | "cleared";
}

export interface MemoryData {
  scope: string;
  selectedConversationId: string | null;
  counts: {
    total: number;
    global: number;
    conversation: number;
    activeNamespaces: number;
  };
  globalMemories: MemoryRecordView[];
  conversationMemories: MemoryRecordView[];
  visibleMemories: MemoryRecordView[];
  conversations: ConversationNamespaceView[];
}

export interface InspectorSnapshotView {
  id: string;
  source: "live_provider_payload" | "local_preview";
  capturedAt: string;
  provider: string;
  modelId: string;
  conversationId?: string;
  cacheNamespace?: string;
  conversationSummary?: string | null;
  systemPrompt: string;
  retrievedMemories: Array<{ id: string; category: string; source: string; content: string }>;
  globalMemories?: Array<{ id: string; category: string; source: string; content: string }>;
  conversationMemories?: Array<{ id: string; category: string; source: string; content: string }>;
  excludedMemoryCount: number;
  conversationHistory: Array<{ role: string; content: string }>;
  currentUserMessage: string;
  finalMessages: Array<{ role: string; content: string }>;
  usage: {
    promptTokens: number | null;
    completionTokens: number | null;
    totalTokens: number | null;
    cachedTokens: number | null;
    reasoningTokens: number | null;
  };
}

export interface InspectorData {
  inspectorEnvEnabled: boolean;
  liveSnapshotCount: number;
  snapshots: InspectorSnapshotView[];
  localPreview: InspectorSnapshotView;
}

export interface ProvidersData {
  defaultChatModelId: string;
  defaultVisionModelId: string;
  fallbackPolicy: string;
  providers: Array<{
    id: string;
    provider: string;
    label: string;
    envVar: string;
    configured: boolean;
    maskedHint: string | null;
    routingOrder: number;
    notes: string;
  }>;
  models: Array<{
    internalId: string;
    displayName: string;
    openrouterModelId: string | null;
    enabled: boolean;
    availability: string;
    category: string;
    defaultEffort: string;
    supportedEfforts: string[];
    supportsTools: boolean;
    contextWindow: number | null;
    isFree: boolean;
    vision: boolean;
  }>;
  usageByProvider: Array<{
    provider: string;
    requests: number;
    inputTokens: number;
    outputTokens: number;
    avgLatencyMs: number | null;
  }>;
}

export interface UsageData {
  summary: {
    requestCount: number;
    inputTokens: number;
    outputTokens: number;
    reasoningTokens: number;
    cachedTokens: number;
    totalTokens: number;
    totalUserCostUsd: number;
    unavailableCostCount: number;
    costBreakdownCounts: {
      confirmed: number;
      estimated: number;
      unavailable: number;
    };
  };
  daily: Array<{ date: string; requests: number; inputTokens: number; outputTokens: number; reasoningTokens: number; cachedTokens: number; costUsd: number }>;
  monthly: Array<{ month: string; requests: number; inputTokens: number; outputTokens: number; reasoningTokens: number; cachedTokens: number; costUsd: number }>;
  byModel: Array<{ model: string; provider: string; requests: number; inputTokens: number; outputTokens: number; reasoningTokens: number; costUsd: number; avgLatencyMs: number | null }>;
  byProvider: Array<{ provider: string; requests: number; inputTokens: number; outputTokens: number; costUsd: number }>;
  byConversation: Array<{ conversationId: string; requests: number; inputTokens: number; outputTokens: number; costUsd: number }>;
}

export interface BenchmarksData {
  reports: Array<{ name: string; bytes: number; updatedAt: string }>;
  selectedReport: string | null;
  reportContent: string | null;
}

export interface HealthData {
  checkedAt: string;
  database: {
    configured: boolean;
    connected: boolean;
    latencyMs: number;
    error: string | null;
  };
  providers: Array<{ id: string; label: string; configured: boolean; maskedHint: string | null }>;
  errorBuckets: Record<string, number>;
  events: Array<{ id: string; category: string; severity: string; source: string; message: string; createdAt: string }>;
  auditLog: Array<{ id: string; actor: string; action: string; target: string; summary: string; createdAt: string }>;
}
