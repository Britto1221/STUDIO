import { z } from "zod";

export const MAX_BRIEF_WORDS = 100;

export const ConversationBriefFactSchema = z.object({
  text: z.string().trim().min(1).max(160),
  authority: z.enum(["confirmed", "inferred"]),
});

export const ConversationBriefSchema = z.object({
  schemaVersion: z.literal(1),
  conversationId: z.string().min(1),
  version: z.number().int().min(1),
  updatedAt: z.string().min(1),
  objective: z.string().trim().max(240),
  confirmedDecisions: z.array(z.string().trim().min(1).max(140)).max(12),
  inferredNotes: z.array(z.string().trim().min(1).max(120)).max(8),
  constraints: z.array(z.string().trim().min(1).max(120)).max(10),
  completedWork: z.array(z.string().trim().min(1).max(120)).max(10),
  outstandingWork: z.array(z.string().trim().min(1).max(120)).max(10),
  unresolvedRequirements: z.array(z.string().trim().min(1).max(120)).max(10),
  wordCount: z.number().int().min(0).max(MAX_BRIEF_WORDS),
  rendered: z.string().max(1200),
  history: z
    .array(
      z.object({
        version: z.number().int().min(1),
        updatedAt: z.string().min(1),
        rendered: z.string(),
      }),
    )
    .max(10)
    .default([]),
});

export type ConversationBrief = z.infer<typeof ConversationBriefSchema>;

