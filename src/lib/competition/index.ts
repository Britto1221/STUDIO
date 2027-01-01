export * from "./types";
export * from "./brief-analyzer";
export * from "./concept-and-site";
export * from "./space-and-tech";
export * from "./architectural-diagrams";
export * from "./evaluation-and-boards";

import { analyzeCompetitionBrief, IFA_COMPACT_LIVING_2027_PROFILE } from "./brief-analyzer";
import { analyzeSiteContext, generateDistinctConcepts } from "./concept-and-site";

export interface CompetitionChatActionResult {
  handled: boolean;
  intent: "GENERAL_CHAT" | "CREATE_ARTIFACT";
  replyText: string;
  artifactTitle?: string;
}

export function resolveCompetitionChatAction(
  message: string,
): CompetitionChatActionResult {
  const lower = message.toLowerCase();
  const isCompetitionQuery =
    /\b(competition\s+brief|ifa\s+compact|compact\s+living\s+2027|presentation\s+board|submission\s+compl|complies?\s+with\s+the\s+competition|tiny[-\s]house\s+concept|28\s*m[²2]\s*(compact|living|unit|competition))\b/i.test(
      message,
    );

  if (!isCompetitionQuery) {
    return { handled: false, intent: "GENERAL_CHAT", replyText: "" };
  }

  if (/\b(analyze|extract|brief|requirement|read)\b/i.test(lower) && /\b(brief|pdf|ifa|competition)\b/i.test(lower)) {
    const profile = analyzeCompetitionBrief(message);
    return {
      handled: true,
      intent: "GENERAL_CHAT",
      replyText: [
        `Competition Brief Analysis — ${profile.competitionName} (${profile.organizingInstitution})`,
        `• Central Area Target: ${profile.areaTargetSqM} m² (requires confirmation if outdoor/loft exclusions apply).`,
        `• Submission Rules: Max ${profile.maxBoards} ${profile.submissionFormat} boards (<= ${profile.maxFileSizeMb} MB each), English text, static imagery only, strict anonymity + AI tool disclosure.`,
        `• Extracted ${profile.requirements.length} requirements (${profile.requirements.filter((r) => r.classification === "explicit").length} explicit, ${profile.requirements.filter((r) => r.classification === "missing").length} missing/unverified).`,
        `• 6 Evaluation Categories (A–F): ${profile.categories.map((c) => `${c.code}. ${c.title}`).join(" | ")}`,
      ].join("\n"),
    };
  }

  if (/\b(concept|idea|option|scheme)\b/i.test(lower)) {
    const concepts = generateDistinctConcepts(IFA_COMPACT_LIVING_2027_PROFILE);
    return {
      handled: true,
      intent: "GENERAL_CHAT",
      replyText: [
        `Generated ${concepts.length} distinct 28 m² competition concepts for ${IFA_COMPACT_LIVING_2027_PROFILE.competitionName}:`,
        ...concepts.map(
          (c, idx) =>
            `${idx + 1}. ${c.title} — ${c.centralIdea} (Spatial Efficiency ${c.scores.spatialEfficiency}/10, Environmental ${c.scores.environmentalPerformance}/10)`,
        ),
        "Select a concept to generate its coordinated 3D model, 7 architectural views, and 4 JPEG presentation boards.",
      ].join("\n"),
    };
  }

  if (/\b(compl|validat|anonym|submit|check)\b/i.test(lower)) {
    const site = analyzeSiteContext({ contextType: "dense-urban-infill" });
    return {
      handled: true,
      intent: "GENERAL_CHAT",
      replyText: [
        `Competition Compliance & Readiness Pre-Check (${IFA_COMPACT_LIVING_2027_PROFILE.competitionName}):`,
        `• Board Spec: Up to 4 JPEG boards, <= 10 MB each, English text, static imagery only.`,
        `• Anonymity & AI Disclosure: Required before export.`,
        `• Missing Site Inputs Flagged: ${site.missingData.join("; ")}.`,
      ].join("\n"),
    };
  }

  return {
    handled: true,
    intent: "CREATE_ARTIFACT",
    artifactTitle: "IFA Compact Living 2027 — Solar Courtyard Loft (28 m²)",
    replyText:
      "Prepared competition architectural design artifact (28 m² Solar Courtyard Loft) with coordinated 7-view architectural drawings and 4-board JPEG presentation layout.",
  };
}
