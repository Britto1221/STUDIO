import "server-only";
export type FunctionDeclaration = {
  name?: string;
  description?: string;
  parametersJsonSchema?: object;
};
import { resolveEffectiveClaudeConfig, snapshotRequestConfig, type ClaudeConfigPreference } from "./config";
import { compressToolOutput } from "@/lib/agent/tool-output-compression";

const TOOL_OUTPUT_COMPRESS_THRESHOLD_BYTES = 16_000;
import {
  streamClaude,
  type ClaudeStreamEvent,
  type ClaudeContentBlock,
  type ClaudeMessage,
  type ClaudeResponse,
  type ClaudeToolDefinition,
  type ClaudeUsage,
} from "./provider";

export function toClaudeTools(declarations: FunctionDeclaration[]): ClaudeToolDefinition[] {
  return declarations
    .filter((d): d is FunctionDeclaration & { name: string } => Boolean(d.name))
    .map((d) => ({
      name: d.name,
      description: d.description ?? "",
      input_schema: (d.parametersJsonSchema as Record<string, unknown> | undefined) ?? { type: "object", properties: {} },
    }));
}

export async function claudeGenerateWithTools(input: {
  system: string;
  initialContent: ClaudeContentBlock[];
  declarationsForTurn: () => FunctionDeclaration[];
  onToolCall: (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>;
  maxTurns?: number;
  maxTokens?: number;
  runProviderCall?: (turn: number, send: () => Promise<ClaudeResponse>) => Promise<ClaudeResponse>;
  reviewParts?: () => Promise<ClaudeContentBlock[]>;
  recoverStage?: (reason: string) => string | undefined;
  checkpoint?: () => "complete" | "stalled" | undefined;
  sessionConfig?: Partial<ClaudeConfigPreference> | null;
  userConfig?: Partial<ClaudeConfigPreference> | null;
  signal?: AbortSignal;
  apiKey?: string;
  fetcher?: typeof fetch;
  onStreamEvent?: (event: ClaudeStreamEvent) => void;
}): Promise<{ text: string; summary: string; stop: "response" | "no_progress" | "turn_limit"; turns: number; usage: ClaudeUsage[] }> {
  const resolved = resolveEffectiveClaudeConfig({
    sessionOverride: input.sessionConfig,
    userPreference: input.userConfig,
  });
  const snapshot = snapshotRequestConfig({ modelId: resolved.modelId, effort: resolved.effort });
  const maxTurns = input.maxTurns ?? 8;
  const messages: ClaudeMessage[] = [{ role: "user", content: input.initialContent }];
  const usages: ClaudeUsage[] = [];
  let lastText = "";
  let consecutiveLengthStops = 0;

  for (let turn = 0; turn < maxTurns; turn++) {
    input.signal?.throwIfAborted();
    const tools = toClaudeTools(input.declarationsForTurn());
    const callModel = () =>
      streamClaude({
        modelId: snapshot.modelId,
        effort: snapshot.effort,
        system: input.system,
        messages,
        tools,
        maxTokens: input.maxTokens,
        signal: input.signal,
        apiKey: input.apiKey,
        fetcher: input.fetcher,
      }, (event) => input.onStreamEvent?.(event));
    const res = input.runProviderCall ? await input.runProviderCall(turn, callModel) : await callModel();
    usages.push(res.usage);
    if (res.text) lastText = res.text;

    if (res.toolUses.length === 0) {
      // A length-stopped response may contain a partial tool call. Preserve the
      // accepted work and never execute that call. Retry the current stage a
      // bounded number of times, then let the next user turn resume it.
      if (res.stopReason === "length") {
        consecutiveLengthStops++;
        if (consecutiveLengthStops >= 3) {
          return { text: lastText, summary: lastText, stop: "no_progress", turns: turn + 1, usage: usages };
        }
        const recovery = input.recoverStage?.("missing_call");
        if (!recovery) return { text: lastText, summary: lastText, stop: "no_progress", turns: turn + 1, usage: usages };
        messages.push({ role: "assistant", content: res.content });
        messages.push({ role: "user", content: [{ type: "text", text: recovery }] });
        continue;
      }
      consecutiveLengthStops = 0;
      const recovery = input.recoverStage?.("missing_call");
      if (recovery) {
        messages.push({ role: "assistant", content: res.content });
        messages.push({ role: "user", content: [{ type: "text", text: recovery }] });
        continue;
      }
      return { text: res.text, summary: res.text, stop: "response", turns: turn + 1, usage: usages };
    }

    consecutiveLengthStops = 0;
    messages.push({ role: "assistant", content: res.content });

    const toolResults: ClaudeContentBlock[] = [];
    for (const call of res.toolUses) {
      try {
        const result = await input.onToolCall(call.name, call.input);
        const serialized = JSON.stringify(result);
        const payloadContent =
          Buffer.byteLength(serialized, "utf8") > TOOL_OUTPUT_COMPRESS_THRESHOLD_BYTES
            ? JSON.stringify(
                compressToolOutput({
                  operation: call.name,
                  status: result.ok === false ? "error" : "ok",
                  rawOutput: result,
                  errors: typeof result.error === "string" ? [result.error] : [],
                  revision: typeof result.revision === "number" ? result.revision : null,
                  validationState: result.ok === false ? "failed" : "valid",
                  detailRef: `tool-output:${call.name}:${call.id}`,
                }),
              )
            : serialized;
        toolResults.push({
          type: "tool_result",
          tool_use_id: call.id,
          content: payloadContent,
        });
      } catch (err) {
        toolResults.push({
          type: "tool_result",
          tool_use_id: call.id,
          content: JSON.stringify({ ok: false, error: err instanceof Error ? err.message : "Tool execution failed." }),
          is_error: true,
        });
      }
    }
    const extraReview = input.reviewParts ? await input.reviewParts() : [];
    messages.push({ role: "user", content: [...toolResults, ...extraReview] });

    const state = input.checkpoint?.();
    if (state === "complete" || state === "stalled") {
      return { text: lastText, summary: lastText, stop: state === "complete" ? "response" : "no_progress", turns: turn + 1, usage: usages };
    }
  }

  return { text: lastText, summary: lastText, stop: "turn_limit", turns: maxTurns, usage: usages };
}
