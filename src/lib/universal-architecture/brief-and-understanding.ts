import crypto from "node:crypto";
import { extractTextFromPdfBytes } from "@/lib/competition/brief-analyzer";
import { resolveSpecialistPacks } from "./specialist-packs";
import type {
  DrawingDeliverableType,
  ProjectRequirement,
  ProjectScale,
  ProjectSpecification,
  SpaceProgramItem,
} from "./types";

function inferScale(text: string, areaSqM?: number): ProjectScale {
  if (/\b(chair|armchair|table|lamp|furniture|product\s+design|stool)\b/i.test(text) && !/\b(building|house|office|school)\b/i.test(text)) {
    return "object";
  }
  if (/\b(interior|renovation|fit-?out|remodel)\b/i.test(text) && !/\b(masterplan|urban|tower)\b/i.test(text)) {
    return "interior";
  }
  if (/\b(masterplan|urban|district|mixed-use\s+development|public\s+realm|waterfront)\b/i.test(text)) {
    return "urban";
  }
  if (/\b(campus|hospital|complex|multi-building)\b/i.test(text)) {
    return "complex";
  }
  if (areaSqM !== undefined && areaSqM <= 45) {
    return "micro-building";
  }
  if (/\b(hybrid|floating|modular\s+bridge|amphibious|experimental)\b/i.test(text)) {
    return "hybrid";
  }
  return "building";
}

interface RequestedRoomType {
  key: string;
  name: string;
  pattern: string;
  zone: string;
  areaSqM: number;
  privacy: NonNullable<SpaceProgramItem["privacy"]>;
  daylightRequired: boolean;
}

/**
 * Ordered room vocabulary for natural-language programs ("with a living room, kitchen,
 * two bedrooms and two bathrooms"). Longer/more specific phrases come before generic ones
 * so a single mention is never counted twice. Areas are planning defaults only; explicit
 * area statements are handled separately by extractCustomSpacesFromText().
 */
const REQUESTED_ROOM_CATALOG: RequestedRoomType[] = [
  { key: "primary-bedroom", name: "Primary Bedroom", pattern: "primary bedroom|master bedroom", zone: "private", areaSqM: 16, privacy: "private", daylightRequired: true },
  { key: "guest-bedroom", name: "Guest Bedroom", pattern: "guest bedroom|guest room", zone: "private", areaSqM: 12, privacy: "private", daylightRequired: true },
  { key: "family-room", name: "Family Room", pattern: "family room", zone: "social", areaSqM: 16, privacy: "semi-private", daylightRequired: true },
  { key: "living-room", name: "Living Room", pattern: "living room|lounge|sitting room", zone: "social", areaSqM: 20, privacy: "semi-private", daylightRequired: true },
  { key: "dining-room", name: "Dining Room", pattern: "dining room|dining area", zone: "social", areaSqM: 14, privacy: "semi-private", daylightRequired: true },
  { key: "kitchen", name: "Kitchen", pattern: "kitchen", zone: "service", areaSqM: 10, privacy: "service", daylightRequired: true },
  { key: "bedroom", name: "Bedroom", pattern: "bedrooms?|bed rooms?", zone: "private", areaSqM: 12, privacy: "private", daylightRequired: true },
  { key: "bathroom", name: "Bathroom", pattern: "bathrooms?|bath rooms?", zone: "service", areaSqM: 5, privacy: "private", daylightRequired: false },
  { key: "shower-room", name: "Shower Room", pattern: "shower rooms?", zone: "service", areaSqM: 4, privacy: "private", daylightRequired: false },
  { key: "powder-room", name: "Powder Room", pattern: "powder rooms?|\\bwc\\b|toilets?", zone: "service", areaSqM: 3, privacy: "private", daylightRequired: false },
  { key: "ensuite", name: "Ensuite", pattern: "ensuites?", zone: "service", areaSqM: 5, privacy: "private", daylightRequired: false },
  { key: "study", name: "Study", pattern: "study|home office|office", zone: "work", areaSqM: 9, privacy: "semi-private", daylightRequired: true },
  { key: "utility", name: "Utility / Laundry", pattern: "utility room|laundry room|laundry", zone: "service", areaSqM: 5, privacy: "service", daylightRequired: false },
  { key: "storage", name: "Storage", pattern: "storage room|store room|storage", zone: "service", areaSqM: 3, privacy: "service", daylightRequired: false },
  { key: "garage", name: "Garage", pattern: "garage|carport", zone: "service", areaSqM: 16, privacy: "service", daylightRequired: false },
  { key: "balcony", name: "Balcony", pattern: "balcon(?:y|ies)", zone: "social", areaSqM: 5, privacy: "semi-private", daylightRequired: true },
  { key: "terrace", name: "Terrace", pattern: "terraces?", zone: "social", areaSqM: 12, privacy: "semi-private", daylightRequired: true },
  { key: "pantry", name: "Pantry", pattern: "pantr(?:y|ies)", zone: "service", areaSqM: 3, privacy: "service", daylightRequired: false },
  { key: "hallway", name: "Hallway", pattern: "hallways?|corridors?|entrance hall|\\bhall\\b", zone: "circulation", areaSqM: 5, privacy: "public", daylightRequired: false },
];

