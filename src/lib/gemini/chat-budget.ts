import "server-only";
import { randomUUID } from "node:crypto";
import type { GenerateContentResponse } from "@google/genai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { rpcWithTransientRetry } from "@/lib/supabase/rpc";
import { AI_ERROR_CODES, AiError, classifyProviderError, sha256 } from "./policy";
import { estimateGeminiCostUsd } from "./pricing";

const reservation = z.discriminatedUnion("action", [
  z.object({ action: z.literal("call"), requestId: z.uuid() }),
  z.object({ action: z.enum(AI_ERROR_CODES), retryAfter: z.number().positive().optional() }),
]);

/** Reserve and finish one provider request, including failed calls, in the shared AI ledger. */
export async function budgetChatCall(
  sb: SupabaseClient,
  config: { model: string },
  conversationId: string,
  send: () => Promise<GenerateContentResponse>,
  requestKey?: string,
): Promise<GenerateContentResponse> {
  const token = randomUUID();
  const attemptId = randomUUID();
  const hash = sha256(requestKey ?? randomUUID());
  const reserveArgs = {
    p_conversation_id: conversationId,
    p_hash: hash,
    p_model: config.model,
    p_completion_hash: sha256(token),
    p_attempt_id: attemptId,
  };
  const { data, error } = await rpcWithTransientRetry(() => sb.rpc("reserve_chat_request", reserveArgs));
  const claim = reservation.safeParse(data);
  if (error || !claim.success) {
    console.error("[chat-budget] reserve_chat_request failed", { error: error?.message, code: error?.code, claimSuccess: claim.success });
    throw new AiError("provider_error", "The AI request could not be recorded.");
  }
  if (claim.data.action !== "call") {
    const messages: Partial<Record<(typeof AI_ERROR_CODES)[number], string>> = {
      ai_disabled: "Enable AI in Settings to use Gemini.",
      consent_required: "Review and accept Gemini data use before continuing.",
      rate_limited: "That request is already running. Wait a moment before retrying.",
    };
    throw new AiError(claim.data.action, messages[claim.data.action] ?? "The AI request could not be reserved.", claim.data.retryAfter);
  }
  const requestId = claim.data.requestId;

  const finish = async (response: GenerateContentResponse | null, failure: string | null) => {
    const tokensIn = response?.usageMetadata?.promptTokenCount ?? null;
    const tokensOut = response?.usageMetadata?.candidatesTokenCount ?? null;
    const thinkingTokens = response?.usageMetadata?.thoughtsTokenCount ?? null;
    const costUsd = response ? estimateGeminiCostUsd(config.model, { tokensIn, tokensOut, thinkingTokens }) : null;
    const finishArgs = {
      p_id: requestId, p_token: token, p_response: response ? {} : null, p_error: failure,
      p_tokens_in: tokensIn,
      p_tokens_out: tokensOut,
      p_thinking_tokens: thinkingTokens,
      p_cost_usd: costUsd,
    };
    const completed = await rpcWithTransientRetry((retrying) => sb.rpc("finish_vision_request", retrying ? { ...finishArgs, p_idempotent: true } : finishArgs));
    if (completed.error || completed.data !== true) {
      console.error("[chat-budget] finish_vision_request failed", { error: completed.error?.message, data: completed.data });
      throw new AiError("provider_error", "The AI request could not be recorded.");
    }
  };

  let response: GenerateContentResponse;
  try {
    response = await send();
  } catch (cause) {
    await finish(null, cause instanceof AiError ? cause.code : classifyProviderError(cause, false).code);
    throw cause;
  }
  await finish(response, null);
  return response;
}

/** Reserve and finish one Claude provider request in the shared AI ledger. */
export async function budgetClaudeCall<T extends { usage: { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheCreationTokens: number; estimatedCostUsd: number } }>(
  sb: SupabaseClient,
  config: { modelId: string },
  conversationId: string,
  send: () => Promise<T>,
  requestKey?: string,
): Promise<T> {
  const token = randomUUID();
  const attemptId = randomUUID();
  const hash = sha256(requestKey ?? randomUUID());
  const reserveArgs = {
    p_conversation_id: conversationId,
    p_hash: hash,
    p_model: config.modelId,
    p_completion_hash: sha256(token),
    p_attempt_id: attemptId,
  };
  const { data, error } = await rpcWithTransientRetry(() => sb.rpc("reserve_chat_request", reserveArgs));
  const claim = reservation.safeParse(data);
  if (error || !claim.success) {
    throw new AiError("provider_error", "The AI request could not be recorded.");
  }
  if (claim.data.action !== "call") {
    throw new AiError(claim.data.action, "The AI request could not be reserved.", claim.data.retryAfter);
  }
  const requestId = claim.data.requestId;

  const finish = async (result: T | null, failure: string | null) => {
    const tokensIn = result ? result.usage.inputTokens + result.usage.cacheReadTokens + result.usage.cacheCreationTokens : null;
    const tokensOut = result ? result.usage.outputTokens : null;
    const costUsd = result ? result.usage.estimatedCostUsd : null;
    const finishArgs = {
      p_id: requestId,
      p_token: token,
      p_response: result ? {} : null,
      p_error: failure,
      p_tokens_in: tokensIn,
      p_tokens_out: tokensOut,
      p_thinking_tokens: result ? 0 : null,
      p_cost_usd: costUsd,
    };
    const completed = await rpcWithTransientRetry((retrying) =>
      sb.rpc("finish_vision_request", retrying ? { ...finishArgs, p_idempotent: true } : finishArgs),
    );
    if (completed.error || completed.data !== true) {
      throw new AiError("provider_error", "The AI request could not be recorded.");
    }
  };

  let result: T;
  try {
    result = await send();
  } catch (cause) {
    await finish(null, cause instanceof AiError ? cause.code : "provider_error");
    throw cause;
  }
  await finish(result, null);
  return result;
}
