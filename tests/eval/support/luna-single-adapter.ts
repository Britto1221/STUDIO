import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { lunaInput, type GoogleRequest } from "./luna-wire";

export const LUNA_SINGLE = { model: "gpt-6-luna", attempts: 24, input: 100_000, output: 8192, ceiling: 450_000_000 } as const;
export const LUNA_CONTINUATION = { attempts: 40, phaseAttempts: 10, failureLimit: 3, durationMs: 20 * 60_000 } as const;
type ExecutionLimits = Record<keyof typeof LUNA_CONTINUATION, number>;
// USD nanounits. Include cache-write and regional premiums in the reservation.
const upperCost = (input: number, output: number) => input * 138 + output * 550;
const tokenCount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const usageSchema = z.object({ input_tokens: tokenCount, output_tokens: tokenCount,
  input_tokens_details: z.object({ cached_tokens: tokenCount.optional(), cache_write_tokens: tokenCount.optional() }).optional(),
  output_tokens_details: z.object({ reasoning_tokens: tokenCount }).optional() });
type Usage = z.infer<typeof usageSchema>;
const billedTokenUpperBound = (usage: Usage) => {
  const cached = usage.input_tokens_details?.cached_tokens, written = usage.input_tokens_details?.cache_write_tokens;
  if (cached === undefined || written === undefined) return upperCost(usage.input_tokens, usage.output_tokens);
  return (usage.input_tokens - cached - written) * 110 + cached * 11 + written * 138 + usage.output_tokens * 550;
};
const ledgerSchema = z.object({ version: z.literal(1), checks: tokenCount.max(LUNA_CONTINUATION.attempts), halted: z.boolean(),
  startedAt: tokenCount.optional(),
  attempts: z.array(z.object({ input: tokenCount.max(LUNA_SINGLE.input), status: z.number().int().optional(),
    usage: usageSchema.optional(), phase: z.string().max(40).optional(), outcome: z.enum(["completed", "incomplete"]).optional() })).max(LUNA_CONTINUATION.attempts) });
type Ledger = z.infer<typeof ledgerSchema>;
const item = z.object({ type: z.string(), name: z.string().optional(), call_id: z.string().optional(), arguments: z.string().optional(),
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional() });
const resultSchema = z.object({ status: z.string(), model: z.string(), service_tier: z.string(), output: z.array(item), usage: z.unknown().optional() });
type Transport = (path: "/input_tokens" | "", body: object, signal?: AbortSignal | null) => Promise<Response>;
const failure = (status: number, message: string) => Response.json({ error: { code: status, message } }, { status });