const QUANTITY_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

function parseRoomQuantity(prefix: string): number {
  const numeric = prefix.match(/\b(\d{1,2})\s+$/);
  if (numeric) return Math.max(1, Math.min(10, Number(numeric[1])));
  const word = prefix.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+$/i);
  if (word) return QUANTITY_WORDS[word[1].toLowerCase()] ?? 1;
  if (/\b(?:a|an)\s+$/i.test(prefix)) return 1;
  return 1;
}

/**
 * Extracts an explicitly requested room list from natural-language text. Returns an empty
 * array when the text does not actually enumerate a program, so briefs without room names
 * keep the specialist pack's typical spaces.
 */
export function extractRequestedRoomsFromText(text: string): SpaceProgramItem[] {
  interface RawMatch { index: number; end: number; type: RequestedRoomType; count: number }
  const consumed: Array<[number, number]> = [];
  const matches: RawMatch[] = [];

  for (const type of REQUESTED_ROOM_CATALOG) {
    const re = new RegExp(`\\b(?:${type.pattern})\\b`, "gi");
    for (const m of text.matchAll(re)) {
      const start = m.index ?? 0;
      const end = start + m[0].length;
      if (consumed.some(([s, e]) => start < e && end > s)) continue;
      consumed.push([start, end]);
      const prefix = text.slice(Math.max(0, start - 24), start);
      matches.push({ index: start, end, type, count: parseRoomQuantity(prefix) });
    }
  }

  matches.sort((a, b) => a.index - b.index);
  const distinctTypes = new Set(matches.map((m) => m.type.key));
  const totalRooms = matches.reduce((sum, m) => sum + m.count, 0);
  // Require an actual enumeration (multiple spaces or a counted room quantity) so passing
  // mentions such as "a house with a garden" never replace the default program.
  if (distinctTypes.size < 2 && totalRooms < 2) return [];

  const spaces: SpaceProgramItem[] = [];
  let idCounter = 1;
  for (const match of matches) {
    const { type, count } = match;
    for (let i = 1; i <= count; i++) {
      const name = count > 1 ? `${type.name} ${i}` : type.name;
      spaces.push({
        id: `req-sp-${idCounter++}`,
        name,
        zone: type.zone,
        targetAreaSqM: type.areaSqM,
        privacy: type.privacy,
        daylightRequired: type.daylightRequired,
      });
    }
  }
  return spaces;
}

