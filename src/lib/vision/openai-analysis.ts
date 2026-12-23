import "server-only";

import { z } from "zod";
import { AiError, parseModelOutput } from "@/lib/gemini/policy";
import { ProviderOutputError } from "@/lib/gemini/provider";
import type { AnalysisImage } from "./requests";

const responseEnvelope = z.object({
  status: z.string(),
  output: z.array(z.object({
    type: z.string(),
    content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
  })),
  usage: z.object({
    input_tokens: z.number().int().nonnegative(),
    output_tokens: z.number().int().nonnegative(),
    output_tokens_details: z.object({ reasoning_tokens: z.number().int().nonnegative() }).optional(),
  }).optional(),
});

/** One image-aware Responses request. The existing Vision schema validates the result. */
export async function generateOpenAiAnalysis<T>(input: {
  apiKey: string;
  model: string;
  system: string;
  text: unknown;
  images: { name: string; image: AnalysisImage }[];
  schema: z.ZodType<T>;
  promptSchema?: z.ZodType;
  maxOutputTokens: number;
  signal: AbortSignal;
}) {
  const schema = z.toJSONSchema(input.promptSchema ?? input.schema, { io: "output", unrepresentable: "any", reused: "ref" });
  const content = [
    { type: "input_text", text: JSON.stringify(input.text) },
    ...input.images.flatMap(({ name, image }) => [
      { type: "input_text", text: name },
      { type: "input_image", image_url: `data:${image.mime};base64,${image.data}`, detail: "high" },
    ]),
  ];
  let response: Response;
  try {
    response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${input.apiKey}`, "Content-Type": "application/json" },
      signal: input.signal,
      body: JSON.stringify({
        model: input.model, store: false, max_output_tokens: input.maxOutputTokens,
        instructions: `${input.system}\nReturn a JSON object matching this schema:\n${JSON.stringify(schema)}`,
        input: [{ role: "user", content }],
        text: { format: { type: "json_object" } },
      }),
    });
  } catch {
    throw new AiError(input.signal.aborted ? "timeout" : "provider_error",
      input.signal.aborted ? "Drawing analysis was cancelled or timed out." : "OpenAI drawing analysis is unavailable.");
  }
  if (!response.ok) {
    throw new AiError(response.status === 429 ? "rate_limited" : "provider_error",
      response.status === 429 ? "OpenAI is rate limiting drawing analysis." : `OpenAI drawing analysis returned HTTP ${response.status}.`);
  }
  let envelope: z.infer<typeof responseEnvelope>;
  try {
    envelope = responseEnvelope.parse(await response.json());
  } catch {
    throw new AiError("invalid_output", "OpenAI returned an unreadable drawing analysis response.");
  }
  const reasoning = envelope.usage?.output_tokens_details?.reasoning_tokens ?? (envelope.usage ? 0 : null);
  const usage = {
    tokensIn: envelope.usage?.input_tokens ?? null,
    tokensOut: envelope.usage && reasoning !== null ? Math.max(0, envelope.usage.output_tokens - reasoning) : null,
    thinkingTokens: reasoning,
  };
  try {
    if (envelope.status !== "completed") throw new AiError("invalid_output", "OpenAI did not complete the drawing analysis.");
    const text = envelope.output.flatMap((item) => item.content ?? [])
      .filter((part) => part.type === "output_text").map((part) => part.text ?? "").join("");
    const data = input.promptSchema
      ? input.schema.parse(parseModelOutput(text, input.promptSchema))
      : parseModelOutput(text, input.schema);
    return { data, ...usage, model: input.model };
  } catch (error) {
    throw new ProviderOutputError(error instanceof AiError ? error : new AiError("invalid_output", "Invalid drawing analysis."), usage);
  }
}
