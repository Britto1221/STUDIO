import "server-only";
import type { z } from "zod";
import { resolveEffectiveClaudeConfig, snapshotRequestConfig, type ClaudeConfigPreference } from "./config";
import { invokeClaudeJson } from "./adapter";
import type { ClaudeContentBlock } from "./provider";

/**
 * Runs Vision semantic interpretation through the centralized Claude provider
 * while preserving deterministic OpenCV/geometry pipelines downstream.
 */
export async function analyzeDrawingWithClaude<T>(input: {
  system: string;
  promptText: string;
  images: { mimeType: "image/png" | "image/jpeg" | "image/webp"; data: string }[];
  schema: z.ZodType<T>;
  maxTokens?: number;
  sessionConfig?: Partial<ClaudeConfigPreference> | null;
  userConfig?: Partial<ClaudeConfigPreference> | null;
  signal?: AbortSignal;
  apiKey?: string;
  fetcher?: typeof fetch;
}) {
  const resolved = resolveEffectiveClaudeConfig({
    sessionOverride: input.sessionConfig,
    userPreference: input.userConfig,
  });
  const snapshot = snapshotRequestConfig({ modelId: resolved.modelId, effort: resolved.effort });

  const content: ClaudeContentBlock[] = [
    { type: "text", text: input.promptText },
    ...input.images.map((img) => ({
      type: "image" as const,
      source: { type: "base64" as const, media_type: img.mimeType, data: img.data },
    })),
  ];

  const result = await invokeClaudeJson({
    modelId: snapshot.modelId,
    effort: snapshot.effort,
    system: input.system,
    content,
    schema: input.schema,
    maxTokens: input.maxTokens,
    signal: input.signal,
    apiKey: input.apiKey,
    fetcher: input.fetcher,
  });

  return {
    config: snapshot,
    data: result.data,
    usage: result.usage,
  };
}