export function openLunaSingleAdapter(directory: string, send: Transport, ceiling: number = LUNA_SINGLE.ceiling,
  execution?: { limits: ExecutionLimits; phase: string }) {
  if (!Number.isSafeInteger(ceiling) || ceiling < 1 || ceiling > LUNA_SINGLE.ceiling) throw new Error("Invalid Luna spending cap.");
  mkdirSync(directory, { recursive: true });
  const file = join(directory, "budget.json");
  const lock = join(directory, "run.lock");
  const lockFd = openSync(lock, "wx");
  let ledger: Ledger;
  try {
    writeFileSync(lockFd, String(process.pid));
    ledger = existsSync(file) ? ledgerSchema.parse(JSON.parse(readFileSync(file, "utf8"))) : { version: 1, checks: 0, halted: false, attempts: [] };
    if (ledger.attempts.length > ledger.checks || ledger.attempts.some(({ input, usage }) =>
      usage && invalidUsage(usage, input))) throw new Error("Invalid Luna budget journal.");
  } catch (error) {
    closeSync(lockFd);
    unlinkSync(lock);
    throw error;
  }
  const persist = () => {
    const temporary = `${file}.pending`;
    const fd = openSync(temporary, "w");
    try { writeFileSync(fd, JSON.stringify(ledger, null, 2)); fsyncSync(fd); }
    finally { closeSync(fd); }
    renameSync(temporary, file);
  };
  const spending = () => ledger.attempts.reduce((total, { input, usage }) => total +
    (usage ? billedTokenUpperBound(usage) : upperCost(input, LUNA_SINGLE.output)), 0);
  const maxAttempts = execution?.limits.attempts ?? LUNA_SINGLE.attempts;
  const outOfTime = () => execution && ledger.startedAt !== undefined && Date.now() - ledger.startedAt >= execution.limits.durationMs;
  const failedRecently = () => execution && ledger.attempts.length >= execution.limits.failureLimit &&
    ledger.attempts.slice(-execution.limits.failureLimit).every(({ outcome }) => outcome !== "completed");
  let active = false, closed = false;
  return {
    status: () => ({ checks: ledger.checks, calls: ledger.attempts.length, reservedNanodollars: spending(), halted: ledger.halted }),
    close() {
      if (active) throw new Error("Wait for the in-flight Luna attempt before closing its journal.");
      if (closed) return;
      closed = true;
      closeSync(lockFd);
      unlinkSync(lock);
    },
    async generate(body: GoogleRequest, signal?: AbortSignal | null) {
      signal?.throwIfAborted();
      if (closed || active) throw new Error("Luna accepts one request at a time in an open journal.");
      if (ledger.halted || ledger.checks >= maxAttempts || spending() + upperCost(0, LUNA_SINGLE.output) > ceiling || outOfTime() || failedRecently()) {
        return failure(429, "The single evaluation reached its request or spending limit.");
      }
      if (execution && ledger.attempts.filter(({ phase }) => phase === execution.phase).length >= execution.limits.phaseAttempts) {
        return failure(429, "This architectural phase reached its allowance. Preserve the work and review the remaining requirements.");
      }
      active = true;
      try {
        const input = lunaInput(body, LUNA_SINGLE.model);
        if (execution) ledger.startedAt ??= Date.now();
        ledger.checks++;
        persist();
        const deadline = execution && AbortSignal.timeout(Math.max(0, ledger.startedAt! + execution.limits.durationMs - Date.now()));
        const requestSignal = deadline && signal ? AbortSignal.any([deadline, signal]) : deadline || signal;
        const count = await send("/input_tokens", input, requestSignal);
        if (!count.ok) return failure(count.status, "The input token count could not be verified.");
        const parsed = tokenCount.max(LUNA_SINGLE.input).safeParse((await count.json())?.input_tokens);
        if (!parsed.success) return failure(422, "The request exceeds the evaluation input ceiling or has an invalid token count.");
        requestSignal?.throwIfAborted();
        if (outOfTime()) return failure(429, "The evaluation reached its maximum duration.");
        if (spending() + upperCost(parsed.data, LUNA_SINGLE.output) > ceiling) return failure(429, "The request cannot be reserved within the evaluation budget.");
        const attempt: Ledger["attempts"][number] = { input: parsed.data, ...(execution ? { phase: execution.phase } : {}) };
        ledger.attempts.push(attempt);
        persist();
        const response = await send("", { ...input, reasoning: { effort: "medium" }, service_tier: "default", store: false,
          truncation: "disabled", max_output_tokens: LUNA_SINGLE.output }, requestSignal);
        attempt.status = response.status;
        persist();
        if (!response.ok) return failure(response.status, "The evaluation provider could not complete this attempt.");
        const parsedResult = resultSchema.safeParse(await response.json());
        if (!parsedResult.success || parsedResult.data.model !== LUNA_SINGLE.model || parsedResult.data.service_tier !== "default") {
          ledger.halted = true;
          persist();
          return failure(422, "The provider response did not confirm the authorised model and service tier.");
        }
        const result = parsedResult.data;
        const measured = usageSchema.safeParse(result.usage);
        const usage = measured.success ? measured.data : undefined;
        const reasoning = usage?.output_tokens_details?.reasoning_tokens ?? 0;
        if (usage && invalidUsage(usage, parsed.data)) {
          ledger.halted = true;
          persist();
          return failure(422, "Provider usage exceeded the reservation. The evaluation was halted.");
        }
        if (usage) attempt.usage = usage;
        if (execution) attempt.outcome = result.status === "completed" ? "completed" : "incomplete";
        persist();
        const parts = result.output.flatMap((entry): object[] => {
          if (entry.type === "function_call") {
            try {
              if (!entry.call_id || !entry.name || !entry.arguments) throw new Error("Malformed Luna tool call.");
              return [{ functionCall: { id: entry.call_id, name: entry.name, args: JSON.parse(entry.arguments) } }];
            } catch (error) {
              if (result.status === "completed") throw error;
              return [];
            }
          }
          return (entry.content ?? []).flatMap(({ type, text }) => type === "output_text" && text ? [{ text }] : []);
        });
        return Response.json({ candidates: [{ content: { role: "model", parts }, finishReason: result.status === "completed" ? "STOP" : "MAX_TOKENS" }],
          ...(usage ? { usageMetadata: { promptTokenCount: usage.input_tokens, candidatesTokenCount: usage.output_tokens - reasoning, thoughtsTokenCount: reasoning } } : {}) });
      } finally {
        active = false;
      }
    },
  };
}

function invalidUsage(usage: Usage, input: number) {
  return usage.input_tokens > input || usage.output_tokens > LUNA_SINGLE.output ||
    (usage.output_tokens_details?.reasoning_tokens ?? 0) > usage.output_tokens ||
    (usage.input_tokens_details?.cached_tokens ?? 0) + (usage.input_tokens_details?.cache_write_tokens ?? 0) > usage.input_tokens;
}
