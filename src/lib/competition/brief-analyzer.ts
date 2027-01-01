import type {
  CompetitionBriefProfile,
  ExtractedRequirement,
  IfaCategoryDefinition,
} from "./types";

export const IFA_SIX_CATEGORIES: readonly IfaCategoryDefinition[] = [
  {
    id: "environmental_stewardship",
    code: "A",
    title: "Environmental Stewardship",
    considerations: [
      "Net-zero or net-positive energy",
      "Water harvesting",
      "Waste reduction & low-carbon materials",
      "Recycled or locally sourced materials",
      "Design for disassembly & minimal site disruption",
      "Biodiversity & microclimate enhancement",
    ],
  },
  {
    id: "urban_fabric",
    code: "B",
    title: "Integration with Urban Fabric",
    considerations: [
      "Neighborhood character & contextual scale",
      "Relationship with streetscape & community connection",
      "Activation of leftover or underutilized urban spaces",
      "Integration with surrounding buildings",
    ],
  },
  {
    id: "realism_representation",
    code: "C",
    title: "Realism in Representation",
    considerations: [
      "Honest materiality, accurate textures, construction joints & structural depths",
      "Realistic spatial constraints, egress & accessibility",
      "Convincing architectural visualization",
    ],
  },
  {
    id: "programmatic_innovation",
    code: "D",
    title: "Programmatic Innovation",
    considerations: [
      "Multifunctional spaces, transforming furniture & kinetic elements",
      "Efficient circulation & live-work possibilities",
      "Changing demographic needs & multigenerational adaptability",
      "Private and shared spaces",
    ],
  },
  {
    id: "speculative_building_science",
    code: "E",
    title: "Speculative Building Science",
    considerations: [
      "Advanced insulation, responsive facades & biomimetic skins",
      "Off-grid technologies & localized energy systems",
      "Automated climate control & extreme-weather resilience",
    ],
  },
  {
    id: "novel_visualization",
    code: "F",
    title: "Novel Visualization",
    considerations: [
      "Atmospheric visualization & distinctive perspectives",
      "Diagrammatic clarity, spatial storytelling & strong composition",
      "Lighting & graphic communication",
    ],
  },
] as const;

export const IFA_COMPACT_LIVING_2027_PROFILE: CompetitionBriefProfile = {
  competitionName: "IFA Compact Living 2027",
  organizingInstitution: "International Forum for Architecture",
  designTheme: "Compact living / tiny-house architecture",
  areaTargetSqM: 28,
  areaConfirmationRequired: true,
  maxBoards: 4,
  submissionFormat: "JPEG",
  maxFileSizeMb: 10,
  language: "English",
  anonymityRequired: true,
  aiDisclosureRequired: true,
  staticImageryOnly: true,
  categories: [...IFA_SIX_CATEGORIES],
  requirements: [
    { id: "req-area", classification: "explicit", text: "28 m² central compact-home design challenge (confirm gross vs net interpretation with user)." },
    { id: "req-boards", classification: "explicit", text: "Up to 4 presentation boards of any dimensions and orientation." },
    { id: "req-format", classification: "explicit", text: "JPEG format, maximum 10 MB per board, static imagery only (no video/audio)." },
    { id: "req-lang", classification: "explicit", text: "All board text must be in English." },
    { id: "req-anon", classification: "explicit", text: "Anonymous submission: no personal names, company logos, or school affiliations." },
    { id: "req-ai", classification: "explicit", text: "AI use is permitted but requires explicit disclosure of AI tools used." },
    { id: "rec-6cat", classification: "recommendation", text: "Address the six IFA design consideration categories (A–F) appropriately for the chosen context." },
    { id: "opt-4board", classification: "optional", text: "Suggested 4-board narrative split (Concept/Context, Architectural Design, Experience/Performance, Construction/Innovation) is customizable." },
    { id: "miss-site", classification: "missing", text: "Specific site plot dimensions, climate zone, and local building code jurisdiction are not mandated in the brief." },
    { id: "assump-area", classification: "assumption", text: "Assumes 28 m² refers to enclosed net/gross interior footprint unless user specifies loft/outdoor exclusions." },
  ],
};