function extractCustomSpacesFromText(text: string): SpaceProgramItem[] {
  const spaces: SpaceProgramItem[] = [];
  const lineMatches = text.matchAll(/(?:^|\n|[,;•-])\s*([A-Z][a-zA-Z0-9\s/&+-]{2,36}?)\s*[:(]\s*(\d+(?:\.\d+)?)\s*(?:m²|m2|sqm)\b/g);
  let idx = 1;
  for (const m of lineMatches) {
    const name = m[1].trim();
    const area = Number(m[2]);
    if (name && Number.isFinite(area) && area > 0) {
      spaces.push({
        id: `usr-sp-${idx++}`,
        name,
        zone: /bath|wc|kitchen|utility|storage|service|mechanical|sterile/i.test(name) ? "service" : "primary",
        targetAreaSqM: area,
        privacy: /bed|bath|wc|private/i.test(name) ? "private" : /public|lobby|plaza|reception/i.test(name) ? "public" : "semi-private",
        daylightRequired: !/storage|mechanical|wc|toilet/i.test(name),
      });
    }
  }
  return spaces;
}

export function inferProjectSpecification(input: {
  message: string;
  briefText?: string;
  pdfBytes?: Uint8Array;
  site?: Partial<ProjectSpecification["site"]>;
  title?: string;
}): ProjectSpecification {
  const pdfText = input.pdfBytes ? extractTextFromPdfBytes(input.pdfBytes) : "";
  const combinedText = [input.message, input.briefText, pdfText].filter(Boolean).join("\n").trim();

  const areaMatch = combinedText.match(/\b(\d+(?:\.\d+)?)\s*(?:m²|m2|sqm|sq\.?\s*m)(?![a-zA-Z0-9])/i);
  const targetGrossAreaSqM = areaMatch ? Number(areaMatch[1]) : undefined;
  const floorsMatch = combinedText.match(/\b(\d+)[-\s]*(?:storey|story|stories|floor|floors|level|levels)\b/i);
  const floors = floorsMatch ? Number(floorsMatch[1]) : undefined;

  const packs = resolveSpecialistPacks(combinedText);
  const primaryPack = packs[0];
  const isHybridOrUnknown = packs.length > 1 || primaryPack.id === "general-hybrid";

  const scale = inferScale(combinedText, targetGrossAreaSqM);
  const customSpaces = extractCustomSpacesFromText(combinedText);
  const requestedRooms = extractRequestedRoomsFromText(combinedText);
  const spatialProgram =
    customSpaces.length > 0
      ? customSpaces
      : requestedRooms.length > 0
        ? requestedRooms
        : packs.flatMap((p) => p.typicalSpaces).slice(0, 8);

  const requirements: ProjectRequirement[] = [];
  if (targetGrossAreaSqM !== undefined) {
    requirements.push({
      id: "req-area",
      kind: "explicit",
      statement: `Target gross area stated: ${targetGrossAreaSqM} m².`,
      sourceExcerpt: areaMatch?.[0],
    });
  } else {
    requirements.push({
      id: "req-area-missing",
      kind: "missing",
      statement: "Target gross/net area not specified; confirm spatial budget with user.",
    });
  }

  const missingInputs: string[] = [...(input.site?.missingInputs ?? [])];
  if (!input.site?.widthM || !input.site?.depthM) {
    if (scale !== "object") {
      missingInputs.push("Site/plot dimensions (width × depth)");
    }
  }
  if (!input.site?.climateZone && scale !== "object" && scale !== "interior") {
    missingInputs.push("Local climate zone & prevailing wind");
  }
  if (!input.site?.orientation && scale !== "object") {
    missingInputs.push("Solar / north orientation");
  }

  if (missingInputs.length > 0) {
    requirements.push({
      id: "req-site-missing",
      kind: "missing",
      statement: `Unverified site inputs: ${missingInputs.join("; ")}.`,
    });
  }

  for (const p of packs) {
    for (const std of p.applicableStandards) {
      requirements.push({
        id: `std-${p.id}`,
        kind: p.id === "competition-ifa-2027" ? "explicit" : "recommendation",
        statement: std,
      });
    }
  }

  const drawingsSet = new Set<DrawingDeliverableType>();
  for (const p of packs) {
    for (const d of p.defaultDrawings) drawingsSet.add(d);
  }

  const presOverride = packs.find((p) => p.presentationOverride)?.presentationOverride;

  const clarificationQuestions: string[] = [];
  if (targetGrossAreaSqM === undefined && customSpaces.length === 0) {
    clarificationQuestions.push("What target floor area (m²) or room list should govern the spatial program?");
  }
  if (missingInputs.length > 0) {
    clarificationQuestions.push(`Can you confirm: ${missingInputs.join(", ")}?`);
  }

  const typology =
    packs.length > 1
      ? packs.map((p) => p.id).join("+")
      : primaryPack.id;

  return {
    projectId: `proj-${crypto.createHash("sha1").update(combinedText).digest("hex").slice(0, 10)}`,
    title:
      input.title ??
      (input.message.length > 72 ? `${input.message.slice(0, 69)}...` : input.message),
    userIntent: input.message,
    projectType: primaryPack.name.replace(/\s+Pack$/, ""),
    typology,
    scale,
    isHybridOrUnknown,
    activePackIds: packs.map((p) => p.id),
    site: {
      location: input.site?.location,
      contextType: input.site?.contextType,
      widthM: input.site?.widthM,
      depthM: input.site?.depthM,
      climateZone: input.site?.climateZone,
      orientation: input.site?.orientation,
      constraints: input.site?.constraints ?? [],
      missingInputs,
    },
    spatialProgram,
    areaConstraints: {
      targetGrossAreaSqM,
    },
    geometryConstraints: {
      floors,
    },
    structuralRequirements: [],
    environmentalConditions: input.site?.climateZone ? [input.site.climateZone] : [],
    materials: [],
    regulatoryConstraints: packs.flatMap((p) => p.applicableStandards),
    designReferences: [],
    deliverables: {
      drawings: Array.from(drawingsSet),
      presentation: {
        purpose: presOverride?.purpose ?? "concept-deck",
        sheetCount: presOverride?.sheetCount ?? (scale === "object" ? 2 : 3),
        format: presOverride?.format ?? "png",
        orientation: presOverride?.orientation ?? "landscape",
        maxFileSizeMb: presOverride?.maxFileSizeMb,
        language: presOverride?.language ?? "English",
        anonymityRequired: presOverride?.anonymityRequired ?? false,
        aiDisclosureRequired: presOverride?.aiDisclosureRequired ?? false,
        staticImageryOnly: presOverride?.staticImageryOnly ?? true,
      },
      evaluationCriteria: packs.flatMap((p) => p.evaluationCriteria),
    },
    requirements,
    uncertainties: missingInputs,
    assumptions:
      missingInputs.length > 0
        ? ["Hypothetical/assumed site & climate defaults used only until user supplies measured values."]
        : [],
    clarificationQuestions,
    provenance: {
      sourceType: input.pdfBytes ? "pdf" : input.briefText ? "brief-text" : "natural-language",
      extractedAtIso: new Date().toISOString(),
      profileId: primaryPack.id,
    },
  };
}
