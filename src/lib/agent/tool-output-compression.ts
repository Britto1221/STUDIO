export type ToolValidationState = "not_run" | "valid" | "failed" | "needs_revalidation";

export interface CompactToolSummary {
  operation: string;
  status: "ok" | "error" | "duplicate_ignored";
  changedFiles: string[];
  errors: string[];
  revision: number | null;
  validationState: ToolValidationState;
  detailRef?: string;
  originalBytes: number;
  summaryBytes: number;
}

const MAX_INLINE_CHARS = 600;
const MAX_ERRORS = 5;
const MAX_DETAIL_ENTRIES = 100;

const detailStore = new Map<string, string>();

/**
 * Stores the full serialized tool output under a bounded LRU map so a
 * compressed summary's detailRef always points to genuinely retrievable data.
 */
export function storeToolOutputDetail(detailRef: string, rawOutput: unknown): void {
  const serialized =
    typeof rawOutput === "string"
      ? rawOutput
      : (() => {
          try {
            return JSON.stringify(rawOutput ?? "");
          } catch {
            return String(rawOutput);
          }
        })();
  if (detailStore.has(detailRef)) {
    detailStore.delete(detailRef);
  }
  detailStore.set(detailRef, serialized);
  if (detailStore.size > MAX_DETAIL_ENTRIES) {
    const oldest = detailStore.keys().next().value;
    if (oldest !== undefined) detailStore.delete(oldest);
  }
}

export function retrieveToolOutputDetail(detailRef: string): string | null {
  return detailStore.get(detailRef) ?? null;
}

function truncate(value: string, max = 240): string {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 3)}...`;
}

/**
 * Compresses verbose tool outputs into a concise, structured summary for model
 * consumption while preserving a detailRef pointer to the full external output.
 */
export function compressToolOutput(input: {
  operation: string;
  status: "ok" | "error" | "duplicate_ignored";
  rawOutput: unknown;
  changedFiles?: string[];
  errors?: string[];
  revision?: number | null;
  validationState?: ToolValidationState;
  detailRef?: string;
}): CompactToolSummary {
  const serialized =
    typeof input.rawOutput === "string"
      ? input.rawOutput
      : (() => {
          try {
            return JSON.stringify(input.rawOutput ?? "");
          } catch {
            return String(input.rawOutput);
          }
        })();

  const originalBytes = Buffer.byteLength(serialized, "utf8");
  const errors = (input.errors ?? []).slice(0, MAX_ERRORS).map((e) => truncate(e, 200));
  if (input.status === "error" && errors.length === 0 && serialized.length > 0) {
    errors.push(truncate(serialized, MAX_INLINE_CHARS));
  }

  const summary: CompactToolSummary = {
    operation: input.operation,
    status: input.status,
    changedFiles: (input.changedFiles ?? []).slice(0, 20),
    errors,
    revision: input.revision ?? null,
    validationState: input.validationState ?? "not_run",
    ...(input.detailRef ? { detailRef: input.detailRef } : {}),
    originalBytes,
    summaryBytes: 0,
  };
  if (input.detailRef) {
    storeToolOutputDetail(input.detailRef, serialized);
  }
  summary.summaryBytes = Buffer.byteLength(JSON.stringify(summary), "utf8");
  return summary;
}
