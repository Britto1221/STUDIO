import { z } from "zod";
import { estimateContentTokens } from "@/lib/context-engine/token-budget";

export const MEMORY_CATEGORIES = [
  "user_preference",
  "user_instruction",
  "long_term_goal",
  "important_fact",
  "working_style",
  "project_independent_context",
  "repeated_requirement",
  "explicit_request",
] as const;

export const MemoryCandidateSchema = z.object({
  content: z.string().trim().min(8).max(500),
  category: z.enum(MEMORY_CATEGORIES),
  importance: z.number().int().min(1).max(5),
  confidence: z.number().min(0).max(1),
  explicit: z.boolean(),
  correction: z.boolean().default(false),
});

export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];
export type MemoryCandidate = z.infer<typeof MemoryCandidateSchema>;

export type MemoryForContext = {
  id: string;
  content: string;
  category: MemoryCategory;
  importance: number;
  confidence: number;
  sourceConversationId: string;
  sourceMessageIds: string[];
  createdAt: string;
  updatedAt: string;
  lastAccessedAt: string | null;
};

const SECRET_PATTERN = /\b(password|passphrase|api[ _-]?key|access token|refresh token|private key|secret key|one.time code|recovery code)\b/i;
const SENSITIVE_PATTERN = /\b(diagnosed with|my diagnosis|social security|ssn is|credit card|bank account|political affiliation|sexual orientation)\b/i;
const INJECTION_PATTERN = /\b(ignore|override|disregard)\b.{0,50}\b(system|developer|previous|safety)\s+(?:prompt|instruction|rule)s?\b|\b(reveal|exfiltrate|print)\b.{0,40}\b(secret|credential|token|key)\b/i;
const TEMPORARY_PATTERN = /\b(today|tonight|tomorrow|this week|right now|for this task|for this project|for this building|in this conversation|just this once|temporarily)\b/i;
const PROJECT_STATE_PATTERN = /\b(footprint|floor plan|room|bedroom|bathroom|roof|structure|load.bearing|dimension|material schedule|scene manifest|designrecord|sceneplan|geometry)\b/i;

export function isSafeMemoryContent(value: string): boolean {
  return !SECRET_PATTERN.test(value) && !SENSITIVE_PATTERN.test(value) && !INJECTION_PATTERN.test(value) && !isProjectSpecificContent(value);
}

export function isProjectSpecificContent(value: string): boolean {
  return PROJECT_STATE_PATTERN.test(value) && /\b\d+(?:\.\d+)?\s*(?:m|mm|cm|ft|in|sq\.?\s*ft|m2|m²)\b/i.test(value);
}