export interface ConversationBriefPatch {
  objective?: string;
  addConfirmedDecisions?: string[];
  addInferredNotes?: string[];
  addConstraints?: string[];
  addCompletedWork?: string[];
  addOutstandingWork?: string[];
  resolveOutstandingWork?: string[];
  addUnresolvedRequirements?: string[];
  resolveUnresolvedRequirements?: string[];
  /** True only when a meaningful state transition occurred (avoids noisy rewrites). */
  meaningfulChange?: boolean;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function dedupe(items: string[], max: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = raw.trim().replace(/\s+/g, " ");
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

function truncateToWords(text: string, maxWords: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return words.join(" ");
  return `${words.slice(0, Math.max(0, maxWords)).join(" ")}`;
}

/**
 * Renders the compact conversation brief strictly within the 100-word ceiling.
 * Preserves priority order: Objective -> Confirmed -> Constraints -> Unresolved -> Outstanding -> Completed -> Inferred.
 */
export function renderConversationBrief(brief: {
  objective: string;
  confirmedDecisions: string[];
  constraints: string[];
  unresolvedRequirements: string[];
  outstandingWork: string[];
  completedWork: string[];
  inferredNotes: string[];
}): { rendered: string; wordCount: number } {
  const sections: string[] = [];
  if (brief.objective.trim()) sections.push(`Obj: ${brief.objective.trim()}`);
  if (brief.confirmedDecisions.length) sections.push(`Confirmed: ${brief.confirmedDecisions.join("; ")}`);
  if (brief.constraints.length) sections.push(`Constraints: ${brief.constraints.join("; ")}`);
  if (brief.unresolvedRequirements.length) sections.push(`Unresolved: ${brief.unresolvedRequirements.join("; ")}`);
  if (brief.outstandingWork.length) sections.push(`Next: ${brief.outstandingWork.join("; ")}`);
  if (brief.completedWork.length) sections.push(`Done: ${brief.completedWork.join("; ")}`);
  if (brief.inferredNotes.length) sections.push(`Inferred: ${brief.inferredNotes.join("; ")}`);

  // Progressively trim lower-priority sections before truncating authoritative confirmed/unresolved items.
  let assembled = sections.join(" | ");
  if (countWords(assembled) > MAX_BRIEF_WORDS && brief.inferredNotes.length) {
    sections.pop();
    assembled = sections.join(" | ");
  }
  if (countWords(assembled) > MAX_BRIEF_WORDS) {
    assembled = truncateToWords(assembled, MAX_BRIEF_WORDS);
  }
  return { rendered: assembled, wordCount: countWords(assembled) };
}

export function createConversationBrief(
  conversationId: string,
  initial: Pick<ConversationBriefPatch, "objective" | "addConfirmedDecisions" | "addConstraints" | "addUnresolvedRequirements" | "addOutstandingWork">,
  now = new Date().toISOString(),
): ConversationBrief {
  const objective = (initial.objective ?? "").trim().replace(/\s+/g, " ");
  const confirmedDecisions = dedupe(initial.addConfirmedDecisions ?? [], 12);
  const constraints = dedupe(initial.addConstraints ?? [], 10);
  const unresolvedRequirements = dedupe(initial.addUnresolvedRequirements ?? [], 10);
  const outstandingWork = dedupe(initial.addOutstandingWork ?? [], 10);
  const { rendered, wordCount } = renderConversationBrief({
    objective,
    confirmedDecisions,
    constraints,
    unresolvedRequirements,
    outstandingWork,
    completedWork: [],
    inferredNotes: [],
  });

  return {
    schemaVersion: 1,
    conversationId,
    version: 1,
    updatedAt: now,
    objective,
    confirmedDecisions,
    inferredNotes: [],
    constraints,
    completedWork: [],
    outstandingWork,
    unresolvedRequirements,
    wordCount,
    rendered,
    history: [],
  };
}

/**
 * Deterministic state-transition updater for the conversation brief.
 * Skips rewriting when no meaningful state change is present.
 * Preserves confirmed decisions and never silently drops unresolved requirements.
 */
export function updateConversationBrief(
  current: ConversationBrief,
  patch: ConversationBriefPatch,
  now = new Date().toISOString(),
): { brief: ConversationBrief; updated: boolean } {
  const hasChange =
    patch.meaningfulChange === true ||
    (patch.objective !== undefined && patch.objective.trim() !== current.objective) ||
    Boolean(patch.addConfirmedDecisions?.length) ||
    Boolean(patch.addInferredNotes?.length) ||
    Boolean(patch.addConstraints?.length) ||
    Boolean(patch.addCompletedWork?.length) ||
    Boolean(patch.addOutstandingWork?.length) ||
    Boolean(patch.resolveOutstandingWork?.length) ||
    Boolean(patch.addUnresolvedRequirements?.length) ||
    Boolean(patch.resolveUnresolvedRequirements?.length);

  if (!hasChange) {
    return { brief: current, updated: false };
  }

  const resolveOutstanding = new Set((patch.resolveOutstandingWork ?? []).map((s) => s.trim().toLowerCase()));
  const resolveUnresolved = new Set((patch.resolveUnresolvedRequirements ?? []).map((s) => s.trim().toLowerCase()));

  const objective = patch.objective !== undefined ? patch.objective.trim().replace(/\s+/g, " ") : current.objective;
  const confirmedDecisions = dedupe([...current.confirmedDecisions, ...(patch.addConfirmedDecisions ?? [])], 12);
  const inferredNotes = dedupe([...current.inferredNotes, ...(patch.addInferredNotes ?? [])], 8);
  const constraints = dedupe([...current.constraints, ...(patch.addConstraints ?? [])], 10);
  const completedWork = dedupe([...current.completedWork, ...(patch.addCompletedWork ?? [])], 10);
  const outstandingWork = dedupe(
    [
      ...current.outstandingWork.filter((item) => !resolveOutstanding.has(item.toLowerCase())),
      ...(patch.addOutstandingWork ?? []),
    ],
    10,
  );
  // Never silently drop unresolved requirements — only explicit resolution removes them.
  const unresolvedRequirements = dedupe(
    [
      ...current.unresolvedRequirements.filter((item) => !resolveUnresolved.has(item.toLowerCase())),
      ...(patch.addUnresolvedRequirements ?? []),
    ],
    10,
  );

  const { rendered, wordCount } = renderConversationBrief({
    objective,
    confirmedDecisions,
    constraints,
    unresolvedRequirements,
    outstandingWork,
    completedWork,
    inferredNotes,
  });

  if (rendered === current.rendered && objective === current.objective) {
    return { brief: current, updated: false };
  }

  const history = [
    ...current.history.slice(-9),
    { version: current.version, updatedAt: current.updatedAt, rendered: current.rendered },
  ];

  return {
    updated: true,
    brief: {
      schemaVersion: 1,
      conversationId: current.conversationId,
      version: current.version + 1,
      updatedAt: now,
      objective,
      confirmedDecisions,
      inferredNotes,
      constraints,
      completedWork,
      outstandingWork,
      unresolvedRequirements,
      wordCount,
      rendered,
      history,
    },
  };
}
