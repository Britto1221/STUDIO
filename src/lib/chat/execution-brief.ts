import { z } from "zod";

export const EXECUTION_BRIEF_SCHEMA_VERSION = "1.0" as const;

export const ExecutionBriefSchema = z.object({
  schema_version: z.literal(EXECUTION_BRIEF_SCHEMA_VERSION).default(EXECUTION_BRIEF_SCHEMA_VERSION),
  task_type: z.string().trim().min(1).max(80),
  objective: z.string().trim().min(1).max(2000),
  deliverables: z.array(z.string().trim().min(1).max(400)).default([]),
  functional_requirements: z.array(z.string().trim().min(1).max(500)).default([]),
  technical_requirements: z.array(z.string().trim().min(1).max(500)).default([]),
  design_requirements: z.array(z.string().trim().min(1).max(500)).default([]),
  confirmed_constraints: z.array(z.string().trim().min(1).max(500)).default([]),
  assumptions: z.array(z.string().trim().min(1).max(500)).default([]),
  dependencies: z.array(z.string().trim().min(1).max(400)).default([]),
  input_references: z.array(z.string().trim().min(1).max(500)).default([]),
  output_format: z.string().trim().max(200).optional(),
  acceptance_criteria: z.array(z.string().trim().min(1).max(500)).default([]),
  validation_requirements: z.array(z.string().trim().min(1).max(500)).default([]),
  explicit_exclusions: z.array(z.string().trim().min(1).max(500)).default([]),
  unresolved_requirements: z.array(z.string().trim().min(1).max(500)).default([]),
});

export type ExecutionBrief = z.infer<typeof ExecutionBriefSchema>;

export type ParsedStudioInput =
  | {
      kind: "execution_brief";
      brief: ExecutionBrief;
      isComplete: boolean;
      skipClarification: boolean;
      rawText: string;
    }
  | {
      kind: "natural_language";
      prompt: string;
      isComplete: boolean;
      skipClarification: false;
      rawText: string;
    };

function extractJsonBlock(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    return trimmed;
  }
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]?.trim().startsWith("{")) {
    return fenced[1].trim();
  }
  return null;
}

/**
 * Accepts either an ordinary natural-language prompt or a versioned JSON
 * execution brief prepared externally (e.g. ChatGPT / ChatGPT Go).
 * Never forces users to use an external assistant.
 */
export function parseStudioInput(rawText: string): ParsedStudioInput {
  const jsonText = extractJsonBlock(rawText);
  if (jsonText) {
    try {
      const candidate = JSON.parse(jsonText) as Record<string, unknown>;
      if (candidate && typeof candidate === "object" && "objective" in candidate && "task_type" in candidate) {
        const parsed = ExecutionBriefSchema.safeParse(candidate);
        if (parsed.success) {
          const brief = parsed.data;
          const isComplete =
            brief.objective.length > 0 &&
            brief.unresolved_requirements.length === 0 &&
            (brief.deliverables.length > 0 || brief.functional_requirements.length > 0);
          return {
            kind: "execution_brief",
            brief,
            isComplete,
            skipClarification: isComplete,
            rawText,
          };
        }
      }
    } catch {
      // Fall through cleanly to ordinary natural-language handling.
    }
  }

  return {
    kind: "natural_language",
    prompt: rawText.trim(),
    isComplete: false,
    skipClarification: false,
    rawText,
  };
}

/** Compiles a validated execution brief into a compact deterministic prompt prefix. */
export function formatExecutionBriefForModel(brief: ExecutionBrief): string {
  const lines: string[] = [
    `[Execution Brief v${brief.schema_version} | type=${brief.task_type}]`,
    `Objective: ${brief.objective}`,
  ];
  const push = (label: string, items: string[]) => {
    if (items.length) lines.push(`${label}: ${items.join("; ")}`);
  };
  push("Deliverables", brief.deliverables);
  push("Functional", brief.functional_requirements);
  push("Technical", brief.technical_requirements);
  push("Design", brief.design_requirements);
  push("Confirmed Constraints", brief.confirmed_constraints);
  push("Assumptions (unconfirmed)", brief.assumptions);
  push("Dependencies", brief.dependencies);
  push("Inputs", brief.input_references);
  if (brief.output_format) lines.push(`Output Format: ${brief.output_format}`);
  push("Acceptance Criteria", brief.acceptance_criteria);
  push("Validation", brief.validation_requirements);
  push("Exclusions", brief.explicit_exclusions);
  push("Unresolved", brief.unresolved_requirements);
  return lines.join("\n");
}
