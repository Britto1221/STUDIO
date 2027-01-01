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
  const spatialProgram =
    customSpaces.length > 0
      ? customSpaces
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
