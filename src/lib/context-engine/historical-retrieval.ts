import type { OpenRouterContentPart } from "@/lib/openrouter/adapter";
import { estimateContentTokens } from "./token-budget";
import type { ContextMessageInput, RetrievedHistoricalReference } from "./types";

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "have", "what", "when",
  "where", "which", "your", "into", "about", "please", "could", "would", "should",
  "make", "create", "design", "using", "earlier", "previous", "continue", "use",
]);

const DECISION_MARKERS =
  /\b(dimension|dimensions|footprint|height|width|length|area|m²|m2|roof|material|timber|concrete|steel|glass|budget|constraint|must|decision|reject|undo|change|bedroom|floor|storey|story)\b/i;

export function contentToPlainText(content: string | OpenRouterContentPart[]): string {
  if (typeof content === "string") return content;
  return content
    .map((p) => (p.type === "text" ? p.text : "[image]"))
    .join(" ")
    .trim();
}

function extractKeywords(text: string): string[] {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9².\-_]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
  return Array.from(new Set(tokens));
}

/**
 * Staged historical retrieval over older active-branch messages:
 * 1. Exact identifier / dimension / artifact ref match
 * 2. Keyword overlap with current prompt
 * 3. Decision / constraint marker boost when user references prior context
 */
export function retrieveRelevantHistory(params: {
  currentPrompt: string;
  olderMessages: ContextMessageInput[];
  maxResults?: number;
}): RetrievedHistoricalReference[] {
  const { currentPrompt, olderMessages, maxResults = 6 } = params;
  if (olderMessages.length === 0) return [];

  const keywords = extractKeywords(currentPrompt);
  const refsEarlier = /\b(earlier|previous|before|undo|revert|remember|original|dimensions?|material|roof|last time)\b/i.test(
    currentPrompt,
  );
  const uuidsInPrompt = currentPrompt.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi) ?? [];

  if (keywords.length === 0 && !refsEarlier && uuidsInPrompt.length === 0) {
    return [];
  }

  const scored: RetrievedHistoricalReference[] = [];

  for (const msg of olderMessages) {
    if (msg.role === "system" || msg.isActiveBranch === false) continue;
    const text = contentToPlainText(msg.content);
    if (!text) continue;
    const lower = text.toLowerCase();

    let score = 0;
    const reasons: string[] = [];

    // Stage 1: Exact ID / artifact ref match
    for (const id of uuidsInPrompt) {
      if (msg.id === id || lower.includes(id.toLowerCase()) || (msg.artifactRefs ?? []).includes(id)) {
        score += 10;
        reasons.push(`exact-id:${id.slice(0, 8)}`);
      }
    }

    // Stage 2: Keyword overlap
    const matchedKws = keywords.filter((kw) => lower.includes(kw));
    if (matchedKws.length > 0) {
      score += matchedKws.length * 2.5;
      reasons.push(`keywords:${matchedKws.slice(0, 4).join(",")}`);
    }

    // Stage 3: Decision/constraint metadata boost
    if (refsEarlier && DECISION_MARKERS.test(text)) {
      score += 3;
      reasons.push("decision-constraint");
    }

    if (score >= 2.5) {
      const excerpt = text.length > 420 ? `${text.slice(0, 417)}...` : text;
      scored.push({
        messageId: msg.id,
        createdAt: msg.createdAt,
        role: msg.role,
        excerpt,
        matchReason: reasons.join("; "),
        score,
        estimatedTokens: estimateContentTokens(excerpt),
      });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults);
}
