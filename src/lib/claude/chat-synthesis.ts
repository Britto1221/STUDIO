import "server-only";
import { resolveEffectiveClaudeConfig, snapshotRequestConfig, type ClaudeConfigPreference } from "./config";
import { invokeClaude, type ClaudeContentBlock, type ClaudeMessage, type ClaudeToolDefinition } from "./provider";

export type ClaudeChatSynthesisInput = {
  message: string;
  system: string;
  history?: { role: "user" | "assistant" | "system"; content: string }[];
  images?: { mimeType: "image/png" | "image/jpeg" | "image/webp"; data: string }[];
  tools?: ClaudeToolDefinition[];
  sessionConfig?: Partial<ClaudeConfigPreference> | null;
  userConfig?: Partial<ClaudeConfigPreference> | null;
  signal?: AbortSignal;
  apiKey?: string;
  fetcher?: typeof fetch;
};

/**
 * Resolves an immutable per-request Claude configuration snapshot and executes
 * chat synthesis via Studio's centralized OpenRouter gateway (zero silent fallback).
 */
export async function runClaudeChatSynthesis(input: ClaudeChatSynthesisInput) {
  const resolved = resolveEffectiveClaudeConfig({
    sessionOverride: input.sessionConfig,
    userPreference: input.userConfig,
  });
  const snapshot = snapshotRequestConfig({ modelId: resolved.modelId, effort: resolved.effort });

  const messages: ClaudeMessage[] = [];
  for (const item of input.history ?? []) {
    if (item.role === "user" || item.role === "assistant") {
      messages.push({ role: item.role, content: item.content });
    }
  }

  const userBlocks: ClaudeContentBlock[] = [{ type: "text", text: input.message }];
  for (const img of input.images ?? []) {
    userBlocks.push({
      type: "image",
      source: { type: "base64", media_type: img.mimeType, data: img.data },
    });
  }
  messages.push({ role: "user", content: userBlocks });

  const response = await invokeClaude({
    modelId: snapshot.modelId,
    effort: snapshot.effort,
    system: input.system,
    messages,
    tools: input.tools,
    signal: input.signal,
    apiKey: input.apiKey,
    fetcher: input.fetcher,
  });

  return {
    config: snapshot,
    response,
  };
}
