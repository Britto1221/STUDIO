import "server-only";
import { randomUUID } from "node:crypto";
import type { GenerateContentResponse } from "@google/genai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AI_ERROR_CODES, AiError, classifyProviderError, sha256 } from "./policy";
import { estimateGeminiCostUsd } from "./pricing";

const reservation = z.discriminatedUnion("action", [
  z.object({ action: z.literal("call"), requestId: z.uuid() }),
  z.object({ action: z.enum(AI_ERROR_CODES), retryAfter: z.number().positive().optional() }),
]);

/** Reserve and finish one provider request, including failed calls, in the shared AI ledger. */
export async function budgetChatCall(
  sb: SupabaseClient,
  config: {
    model: string;
    dailyLimit: number;
    sessionLimit: number;
    dailyCostLimitUsd?: number;
    sessionCostLimitUsd?: number;
  },
  conversationId: string,
  send: () => Promise<GenerateContentResponse>,
  requestKey?: string,
): Promise<GenerateContentResponse> {
  const token = randomUUID();
  const hash = sha256(requestKey ?? randomUUID());
  const { data, error } = await sb.rpc("reserve_chat_request", {
    p_conversation_id: conversationId,
    p_hash: hash,
    p_model: config.model,
    p_daily_limit: config.dailyLimit,
    p_session_limit: config.sessionLimit,
    p_completion_hash: sha256(token),
    ...(config.dailyCostLimitUsd !== undefined ? { p_daily_cost_limit_usd: config.dailyCostLimitUsd } : {}),
    ...(config.sessionCostLimitUsd !== undefined ? { p_session_cost_limit_usd: config.sessionCostLimitUsd } : {}),
  });
  const claim = reservation.safeParse(data);
  if (error || !claim.success) throw new AiError("provider_error", "The AI request could not be recorded.");
  if (claim.data.action !== "call") {
    const messages: Partial<Record<(typeof AI_ERROR_CODES)[number], string>> = {
      ai_disabled: "Enable AI in Settings to use Gemini.",
      consent_required: "Review and accept Gemini data use before continuing.",
      budget_daily: "You've used today's Studio AI allowance.",
      budget_session: "This conversation has used its Studio AI allowance.",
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
    const completed = await sb.rpc("finish_vision_request", {
      p_id: requestId, p_token: token, p_response: response ? {} : null, p_error: failure,
      p_tokens_in: tokensIn,
      p_tokens_out: tokensOut,
      p_thinking_tokens: thinkingTokens,
      p_cost_usd: costUsd,
    });
    if (completed.error || completed.data !== true) throw new AiError("provider_error", "The AI request could not be recorded.");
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