/**
 * Extracts readable ASCII/UTF-8 text strings from a PDF buffer (paren-enclosed PDF text literals)
 * or plain text input without executing embedded scripts.
 */
export function extractTextFromPdfBytes(bytes: Uint8Array): string {
  const raw = Buffer.from(bytes).toString("latin1");
  if (!raw.startsWith("%PDF")) {
    return Buffer.from(bytes).toString("utf8");
  }
  const literals = Array.from(raw.matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g)).map((m) =>
    m[1].replace(/\\([()\\])/g, "$1").replace(/\\n/g, "\n").replace(/\\r/g, " "),
  );
  const cleaned = literals.join(" ").replace(/\s+/g, " ").trim();
  return cleaned.length > 0 ? cleaned : raw.replace(/[^\x20-\x7E\n]+/g, " ").replace(/\s+/g, " ").trim();
}

export function analyzeCompetitionBrief(rawText: string): CompetitionBriefProfile {
  const text = rawText.trim();
  const isIfa = /IFA|International Forum for Architecture|Compact Living/i.test(text);

  const areaMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:m²|m2|sqm|sq\.?\s*m)/i);
  const boardsMatch = text.match(/(\d+)\s*(?:presentation\s*)?boards?/i);
  const sizeMatch = text.match(/(\d+(?:\.\d+)?)\s*MB/i);

  const areaTargetSqM = areaMatch ? Number(areaMatch[1]) : isIfa ? 28 : null;
  const maxBoards = boardsMatch ? Math.max(1, Math.min(12, Number(boardsMatch[1]))) : 4;
  const maxFileSizeMb = sizeMatch ? Number(sizeMatch[1]) : 10;

  const requirements: ExtractedRequirement[] = [];
  if (areaTargetSqM !== null) {
    requirements.push({
      id: "ext-area",
      classification: "explicit",
      text: `Target floor area extracted: ${areaTargetSqM} m².`,
      sourceExcerpt: areaMatch?.[0],
    });
  } else {
    requirements.push({
      id: "miss-area",
      classification: "missing",
      text: "Target floor area was not specified in the brief text.",
    });
  }

  requirements.push({
    id: "ext-boards",
    classification: "explicit",
    text: `Maximum ${maxBoards} JPEG board(s), <= ${maxFileSizeMb} MB each.`,
  });

  if (/anonym|no personal names|no.*logos/i.test(text) || isIfa) {
    requirements.push({
      id: "ext-anon",
      classification: "explicit",
      text: "Anonymous submission required (no personal names, company logos, or school affiliations).",
    });
  }
  if (/AI\s*(?:use|disclosure|tools)/i.test(text) || isIfa) {
    requirements.push({
      id: "ext-ai",
      classification: "explicit",
      text: "AI tool disclosure required on submission.",
    });
  }
  if (!/site\s*(?:dimensions|address|plot)/i.test(text)) {
    requirements.push({
      id: "miss-site",
      classification: "missing",
      text: "Site dimensions, climate zone, and jurisdiction are absent and require user confirmation.",
    });
  }

  requirements.push({
    id: "rec-deliverables",
    classification: "recommendation",
    text: "Suggested content deliverables: site plan, floor plans, elevations, sections, key details, structural diagrams, and perspectives (flexible, not mandatory).",
  });

  requirements.push({
    id: "assump-climate",
    classification: "assumption",
    text: "Temperate climate and standard compact-living egress/clearance benchmarks assumed unless site-specific data is provided.",
  });

  return {
    competitionName: isIfa ? "IFA Compact Living 2027" : "Uploaded Architectural Competition",
    organizingInstitution: /International Forum for Architecture/i.test(text)
      ? "International Forum for Architecture"
      : "Unspecified Organizer",
    designTheme: isIfa ? "Compact living / tiny-house architecture" : "Architectural design competition",
    areaTargetSqM,
    areaConfirmationRequired: true,
    maxBoards,
    submissionFormat: "JPEG",
    maxFileSizeMb,
    language: "English",
    anonymityRequired: /anonym|no personal names/i.test(text) || isIfa,
    aiDisclosureRequired: /AI/i.test(text) || isIfa,
    staticImageryOnly: true,
    categories: [...IFA_SIX_CATEGORIES],
    requirements,
  };
}
