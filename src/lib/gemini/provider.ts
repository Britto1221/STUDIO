import "server-only";
import { GoogleGenAI, type Part } from "@google/genai";
import type { z } from "zod";
import { AiError, classifyProviderError, parseModelOutput, toGeminiSchema } from "./policy";

export class ProviderAttemptError extends AiError {
  constructor(failure: ReturnType<typeof classifyProviderError>) {
    const messages = {
      rate_limited: "Gemini has reached its current request limit. Try again later or continue manually.",
      timeout: "The AI request timed out or was cancelled. You can retry or continue manually.",
      provider_error: "Gemini is unavailable. Try again or continue manually.",
    };
    super(failure.code, messages[failure.code], failure.retryAfter);
    this.retryable = failure.retryable;
  }

  readonly retryable: boolean;
}

function retryAfterSeconds(value: string | null) {
  if (!value) return undefined;
  const delay = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - Date.now()) / 1000);
  return Number.isFinite(delay) ? Math.max(1, Math.min(delay, 86400)) : undefined;
}

export async function generateJson<T>(input: {
  apiKey: string;
  model: string;
  system: string;
  parts: Part[];
  schema: z.ZodType<T>;
  maxOutputTokens: number;
  signal: AbortSignal;
}) {
  let retryAfter: number | undefined;
  const client = new GoogleGenAI({
    apiKey: input.apiKey,
    vertexai: false,
    httpOptions: {
      retryOptions: { attempts: 1 },
      fetch: async (url, init) => {
        const response = await fetch(url, init);
        if (response.status === 429) retryAfter = retryAfterSeconds(response.headers.get("retry-after"));
        return response;
      },
    },
  });
  let response;
  try {
    input.signal.throwIfAborted();
    response = await client.models.generateContent({
      model: input.model,
      contents: [{ role: "user", parts: input.parts }],
      config: {
        systemInstruction: input.system,
        abortSignal: input.signal,
        responseMimeType: "application/json",
        responseJsonSchema: toGeminiSchema(input.schema),
        maxOutputTokens: input.maxOutputTokens,
      },
    });
  } catch (error) {
    const result = classifyProviderError(error, input.signal.aborted);
    throw new ProviderAttemptError({ ...result, retryAfter: retryAfter ?? result.retryAfter });
  }
  return {
    data: parseModelOutput(response.text, input.schema),
    tokensIn: response.usageMetadata?.promptTokenCount ?? null,
    tokensOut: response.usageMetadata?.candidatesTokenCount ?? null,
  };
}