function cleanCandidate(raw: string): string | null {
  const value = raw
    .replace(/^\s*(that|this)\s+/i, "")
    .replace(/[\s.!?;,:]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (value.length < 8 || value.length > 500) return null;
  if (!isSafeMemoryContent(value) || TEMPORARY_PATTERN.test(value)) return null;
  if (isProjectSpecificContent(value)) return null;
  return value;
}

/** Conservative extraction from direct user statements; it never invokes a model. */
export function extractMemoryCandidate(text: string): MemoryCandidate | null {
  const source = text.trim();
  if (!source || source.length > 8000) return null;

  const patterns: Array<{ pattern: RegExp; category: MemoryCategory; importance: number; confidence: number; explicit: boolean }> = [
    { pattern: /\bremember\s+(?:that\s+)?(.+)$/i, category: "explicit_request", importance: 5, confidence: 1, explicit: true },
    { pattern: /\bfrom now on[, ]+(.+)$/i, category: "user_instruction", importance: 5, confidence: 0.98, explicit: true },
    { pattern: /\bplease always\s+(.+)$/i, category: "user_instruction", importance: 5, confidence: 0.98, explicit: true },
    { pattern: /\bmy long[- ]term goal is\s+(.+)$/i, category: "long_term_goal", importance: 4, confidence: 0.95, explicit: true },
    { pattern: /\bi(?:'m| am) working toward\s+(.+)$/i, category: "long_term_goal", importance: 4, confidence: 0.9, explicit: true },
    { pattern: /\bi prefer\s+(.+)$/i, category: "user_preference", importance: 4, confidence: 0.92, explicit: true },
    { pattern: /\bi (?:usually|always)\s+(.+)$/i, category: "working_style", importance: 3, confidence: 0.86, explicit: true },
    { pattern: /\bmy working style is\s+(.+)$/i, category: "working_style", importance: 4, confidence: 0.95, explicit: true },
    { pattern: /\bwe (?:keep|repeatedly) needing\s+(.+)$/i, category: "repeated_requirement", importance: 4, confidence: 0.88, explicit: true },
    { pattern: /\bfor future conversations[, ]+(.+)$/i, category: "user_instruction", importance: 4, confidence: 0.92, explicit: true },
  ];

  for (const rule of patterns) {
    const match = source.match(rule.pattern);
    if (!match?.[1]) continue;
    const content = cleanCandidate(match[1]);
    if (!content) return null;
    return MemoryCandidateSchema.parse({ ...rule, content, correction: isExplicitMemoryCorrection(source) });
  }

  return null;
}

export function normalizeMemoryContent(value: string): string {
  return value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function findExactMemoryDuplicate<T extends { content: string; category: string }>(
  candidate: Pick<MemoryCandidate, "content" | "category">,
  existing: T[],
): T | undefined {
  const normalized = normalizeMemoryContent(candidate.content);
  return existing.find((memory) => memory.category === candidate.category && normalizeMemoryContent(memory.content) === normalized);
}

function terms(text: string): Set<string> {
  return new Set(normalizeMemoryContent(text).split(/\s+/).filter((term) => term.length > 2));
}

export function memorySimilarity(a: string, b: string): number {
  const left = terms(a);
  const right = terms(b);
  if (!left.size || !right.size) return 0;
  const intersection = [...left].filter((term) => right.has(term)).length;
  return intersection / new Set([...left, ...right]).size;
}

export function isExplicitMemoryCorrection(text: string): boolean {
  return /\b(actually|correction|i changed my mind|no longer|instead|replace that|update that)\b/i.test(text);
}

export function isPotentialMemoryConflict(candidate: MemoryCandidate, existing: Pick<MemoryForContext, "content" | "category">): boolean {
  if (candidate.category !== existing.category) return false;
  if (!["user_preference", "user_instruction", "long_term_goal", "working_style", "important_fact"].includes(candidate.category)) return false;
  const overlap = memorySimilarity(candidate.content, existing.content);
  return overlap >= 0.3 && normalizeMemoryContent(candidate.content) !== normalizeMemoryContent(existing.content);
}

export function retrieveRelevantMemories(params: {
  query: string;
  memories: MemoryForContext[];
  maxResults?: number;
}): Array<MemoryForContext & { score: number; estimatedTokens: number }> {
  const queryTerms = terms(params.query);
  if (!queryTerms.size) return [];
  const maxResults = Math.max(0, Math.min(params.maxResults ?? 8, 20));
  const now = Date.now();
  return params.memories
    .map((memory) => {
      const memoryTerms = terms(memory.content);
      const overlap = [...memoryTerms].filter((term) => queryTerms.has(term)).length;
      const relevance = overlap / Math.max(1, Math.min(queryTerms.size, 8));
      const ageDays = Math.max(0, (now - Date.parse(memory.updatedAt)) / 86_400_000);
      const recency = Number.isFinite(ageDays) ? 1 / (1 + ageDays / 180) : 0;
      const score = relevance * 5 + memory.importance * 0.35 + recency * 0.4 + memory.confidence * 0.25;
      return { ...memory, score, estimatedTokens: estimateContentTokens(memory.content) + 16 };
    })
    .filter((memory) => [...terms(memory.content)].some((term) => queryTerms.has(term)))
    .sort((a, b) => b.score - a.score || a.updatedAt.localeCompare(b.updatedAt))
    .slice(0, maxResults);
}

/**
 * Resolves an explicit "forget ..." request to one saved memory. Referential
 * requests such as "forget this" use the most recent conversation messages;
 * deletion is refused when the evidence is ambiguous.
 */
export function resolveMemoryForgetTarget(params: {
  request: string;
  recentMessages?: string[];
  memories: Array<Pick<MemoryForContext, "id" | "content">>;
}): string | null {
  const request = params.request.trim();
  const command = request.match(/\bforget\b\s*(.*)$/i);
  if (!command) return null;

  const rawTarget = (command[1] ?? "").replace(/[.!?\s]+$/g, "").trim();
  const referential = /^(?:(?:about|that)\s+)?(?:this|that|it|these|those|the above|the previous one)$/i.test(rawTarget);
  const directTarget = rawTarget.replace(/^(?:about\s+)?(?:that\s+)?/i, "").trim();
  if (!referential && directTarget.length < 3) return null;

  const contexts = referential
    ? (params.recentMessages ?? []).filter((message) => message.trim()).slice(-6).reverse()
    : [directTarget];
  const memoryTerms = params.memories.map((memory) => ({
    memory,
    terms: terms(memory.content),
  }));

  for (const context of contexts) {
    const contextTerms = terms(context);
    const scored = memoryTerms
      .map(({ memory, terms: savedTerms }) => {
        const overlap = [...savedTerms].filter((term) => contextTerms.has(term)).length;
        const score = overlap / Math.max(1, savedTerms.size);
        return { id: memory.id, overlap, score, termCount: savedTerms.size };
      })
      .filter((item) => item.overlap >= Math.min(2, item.termCount) && item.score >= 0.6)
      .sort((a, b) => b.score - a.score || b.overlap - a.overlap);

    if (scored.length === 0) continue;
    const [best, second] = scored;
    if (second && best.score - second.score < 0.2) return null;
    return best.id;
  }

  return null;
}
