import { AiError, type ProviderFailure } from "@/lib/gemini/policy";

/** Provider-neutral errors shared by Vision's model adapter and request pipeline. */
export class ProviderAttemptError extends AiError {
  constructor(failure: ProviderFailure, providerName = "AI provider") {
    const messages = {
      rate_limited: `${providerName} has reached its current request limit. Try again later or continue manually.`,
      timeout: "The AI request timed out or was cancelled. You can retry or continue manually.",
      provider_error: `${providerName} is unavailable. Try again or continue manually.`,
    };
    super(failure.code, messages[failure.code], failure.retryAfter);
    this.retryable = failure.retryable;
  }

  readonly retryable: boolean;
}

/** A provider response can consume tokens even when its payload cannot be used. */
export class ProviderOutputError extends AiError {
  constructor(error: AiError, public usage: { tokensIn: number | null; tokensOut: number | null; thinkingTokens: number | null }) {
    super(error.code, error.message, error.retryAfter);
  }
}
