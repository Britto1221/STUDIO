import { inspectModel, type InspectionReport } from "@/lib/architecture/inspect";
import { AiError } from "@/lib/gemini/policy";
import { retrieveContextualKnowledge, retrieveKnowledge } from "@/lib/architecture/knowledge";
import { retrieveReferenceIntelligence } from "@/lib/architecture/reference-index";
import { precedentsForText } from "@/lib/architecture/precedents";
import { describeMonuments, MONUMENT_SOURCE_REVISION, retrieveMonuments } from "@/lib/architecture/monuments";
import { floorAreaSqm } from "@/lib/geometry/floor-area";
import { architecturalStage, executeArchitecturalToolAsync, inspectToolModel, isCanonicalEdit, type ArchitecturalDraft, type ArchitecturalToolContext } from "@/lib/vision/tools";
import type { ReferenceView } from "@/lib/geometry/camera-views";
import type { z } from "zod";
import { applyOperations, type ModelOperation } from "@/lib/model/operations";
import { MATERIAL_NAMES } from "@/lib/model/materials";
import type { Geometry, SpecFact } from "@/lib/vision/schemas";
import type { ConstructionPlan } from "@/lib/vision/construction-schema";
import type { SpatialProgram } from "@/lib/vision/spatial-program";
import { runCalculatorBlock } from "./calc-runner";
import type {
  Artifact3dBlock,
  ChatAttachment,
  DocumentBlock,
  ErrorRecoveryBlock,
  GenUiBlock,
  GeometryProtectionBlock,
  PaletteBlock,
  ToolCallSummary,
} from "./schema";
import { renderGeometryThumbnailSvg } from "./thumbnail";
import { modelEvolutionSvg, modelSketchSvg } from "@/features/vision/sheets/vector-sketch";
import { compileConstruction } from "@/lib/vision/construction";
import { inspectReferenceCoverage } from "@/lib/vision/reference-coverage";
import { uniformStoreyHeightFact } from "@/lib/vision/answers";
import { drawingSetPdf } from "@/features/vision/sheets/drawing-set";

export type ChatOrchestratorInput = {
  message: string;
  attachments?: ChatAttachment[];
  activeGeometry?: Geometry | null;
  activeArtifactTitle?: string;
  activeSpatialProgram?: SpatialProgram;
  activeConstructionPlan?: ConstructionPlan;
  activeDraft?: z.infer<typeof ArchitecturalDraft>;
  confirmedFacts?: SpecFact[];
  savedDefinitions?: NonNullable<ConstructionPlan["programs"]>["definitions"];
  toolPreference?: string;
  signal?: AbortSignal;
  history?: { role: "user" | "assistant" | "system"; content: string }[];
  projectContext?: { name: string; tasks?: { title: string; status: string }[]; specsCount?: number } | null;
  claudeSynthesis?: (args: {
    message: string;
    knowledgeDigest: string;
    contextSummary: string;
    toolContext: ArchitecturalToolContext;
  }) => Promise<{ replyText: string; usedTools: ToolCallSummary[]; interruption?: AiError } | null>;
  /** @deprecated Compatibility hook for existing Vision integrations. */
  geminiSynthesis?: (args: {
    message: string;
    knowledgeDigest: string;
    contextSummary: string;
    toolContext: ArchitecturalToolContext;
  }) => Promise<{ replyText: string; usedTools: ToolCallSummary[]; interruption?: AiError } | null>;
};

export type ChatOrchestratorOutput = {
  replyText: string;
  blocks: GenUiBlock[];
  toolCalls: ToolCallSummary[];
  createdGeometry?: Geometry;
  createdMonument?: { id: string; name: string; revision: typeof MONUMENT_SOURCE_REVISION };
  createdTitle?: string;
  thumbnailUrl?: string;
  createdOperations?: ModelOperation[];
  revisedConstructionSource?: ConstructionPlan;
  createdInspection?: InspectionReport;
  createdSource?: {
    constructionPlan: ConstructionPlan;
    spatialProgram?: SpatialProgram;
    subsequentOperations: ModelOperation[];
    referenceDigest: string;
    imageReferences: { id: string; name: string; mime: string }[];
    inspection: InspectionReport;
    conceptSelection?: ArchitecturalToolContext["conceptSelection"];
  };
  errorCode?: string | null;
  createdDraft?: z.infer<typeof ArchitecturalDraft>;
  architecturalStatus?: "incomplete_draft" | "review_ready";
};

const TEXT_ONLY_RE = /\b(text alone|text only|plain text|just text|no cards|no widgets)\b/i;

const checkpoints = ["Brief understood", "Concept developed", "Massing alternatives", "Concept selected", "Functional organisation",
  "Architectural composition", "Exterior development", "Façade and roof detailing", "Component composition", "Landscape development",
  "Architectural inspection", "Targeted correction", "Rendering and vector drawings", "Final presentation"];

function architecturalCheckpoint(ctx: ArchitecturalToolContext, prior: NonNullable<ChatOrchestratorInput["activeDraft"]>["workflow"],
  events: ToolCallSummary[], inspection: InspectionReport | null, presented: boolean) {
  const succeeded = (name: string) => events.some((event) => event.name === name && event.status === "ok");
  const changed = new Set(ctx.appliedOperations?.map(({ kind }) => kind));
  const hasEdit = (...kinds: ModelOperation["kind"][]) => kinds.some((kind) => changed.has(kind));
  if (!prior && !ctx.model && !ctx.spatialProgram && !ctx.plan && !succeeded("retrieve_architectural_knowledge")) return undefined;
  const evidence = [Boolean(ctx.spatialProgram) || succeeded("retrieve_architectural_knowledge"), Boolean(ctx.plan || ctx.compiledPlan || ctx.savedPlan),
    Boolean(ctx.conceptOptions || ctx.conceptSelection), Boolean(ctx.conceptSelection), inspection?.spatial?.ok === true,
    hasEdit("add_mass", "edit_mass"), hasEdit("add_entry_canopy", "develop_entrance"),
    hasEdit("set_facade", "develop_facade_zone", "set_roof", "add_roof_junction", "compose_architectural_assembly"),
    hasEdit("add_concept", "add_program", "add_form", "compose_architectural_assembly", "add_connecting_bridge", "compose_double_height_space", "transform_form", "array_form", "boolean_form"),
    hasEdit("add_site_area", "plant_site_area", "compose_architectural_assembly"), Boolean(inspection),
    ctx.stage === "correction" && changed.size > 0, Boolean(ctx.vectorDrawing) || succeeded("capture_model_viewpoints"), presented];
  const completed = checkpoints.filter((name, index) => evidence[index] || (index !== 4 && prior?.completed.includes(name)));
  const unresolved = inspection?.spatial?.spaces.filter(({ missing }) => missing.length).map(({ id }) => id) ?? prior?.unresolved ?? [];
  const next = ctx.model ? (unresolved.length ? checkpoints[4] : checkpoints.slice(5).find((name) => !completed.includes(name)))
    : checkpoints.slice(0, 4).find((name) => !completed.includes(name));
  return { completed, unresolved, next: next ?? "Review the saved design and deliverables" };
}

function firstNumberAfter(text: string, patterns: RegExp[]): number | undefined {
  for (const re of patterns) {
    const match = text.match(re);
    if (match?.[1]) {
      const value = Number(match[1]);
      if (Number.isFinite(value)) return value;
    }
  }
  return undefined;
}

function estimateFloorAreaSqm(input: Geometry): number {
  return Number(floorAreaSqm(input).toFixed(1));
}

function inspectionSummary(report: InspectionReport): string {
  const { error, issue, note } = report.counts;
  if (error === 0 && issue === 0) return note > 0 ? `automated checks: ${note} note${note === 1 ? "" : "s"}` : "automated checks: no reported issues";
  return `${error} error${error === 1 ? "" : "s"}, ${issue} issue${issue === 1 ? "" : "s"}`;
}

function detectCalculatorIntent(text: string, toolPref?: string): { slug: string; inputs: Record<string, unknown> } | null {
  const q = text.toLowerCase();

  if (toolPref === "staircase" || /\b(stair|staircase|riser|tread|flight)\b/.test(q)) {
    let rise = firstNumberAfter(text, [
      /(?:rise|floor[- ]to[- ]floor|height)\s*(?:of|is|=|:)?\s*(-?\d+(?:\.\d+)?)\s*(mm|m)?/i,
    ]);
    if (rise !== undefined && rise > 0 && rise < 20 && !/\bmm\b/i.test(text)) rise *= 1000;
    const desiredRiser = firstNumberAfter(text, [/(?:desired\s*)?riser\s*(?:of|is|=|:)?\s*(-?\d+(?:\.\d+)?)/i]);
    const tread = firstNumberAfter(text, [/tread\s*(?:of|is|=|:)?\s*(-?\d+(?:\.\d+)?)/i]);
    const width = firstNumberAfter(text, [/width\s*(?:of|is|=|:)?\s*(-?\d+(?:\.\d+)?)/i]);
    const layout = /straight/i.test(q)
      ? "straight"
      : /u[- ]?shaped/i.test(q)
        ? "u-shaped"
        : /l[- ]?shaped/i.test(q)
          ? "l-shaped"
          : /dog[- ]?legged/i.test(q) ? "dog-legged" : undefined;
    return {
      slug: "staircase",
      inputs: {
        ...(rise !== undefined ? { rise } : {}),
        ...(desiredRiser !== undefined ? { desiredRiser } : {}),
        ...(tread !== undefined ? { tread } : {}),
        ...(width !== undefined ? { width } : {}),
        ...(layout ? { layout } : {}),
      },
    };
  }

  if (toolPref === "ramp" || /\b(ramp|wheelchair\s*slope|gradient)\b/.test(q)) {
    const rise = firstNumberAfter(text, [/(?:rise|height|drop)\s*(?:of|is|=|:)?\s*(-?\d+(?:\.\d+)?)/i]);
    const ratio = firstNumberAfter(text, [/1\s*:\s*(-?\d+(?:\.\d+)?)/i]);
    const available = firstNumberAfter(text, [/(?:available|length|run)\s*(?:of|is|=|:)?\s*(-?\d+(?:\.\d+)?)/i]);
    return {
      slug: "ramp",
      inputs: {
        ...(rise !== undefined ? { rise } : {}),
        ...(ratio !== undefined ? { gradientMode: "ratio", gradient: ratio } : {}),
        ...(available !== undefined ? { available } : {}),
      },
    };
  }

  if (toolPref === "site-coverage" || /\b(far|fsi|ground\s*coverage|site\s*coverage|setback)\b/.test(q)) {
    const site = firstNumberAfter(text, [/site(?:\s*area)?\s*(?:of|is|=|:)?\s*(-?\d+(?:\.\d+)?)/i]);
    const footprint = firstNumberAfter(text, [/footprint\s*(?:of|is|=|:)?\s*(-?\d+(?:\.\d+)?)/i]);
    const floors = firstNumberAfter(text, [/(?:total\s*)?floor(?:\s*area)?s?\s*(?:of|is|=|:)?\s*(-?\d+(?:\.\d+)?)/i]);
    return {
      slug: "site-coverage",
      inputs: {
        ...(site !== undefined ? { site } : {}),
        ...(footprint !== undefined ? { footprint } : {}),
        ...(floors !== undefined ? { floors } : {}),
      },
    };
  }

  if (toolPref === "scale-convert" || /\b(drawing\s*scale|1:\d+\s*scale|convert.*scale|real.*drawing)\b/.test(q)) {
    const scale = text.match(/1\s*:\s*(\d+)/)?.[1];
    const measured = text.match(/(?:length|wall|dimension|span)\s*(?:of|is|=|:)?\s*(-?\d+(?:\.\d+)?)\s*(mm|cm|m)?\b/i)
      ?? text.match(/(-?\d+(?:\.\d+)?)\s*(mm|cm|m)\b/i);
    const length = measured ? Number(measured[1]) * ({ mm: 1, cm: 10, m: 1000 }[measured[2]?.toLowerCase() as "mm" | "cm" | "m"] ?? 1) : undefined;
    return {
      slug: "scale-convert",
      inputs: {
        ...(scale ? { scale } : {}),
        ...(length !== undefined ? { length } : {}),
      },
    };
  }

  if (toolPref === "masonry" || /\b(brick|bricks|blockwork|masonry|mortar)\b/.test(q)) {
    const area = firstNumberAfter(text, [/(?:area|wall)\s*(?:of|is|=|:)?\s*(-?\d+(?:\.\d+)?)/i]);
    return { slug: "masonry", inputs: area !== undefined ? { area } : {} };
  }

  if (toolPref === "concrete-mix" || /\b(concrete\s*mix|cement\s*bags|m20|m15)\b/.test(q)) {
    const volume = firstNumberAfter(text, [/(?:volume|slab)\s*(?:of|is|=|:)?\s*(-?\d+(?:\.\d+)?)/i]);
    return { slug: "concrete-mix", inputs: volume !== undefined ? { volume } : {} };
  }

  if (toolPref === "finishes" || /\b(tiles|tile\s*count|paint\s*litres|plaster\s*volume|flooring\s*packs)\b/.test(q)) {
    const area = firstNumberAfter(text, [/area\s*(?:of|is|=|:)?\s*(-?\d+(?:\.\d+)?)/i]);
    const mode = /paint/i.test(q) ? "paint" : /plaster/i.test(q) ? "plaster" : /floor/i.test(q) ? "flooring" : "tiles";
    return { slug: "finishes", inputs: { mode, ...(area !== undefined ? { area } : {}) } };
  }

  if (toolPref === "parking" || /\b(parking\s*(?:spaces|area|cars)|ecs)\b/.test(q)) {
    const spaces = firstNumberAfter(text, [/(\d+)\s*(?:car\s*)?(?:spaces|bays|cars)/i]);
    return { slug: "parking", inputs: spaces !== undefined ? { spaces } : {} };
  }

  if (toolPref === "occupancy" || /\b(occupant\s*load|occupancy\s*capacity)\b/.test(q)) {
    const area = firstNumberAfter(text, [/area\s*(?:of|is|=|:)?\s*(-?\d+(?:\.\d+)?)/i]);
    return { slug: "occupancy", inputs: area !== undefined ? { area } : {} };
  }

  if (toolPref === "sheet-size" || /\b(a0|a1|a2|a3|a4)\s*(?:sheet|paper|fit|scale)\b/i.test(q)) {
    const sheet = text.match(/\b(A[0-4])\b/i)?.[1]?.toUpperCase();
    return { slug: "sheet-size", inputs: sheet ? { sheet } : {} };
  }

  return null;
}

function buildProtectionBlock(geometry: Geometry | null | undefined, sourceCount: number): GeometryProtectionBlock {
  const lockedItems: GeometryProtectionBlock["lockedItems"] = [];
  let preservedCount = 0;

  if (!geometry) {
    return {
      type: "geometry_protection",
      id: `protect-${Date.now().toString(36)}`,
      title: "Geometry & Constraint Lock Status",
      preservedCount: 0,
      unseenNote: "No 3D reference geometry is active in this conversation yet.",
      lockedItems: [
        {
          label: "Session Geometry",
          rule: "Start from a floor plan upload or ask Studio to build a model first.",
          severity: "caution",
        },
      ],
    };
  }

  for (const wall of geometry.walls) {
    if (wall.provenance === "confirmed" || wall.provenance === "observed") {
      preservedCount += 1;
      if (lockedItems.length < 6) {
        lockedItems.push({
          label: wall.id,
          rule: `${wall.provenance === "confirmed" ? "Confirmed" : "Observed"} wall — locked against silent removal or relocation.`,
          severity: "locked",
        });
      }
    }
  }
  for (const op of geometry.openings) {
    if (op.provenance === "confirmed" || op.provenance === "observed") {
      preservedCount += 1;
      if (lockedItems.length < 8) {
        lockedItems.push({
          label: `${op.kind} (${op.id})`,
          rule: `${op.provenance} opening — width and sill preserved on wall ${op.wallId}.`,
          severity: "locked",
        });
      }
    }
  }

  if (lockedItems.length === 0) {
    lockedItems.push({
      label: `${geometry.walls.length} walls, ${geometry.forms?.length ?? 0} parametric forms`,
      rule: "Draft/suggested elements remain freely editable until marked confirmed.",
      severity: "caution",
    });
  }

  const unseenNote =
    sourceCount === 0
      ? "No multi-view elevation photograph is attached; roof soffit and rear details remain suggested."
      : sourceCount === 1
        ? "Derived from a single plan/photo view; unseen elevations and soffits stay editable and non-certified."
        : `${sourceCount} references linked; inspect unverified elevations before final issue.`;

  return {
    type: "geometry_protection",
    id: `protect-${Date.now().toString(36)}`,
    title: "Protected Reference Elements",
    preservedCount,
    unseenNote,
    lockedItems,
  };
}

function buildPaletteBlock(query: string): PaletteBlock {
  const q = query.toLowerCase();
  if (/brutalist|civic|museum|concrete/i.test(q)) {
    return {
      type: "palette",
      id: `pal-${Date.now().toString(36)}`,
      title: "Civic Concrete & Travertine Palette",
      subtitle: "Suggested daytime mineral & patinated steel finish family",
      tone: "cloud",
      swatches: [
        { name: "Board-Formed Concrete", hex: "#CBC7BE", material: "concrete", finish: "Matte mineral", role: "Primary shell" },
        { name: "Honed Travertine", hex: "#E4D8C4", material: "stone", finish: "Honed satin", role: "Plinth & treads" },
        { name: "Charcoal Anodised Steel", hex: "#3B4046", material: "metal", finish: "Low-sheen coat", role: "Mullions & fascia" },
        { name: "Warm Rift White Oak", hex: "#C29B6F", material: "timber", finish: "Clear matte oil", role: "Acoustic soffit" },
        { name: "Sage Patina Copper", hex: "#9EB095", material: "metal", finish: "Weathered patina", role: "Accent flashing" },
      ],
    };
  }
  return {
    type: "palette",
    id: `pal-${Date.now().toString(36)}`,
    title: "Warm Limewash & Sandstone Stationery Palette",
    subtitle: "Suggested breathable stone, timber & terracotta accents",
    tone: "matcha",
    swatches: [
      { name: "Warm Limewash", hex: "#F5EFE7", material: "plaster", finish: "Mineral silicate", role: "Primary walls" },
      { name: "Agra Sandstone", hex: "#DFC8A6", material: "sandstone", finish: "Honed ashlar", role: "Plinth & colonnade" },
      { name: "Terracotta Screen", hex: "#C87D6A", material: "terracotta", finish: "Unglazed matte", role: "Jali & accents" },
      { name: "European White Oak", hex: "#BD966A", material: "timber", finish: "Natural oiled", role: "Joinery & ceilings" },
      { name: "Bronze Glazing Frame", hex: "#4D463F", material: "metal", finish: "Bead-blasted", role: "Window mullions" },
    ],
  };
}

function tryDeterministicEdit(geometry: Geometry, message: string): { next: Geometry; applied: string[]; operations: ModelOperation[] } | null {
  const q = message.toLowerCase();

  const ops: ModelOperation[] = [];

  const finish = /^(?:please )?(?:change|set|make|switch) (?:the )?(floor|ceiling|roof|walls|wall(?= (?:material|finish)\b))(?: material| finish)? (?:to |in )?([a-z][a-z -]*?)[.!]?$/.exec(q);
  if (finish) {
    const material = MATERIAL_NAMES.find((name) => name === finish[2].trim().replace(/\s+/g, "-"));
    if (material) {
      const surface = finish[1] === "floor" || finish[1] === "ceiling" || finish[1] === "roof" ? finish[1] : "walls";
      ops.push({ kind: "set_surface_material", surface, material });
    }
  }
  if (/^(?:please )?add (?:a |one )?(?:floor|level|storey|story)[.!]?$/.test(q)) {
    const levels = geometry.levels ?? [];
    ops.push({ kind: "add_level", name: `Level ${levels.length + 1}`, height: 3.6, copyFromLevelId: levels[levels.length - 1]?.id });
  }
  const roof = /^(?:please )?(?:change|set|make) (?:the )?roof (?:to |a |to a )?(gable|flat)[.!]?$/.exec(q);
  if (roof) {
    ops.push(roof[1] === "gable" ? { kind: "set_roof", roofKind: "gable", pitchDeg: 24 }
      : { kind: "set_roof", roofKind: "flat", pitchDeg: 0 });
  }

  if (!ops.length) return null;
  const result = applyOperations(geometry, ops, { provenance: "proposed" });
  if (!result.ok) return null;
  return { next: result.model, applied: result.applied.map((a) => a.summary), operations: ops };
}

export async function runChatOrchestrator(input: ChatOrchestratorInput): Promise<ChatOrchestratorOutput> {
  const synthesize: ChatOrchestratorInput["claudeSynthesis"] = input.claudeSynthesis ?? input.geminiSynthesis;
  const message = input.message.trim();
  const textOnly = TEXT_ONLY_RE.test(message);
  const attachments = input.attachments ?? [];
  const sourceImages = attachments.filter((a) => a.kind === "image").length;
  const toolCalls: ToolCallSummary[] = [];
  const blocks: GenUiBlock[] = [];

  const q = message.toLowerCase();
  const architecturalBrief = /^(?:(?:please|help me|can you|could you|would you|i want to|i need to|i'd like to|we want to|let'?s)\s+)*(?:help me\s+)?(?:design|brainstorm|conceptualise|conceptualize|build|create|develop|generate|model|sketch|propose|plan)\b/i.test(message) &&
    /\b(?:architecture|architectural|3d|building|school|hospital|airport|cinema|stadium|museum|skyscraper|pavilion|house|gallery|tower|library|terminal|courtyard|hall|mosque|temple|monument|cultural|centre|center|campus|station|clinic|theatre|theater|residence|villa|apartment|office|complex)s?\b/i.test(message);

  // Named source models are selected before any provider call. Requests combining a landmark
  // with another design or an edit still go through the normal protected workflow.
  if (!textOnly && !attachments.length && /\b(build|create|generate|model)\b/i.test(message)
    && !/\b(with|inspired|style|like|dome|component|part|image|drawing|render|pdf)\b/i.test(message)) {
    const matches = retrieveMonuments(message);
    if (matches.length === 1) {
      const monument = matches[0];
      const descriptor = { id: monument.id, name: monument.name, revision: MONUMENT_SOURCE_REVISION } as const;
      return {
        replyText: `Open ${monument.name} to build the pinned Monuments of India source model.`,
        blocks: textOnly ? [] : [{ type: "artifact_monument", id: `monument-${Date.now().toString(36)}`,
          title: monument.name, monumentId: monument.id, revision: MONUMENT_SOURCE_REVISION }],
        toolCalls: [{ name: "select_monument_builder", status: "ok", summary: "Pinned source builder selected" }],
        createdMonument: descriptor,
      };
    }
  }

  if (attachments.length && !synthesize) {
    return {
      replyText: "Chat cannot read these attachments yet. Open Vision to analyse a drawing or image; no attachment was analysed here.",
      blocks: [], toolCalls, errorCode: "attachments_unavailable",
    };
  }

  // 2. Geometry protection / lock inspection
  if (!attachments.length && (
    input.toolPreference === "protect" ||
    /\b(protect(?:ed)?|lock(?:ed)?\s*(?:geometry|elements|walls)|what.*preserved|preserved\s*walls|constraint\s*check)\b/i.test(q)
  )) {
    const protection = buildProtectionBlock(input.activeGeometry, sourceImages);
    toolCalls.push({
      name: "inspect_geometry_protection",
      status: "ok",
      summary: `${protection.preservedCount} confirmed/observed elements checked`,
    });
    if (!textOnly) blocks.push(protection);
    return {
      replyText: input.activeGeometry
        ? `Checked the active model (${input.activeGeometry.walls.length} walls, ${input.activeGeometry.openings.length} openings). ${protection.preservedCount} elements carry confirmed or observed provenance and stay locked during automatic refinements.`
        : "There isn't an active 3D model in this conversation yet. Attach a plan image or ask me to create a model first so I can track confirmed and editable elements.",
      blocks,
      toolCalls,
    };
  }

  // 3. Deterministic Calculators (only hijack an active architectural model/draft when calculation is explicitly requested)
  const explicitCalcIntent = /\b(calculate|compute|estimate|how many|quantit(?:y|ies)|calculator|1:\d+\s*scale)\b/i.test(q);
  const architecturalContext = Boolean(input.activeGeometry || input.activeDraft);
  const architecturalEdit = architecturalContext && !explicitCalcIntent;
  const calcIntent = attachments.length || ((architecturalBrief || architecturalEdit) && !input.toolPreference) || input.toolPreference === "3d"
    ? null : detectCalculatorIntent(message, input.toolPreference);
  if (calcIntent) {
    const required: Record<string, string[]> = {
      staircase: ["rise"], ramp: ["rise"], "site-coverage": ["site", "footprint", "floors"],
      "scale-convert": ["length", "scale"], masonry: ["area"], "concrete-mix": ["volume"],
      finishes: ["area"], parking: ["spaces"], occupancy: ["area"], "sheet-size": ["sheet"],
    };
    const missing = (required[calcIntent.slug] ?? []).filter((key) => calcIntent.inputs[key] === undefined);
    if (missing.length) {
      return {
        replyText: `I need these inputs before calculating: ${missing.join(", ")}.`,
        blocks, toolCalls, errorCode: "missing_calculator_input",
      };
    }
    const calcBlock = runCalculatorBlock(calcIntent.slug, calcIntent.inputs);
    if (calcBlock) {
      if (calcBlock.outcome.ok) {
        toolCalls.push({
          name: `calc.${calcIntent.slug}`,
          status: "ok",
          summary: calcBlock.outcome.summary,
        });
        if (!textOnly) blocks.push(calcBlock);
        const topValues = calcBlock.outcome.values
          .slice(0, 4)
          .map((v) => `${v.label}: ${v.value}${v.unit ? ` ${v.unit}` : ""}`)
          .join(" · ");
        const defaults = Object.entries(calcBlock.inputs)
          .filter(([key]) => !(key in calcIntent.inputs))
          .map(([key, value]) => `${key}: ${String(value)}`).join(", ");
        return {
          replyText: `${calcBlock.title} — ${calcBlock.outcome.summary}.\n\n${topValues}${defaults ? `\n\nAssumed defaults: ${defaults}.` : ""}${
            calcBlock.outcome.warnings.length ? `\n\nNote: ${calcBlock.outcome.warnings[0]}` : ""
          }`,
          blocks,
          toolCalls,
        };
      }
      toolCalls.push({ name: `calc.${calcIntent.slug}`, status: "error", summary: calcBlock.outcome.error });
      const errBlock: ErrorRecoveryBlock = {
        type: "error_recovery",
        id: `err-${Date.now().toString(36)}`,
        title: `Could not run ${calcBlock.title}`,
        code: "invalid_calculator_input",
        message: calcBlock.outcome.error,
        suggestions: [
          { label: "Use standard defaults", prompt: `Run ${calcIntent.slug} with standard starter dimensions` },
          { label: "Open full Measure tool", prompt: "What inputs does this calculation need?" },
        ],
      };
      if (!textOnly) blocks.push(errBlock);
      return {
        replyText: `I couldn't compute that calculation as entered: ${calcBlock.outcome.error}`,
        blocks,
        toolCalls,
        errorCode: "invalid_calculator_input",
      };
    }
  }

  // Exact single-property commands run locally. Compound requests go through the architectural tools.
  if (input.activeGeometry && !attachments.length) {
    const edited = tryDeterministicEdit(input.activeGeometry, message);
    if (edited) {
      const inspection = inspectModel(edited.next, { spatialProgram: input.activeSpatialProgram });
      const title = input.activeArtifactTitle ?? "Updated Studio Model";
      const thumbnail = renderGeometryThumbnailSvg(edited.next, title);
      toolCalls.push({
        name: "apply_model_operations",
        status: "ok",
        summary: edited.applied.join("; "),
      });
      const summaryTag = inspectionSummary(inspection);
      if (!textOnly) {
        const card: Artifact3dBlock = {
          type: "artifact_3d",
          id: `m3d-${Date.now().toString(36)}`,
          title,
          subtitle: edited.applied[0] ?? "Updated model geometry",
          summary: `${edited.next.walls.length} walls · ${edited.next.forms?.length ?? 0} forms · ${summaryTag}`,
          thumbnailUrl: thumbnail,
          provenance: "suggested",
          stats: {
            walls: edited.next.walls.length,
            forms: edited.next.forms?.length ?? 0,
            openings: edited.next.openings.length,
            levels: Math.max(1, (edited.next.levels ?? []).length),
            floorAreaSqm: estimateFloorAreaSqm(edited.next),
          },
          geometry: edited.next,
        };
        blocks.push(card);
      }
      return {
        replyText: `Applied ${edited.applied.join(" and ")} to the active 3D model (${summaryTag}). Tap the model preview card to open it in the interactive 3D viewer.`,
        blocks,
        toolCalls,
        createdGeometry: edited.next,
        createdOperations: edited.operations,
        createdInspection: inspection,
        createdTitle: title,
        thumbnailUrl: thumbnail,
      };
    }
  }


  // 1. Optional Claude tool loop if wired by server route.
  const conceptChoice = /^select concept ([1-3])[.!]?$/i.exec(message.trim());
  const selectLocally = Boolean(conceptChoice && !input.activeGeometry && input.activeDraft?.conceptOptions?.length);
  const localExport = input.activeGeometry && !attachments.length && /^(?:please )?(?:export|download|generate|show|capture|render) (?:the )?(?:(architectural presentation|technical drawings|drawing set|vector pdf)|(vector exterior perspective|vector perspective|vector sketch)|(exterior views|all elevations|all four sides|(?:front|rear|left|right) (?:elevation|view)|isometric view|orthographic view|sectional perspective|section(?: view)?|interior view|aerial view|axonometric view|perspective view|human-eye view|top view))[.!]?$/i.exec(message.trim());
  if (synthesize || selectLocally || localExport) {
    const activeInspection = input.activeGeometry ? inspectModel(input.activeGeometry, {
      spatialProgram: input.activeDraft?.spatialProgram ?? input.activeSpatialProgram,
    }) : null;
    const refIntel = retrieveReferenceIntelligence(message, { limit: 4 });
    const contextual = retrieveContextualKnowledge({ query: message, typology: input.activeSpatialProgram?.typology,
      styles: input.activeGeometry?.design?.styles, requirements: input.activeSpatialProgram?.spaces.slice(0, 8).map(({ name }) => name),
      findings: activeInspection?.findings.slice(0, 6).map(({ message }) => message) });
    const knowledgeDigest = [contextual.digest, refIntel.digest, describeMonuments(retrieveMonuments(message))].filter(Boolean).join("\n\n");
    const imageReferences = sourceImages ? attachments.filter((a) => a.kind === "image").map(({ id, name, mime }) => ({ id, name, mime }))
      : input.activeDraft?.plan?.references.length ? input.activeDraft.imageReferences ?? [] : [];
    const height = uniformStoreyHeightFact(message);
    const resumeDrawing = Boolean(!input.activeGeometry && !sourceImages && input.activeDraft?.drawing && input.activeDraft.plan && imageReferences.length);
    const drawings = sourceImages > 1 || /\b(?:drawings?|floor plans?|elevations?|sections?|roof plans?|blueprints?)\b/i.test(message);
    const referenceBuild = resumeDrawing || Boolean(sourceImages && !input.activeGeometry && !input.activeDraft?.plan && !input.activeDraft?.spatialProgram &&
      /\b(?:create|build|generate|model|reconstruct)\b/i.test(message) &&
      (drawings || /\b(?:reconstruct|recreate|replicate|exact (?:picture|image|reference)|(?:from|of|match) (?:this|the (?:attached|supplied|reference))\b)/i.test(message)) &&
      !/\b(?:options|alternatives|inspired by|inspiration)\b/i.test(message));
    const ctx: ArchitecturalToolContext = {
      sourceCount: imageReferences.length,
      referenceBuild,
      stagedReference: referenceBuild && (resumeDrawing || drawings),
      drawing: resumeDrawing ? structuredClone(input.activeDraft?.drawing) : undefined,
      signal: input.signal,
      facts: height ? [...(input.confirmedFacts ?? []), height] : input.confirmedFacts,
      model: input.activeGeometry ?? undefined,
      spatialProgram: structuredClone(input.activeDraft?.spatialProgram ?? input.activeSpatialProgram),
      plan: !input.activeGeometry ? structuredClone(input.activeDraft?.plan) : undefined,
      conceptOptions: !input.activeGeometry ? structuredClone(input.activeDraft?.conceptOptions) : undefined,
      requestedConceptIndex: conceptChoice ? Number(conceptChoice[1]) - 1 : undefined,
      pendingDefinitions: structuredClone(input.activeDraft?.definitions),
      savedPlan: input.activeConstructionPlan ? structuredClone(input.activeConstructionPlan) : undefined,
      savedDefinitions: input.savedDefinitions ? structuredClone(input.savedDefinitions) : undefined,
      discoveredEdits: input.activeDraft?.discoveredEdits?.filter(isCanonicalEdit),
      stage: input.activeGeometry ? architecturalStage(message, activeInspection?.spatial?.ok !== true) : undefined,
    };
    const contextSummary = input.activeGeometry && activeInspection
      ? `Saved model. ${input.activeGeometry.walls.length} walls, ${input.activeGeometry.openings.length} openings, ${input.activeGeometry.forms?.length ?? 0} forms. Use inspection tools for element IDs and dimensions. ${inspectionSummary(activeInspection)}.`
      : `No active 3D model. ${ctx.spatialProgram ? `Staged program: ${ctx.spatialProgram.typology}. Spaces (id:storey): ${ctx.spatialProgram.spaces.map(({ id, level }) => `${id}:${level}`).join(", ")}.` : ""}${ctx.plan ? " A construction plan is staged." : ""}${ctx.conceptOptions ? ` Saved concept options: ${ctx.conceptOptions.map(({ name }, i) => `${i + 1}. ${name}`).join(", ")}. ${conceptChoice ? "The user selected an option. Execute the saved construction program without plan arguments." : "Wait for the user's explicit selection."}` : ""}`;
    try {
      let providerResult: Awaited<ReturnType<NonNullable<ChatOrchestratorInput["claudeSynthesis"]>>>;
      if (selectLocally) {
        const name = "execute_construction_program";
        const chosen = await executeArchitecturalToolAsync(name, {}, ctx);
        providerResult = { replyText: chosen.ok ? "Selected the saved architectural concept." : chosen.error,
          usedTools: [{ name, status: chosen.ok ? "ok" : "error", summary: chosen.ok ? "Selected and compiled locally" : chosen.error }] };
      } else if (localExport) {
        const name = localExport[1] ? "export_architectural_presentation" : localExport[2] ? "generate_architectural_sketch" : "capture_model_viewpoints";
        const view = localExport[3]?.toLowerCase().replace(/ (?:elevation|view)$/, "");
        const views: ReferenceView[] = view === "all elevations" || view === "all four sides"
          ? ["front", "rear", "left", "right"]
          : view && view !== "exterior views" ? [view.replace("sectional perspective", "sectional-perspective") as ReferenceView]
          : ["perspective", "human-eye", "aerial"];
        const outcome = await executeArchitecturalToolAsync(name, { title: input.activeArtifactTitle ?? "Studio model", view: "human-eye",
          views }, ctx);
        if (localExport[3] && outcome.ok && ctx.model && !textOnly) {
          const captures = outcome._images ?? [];
          for (const [index, capture] of captures.entries()) blocks.push({ type: "artifact_3d", id: `local-exterior-${index}`,
            previewOnly: true, provenance: "suggested", title: capture.name, summary: "Studio exterior capture",
            thumbnailUrl: `data:${capture.mimeType};base64,${capture.data}`, geometry: ctx.model,
            stats: { walls: ctx.model.walls.length, forms: ctx.model.forms?.length ?? 0, openings: ctx.model.openings.length,
              levels: Math.max(ctx.model.levels?.length ?? 0, 1) } });
        }
        providerResult = { replyText: outcome.ok ? localExport[3] ? "Captured the requested views from the saved model." : "Prepared the vector drawing from the saved model." : outcome.error,
          usedTools: [{ name, status: outcome.ok ? "ok" : "error", summary: outcome.ok ? "Generated locally" : outcome.error }] };
      } else {
        const workflow = input.activeDraft?.workflow;
        const checkpoint = workflow ? ` Completed checkpoints: ${workflow.completed.join(", ")}. Next suggested checkpoint: ${workflow.next}.` : "";
        providerResult = await synthesize?.({ message, knowledgeDigest, contextSummary: contextSummary + checkpoint, toolContext: ctx }) ?? null;
      }
      if (providerResult) {
        toolCalls.push(...providerResult.usedTools);
        let presentationStatus = "";
        if (ctx.presentation && !textOnly) {
          const { title, geometry } = ctx.presentation;
          try {
            const pdf = await drawingSetPdf(geometry, title, "A3", "landscape", AbortSignal.timeout(25_000),
              { style: "technical", exteriorStudies: true, revision: geometry.revision });
            if (pdf.size > 1_500_000) throw new Error("Presentation exceeds the Chat attachment limit.");
            blocks.push({ type: "artifact_sheet", id: "canonical-pdf-presentation", title, kind: "architectural-presentation",
              size: "A3", orientation: "landscape", sections: [], pdfBase64: Buffer.from(await pdf.arrayBuffer()).toString("base64") });
            presentationStatus = "The vector PDF presentation is ready to download.";
          } catch {
            presentationStatus = "Chat could not attach the presentation. Use the Drawing Studio to export the model.";
          }
        }
        if (ctx.vectorDrawing && !textOnly) {
          const { title, url, geometry } = ctx.vectorDrawing;
          blocks.push({ type: "artifact_3d", id: "canonical-vector-sketch", previewOnly: true, title, summary: "Vector projection from the Studio model",
            thumbnailUrl: url, sketchUrl: url, provenance: "suggested", geometry, stats: { walls: geometry.walls.length,
              forms: geometry.forms?.length ?? 0, openings: geometry.openings.length, levels: Math.max(1, geometry.levels?.length ?? 0) } });
        }
        const checkpointInspection = ctx.model === input.activeGeometry ? activeInspection : ctx.model ? inspectToolModel(ctx, ctx.model) : null;
        const workflow = architecturalCheckpoint(ctx, input.activeDraft?.workflow, providerResult.usedTools, checkpointInspection, Boolean(presentationStatus.startsWith("The vector")));
        const draft = { drawing: ctx.drawing, drawingConflicts: ctx.drawingConflicts ?? input.activeDraft?.drawingConflicts,
          spatialProgram: ctx.spatialProgram, plan: ctx.compiledPlan ? undefined : ctx.plan,
          definitions: ctx.pendingDefinitions, conceptOptions: ctx.compiledPlan ? undefined : ctx.conceptOptions,
          discoveredEdits: ctx.discoveredEdits?.length ? ctx.discoveredEdits : undefined, workflow,
          ...(ctx.plan?.references.length && imageReferences.length ? { imageReferences } : {}) };
        const draftChanged = Boolean(draft.spatialProgram || draft.plan || draft.definitions?.length || workflow || draft.discoveredEdits) &&
          JSON.stringify(draft) !== JSON.stringify(input.activeDraft ?? { spatialProgram: input.activeSpatialProgram });
        if (ctx.model && ctx.model !== input.activeGeometry) {
          const spatial = ctx.compiledSpatialProgram ?? ctx.spatialProgram;
          const inspection = checkpointInspection!;
          const gaps = inspection.spatial?.spaces.filter(({ missing }) => missing.length) ?? [];
          const coverage = inspectReferenceCoverage(ctx.compiledPlan ?? ctx.revisedSavedPlan ?? ctx.savedPlan, ctx.model);
          const referenceExterior = ctx.referenceBuild && ctx.compiledPlan?.referenceIntent === "reconstruction" && !spatial;
          const incomplete = Boolean(ctx.drawingConflicts?.length) || (!referenceExterior && inspection.spatial?.ok !== true) ||
            Boolean(inspection.counts.error || inspection.counts.issue || providerResult.interruption || (coverage && (!coverage.recorded || coverage.missing.length)));
          const referenceStatus = coverage && [
            ...(ctx.drawingConflicts ?? []).map(conflict => "Unresolved drawing conflict: " + conflict),
            ...(ctx.compiledPlan?.referenceIntent === "reconstruction" ? ctx.compiledPlan.assumptions.map(note => "Assumption: " + note) : []),
            !coverage.recorded ? "The visible reference features were not recorded." : "",
            ...coverage.missing.slice(0, 6).map(({ label, source, present, required }) => `- ${label} in reference ${source + 1} is incomplete (${present} of ${required} modelled).`),
            coverage.unlinked.length ? `${coverage.unlinked.length} modelled feature groups still need reference attribution.` : "",
          ].filter(Boolean).join("\n");
          const status = incomplete ? ["Saved an incomplete architectural draft.",
            !spatial && !referenceExterior ? "A spatial program is needed to verify functional completion." : "",
            ...gaps.slice(0, 6).map(({ name, missing }) => `- ${name} still needs ${missing.slice(0, 3).join(", ")}.`),
            gaps.length > 6 ? `${gaps.length - 6} more spaces have unresolved requirements.` : "",
            ...inspection.findings.filter(({ severity }) => severity !== "note").slice(0, 3).map(({ message }) => `- ${message}`),
            providerResult.interruption?.message ?? "",
          ].filter(Boolean).join("\n") : referenceExterior
            ? "Saved an editable exterior reconstruction for architectural review. The brief and reference establish the visible architecture."
            : "Saved an editable concept for architectural review. The modelled spatial requirements passed the automated checks.";
          const title = ctx.compiledPlan?.title ?? input.activeArtifactTitle ?? "Studio 3D Concept";
          const thumb = renderGeometryThumbnailSvg(ctx.model, title);
          if (!textOnly) {
            let evolutionUrl: string | undefined;
            if (ctx.conceptSelection) {
              const before = compileConstruction(ctx.conceptSelection.baseline, ctx.sourceCount, ctx.facts, spatial).geometry;
              if (before) try {
                const svg = modelEvolutionSvg(before, ctx.model, ctx.conceptSelection.name);
                if (svg.length <= 500_000) evolutionUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
              } catch { /* The saved construction lineage remains available. */ }
            }
            blocks.push({
              type: "artifact_3d",
              id: `m3d-${Date.now().toString(36)}`,
              title,
              subtitle: incomplete ? "Incomplete architectural draft" : "Editable architectural concept",
              summary: `${ctx.model.walls.length} walls, ${ctx.model.forms?.length ?? 0} forms, ${ctx.model.openings.length} openings`,
              thumbnailUrl: thumb,
              ...(evolutionUrl ? { sketchUrl: evolutionUrl, sketchLabel: "Download form evolution diagram" } : {}),
              provenance: "suggested",
              stats: {
                walls: ctx.model.walls.length,
                forms: ctx.model.forms?.length ?? 0,
                openings: ctx.model.openings.length,
                levels: Math.max(1, (ctx.model.levels ?? []).length),
                floorAreaSqm: estimateFloorAreaSqm(ctx.model),
              },
              geometry: ctx.model,
            });
          }
          return {
            replyText: `${status}${referenceStatus ? `\n\n${referenceStatus}` : ""}\n\nAutomated inspection: ${inspection.counts.error} errors, ${inspection.counts.issue} issues and ${inspection.counts.note} notes. Review the design; this is not a structural or building-code certification.${presentationStatus ? `\n\n${presentationStatus}` : ""}`,
            blocks,
            toolCalls,
            createdGeometry: ctx.model,
            createdTitle: title,
            thumbnailUrl: thumb,
            createdInspection: inspection,
            architecturalStatus: incomplete ? "incomplete_draft" : "review_ready",
            ...(providerResult.interruption ? { errorCode: providerResult.interruption.code } : {}),
            ...(draftChanged ? { createdDraft: draft } : {}),
            ...(!ctx.compiledPlan && ctx.appliedOperations?.length ? { createdOperations: ctx.appliedOperations } : {}),
            ...(ctx.revisedSavedPlan ? { revisedConstructionSource: ctx.revisedSavedPlan } : {}),
            ...(ctx.compiledPlan ? { createdSource: {
              constructionPlan: ctx.compiledPlan,
              ...(ctx.compiledSpatialProgram ? { spatialProgram: ctx.compiledSpatialProgram } : {}),
              subsequentOperations: ctx.editsSinceCompilation ?? [],
              referenceDigest: knowledgeDigest,
              imageReferences,
              inspection,
              ...(ctx.conceptSelection ? { conceptSelection: ctx.conceptSelection } : {}),
            } } : {}),
          };
        }
        if (ctx.conceptPreviews?.length) {
          if (!textOnly) for (const [i, { name, rationale, geometry }] of ctx.conceptPreviews.entries()) {
            const title = `${i + 1}. ${name}`;
            let sketchUrl: string | undefined;
            try {
              const svg = modelSketchSvg(geometry, title, "isometric");
              if (svg.length <= 250_000) sketchUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
            } catch { /* The canonical 3D preview is still available. */ }
            blocks.push({ type: "artifact_3d", id: `concept-${i + 1}`, previewOnly: true, title, subtitle: rationale,
              summary: rationale, thumbnailUrl: sketchUrl ?? renderGeometryThumbnailSvg(geometry, title), sketchUrl,
              provenance: "suggested", geometry, stats: { walls: geometry.walls.length, forms: geometry.forms?.length ?? 0,
                openings: geometry.openings.length, levels: Math.max(1, geometry.levels?.length ?? 0) } });
          }
          return { replyText: `${ctx.conceptPreviews.map(({ name, rationale }, i) => `${i + 1}. ${name} — ${rationale}`).join("\n")}\n\nChoose a direction by sending “Select concept 1”, “Select concept 2”${ctx.conceptPreviews.length === 3 ? " or ‘Select concept 3’" : ""}.`,
            blocks, toolCalls, ...(draftChanged ? { createdDraft: draft } : {}) };
        }
        if (providerResult.interruption && !draftChanged) throw providerResult.interruption;
        const triedToBuild = ctx.stagedReference || providerResult.usedTools.some(({ name }) => name === "create_architectural_program" || name === "execute_construction_program" || name === "build_reference_model");
        return {
          replyText: presentationStatus || (!input.activeGeometry && (draftChanged || triedToBuild) ? [
            draftChanged ? "Saved the staged architectural draft. Editable geometry has not been built yet." : "No editable model was created in this turn.",
            ctx.drawing ? "Next stage: " + ctx.drawing.remaining[0] + " (batch " + ctx.drawing.next + ")." : "",
            providerResult.usedTools.filter(({ status }) => status === "error").at(-1)?.summary,
            providerResult.interruption?.message,
          ].filter(Boolean).join(" ") : providerResult.replyText),
          blocks: textOnly ? [] : blocks,
          toolCalls,
          ...(draftChanged ? { createdDraft: draft } : {}),
          ...(providerResult.interruption ? { errorCode: providerResult.interruption.code } : {}),
        };
      }
    } catch (err) {
      const errorCode = err instanceof AiError ? err.code : "gemini_unavailable";
      const messageText = err instanceof Error ? err.message : "Could not complete that request.";
      toolCalls.push({ name: "gemini_tool_loop", status: "error", summary: `${errorCode}: ${messageText}` });
      const recovery: ErrorRecoveryBlock = {
        type: "error_recovery",
        id: `err-${Date.now().toString(36)}`,
        title: errorCode === "rate_limited"
            ? "AI request paused"
            : errorCode === "ai_disabled" || errorCode === "consent_required"
              ? "AI setting required"
              : "AI request interrupted",
        code: errorCode,
        message: messageText,
        suggestions: errorCode === "ai_disabled" || errorCode === "consent_required"
          ? []
          : [{ label: "Try again", prompt: message }],
      };
      return {
        replyText: `I couldn't complete that request: ${messageText}`,
        blocks: textOnly ? [] : [recovery],
        toolCalls,
        errorCode,
      };
    }
  }


  // 4. Palette & Material Board
  if (input.toolPreference === "palette" || /\b(palette|colour\s*scheme|color\s*scheme|swatch)\b/i.test(q)) {
    const palette = buildPaletteBlock(message);
    toolCalls.push({ name: "generate_palette", status: "ok", summary: `${palette.swatches.length} curated swatches` });
    if (!textOnly) blocks.push(palette);
    return {
      replyText: `Put together the **${palette.title}** — five coordinated architectural finishes covering shell, plinth, metalwork, and warm timber relief.`,
      blocks,
      toolCalls,
    };
  }

  if (/\b(material\s*board|material\s*schedule|finishes\s*table|compare|comparison|versus|vs|sheet|competition\s*board|portfolio\s*sheet|checklist|qa\s*list|review\s*list)\b/i.test(q)) {
    return {
      replyText: "I can't create that from this chat yet. No board, comparison, sheet, or inspection has been produced. Use the relevant Studio tool or try again when the chat capability is available.",
      blocks: [], toolCalls, errorCode: "capability_unavailable",
    };
  }

  // Model creation requires a real construction program, not a fixed example building.
  if (input.toolPreference === "3d" || architecturalBrief ||
    /\b(build|create|generate|design|model|make|sketch)\b.*\b(3d|pavilion|building|studio|house|gallery|courtyard|tower|hall|canopy|museum|stadium)\b/i.test(q)) {
    return {
      replyText: "I couldn't generate a construction program for this request. No 3D model was created. Open Vision to work with the existing modelling workflow.",
      blocks: [], toolCalls, errorCode: "model_generation_unavailable",
    };
  }

  // 8. Architectural Knowledge & Reference Intelligence Query
  if (
    input.toolPreference === "library" ||
    /\b(ifc|bim|precedent|reference|knowledge|library|typology|stadium|hospital|airport|cinema|mosque|palace|temple|proportion|circulation|daylight)\b/i.test(q)
  ) {
    const refIntel = retrieveReferenceIntelligence(message, { limit: 4 });
    const concepts = retrieveKnowledge(message, { limit: 4 });
    const precedents = precedentsForText(message);
    toolCalls.push({
      name: "retrieve_reference_intelligence",
      status: "ok",
      summary: `${refIntel.blueprints.length} blueprints, ${concepts.concepts.length} principles`,
    });

    if (!textOnly && (refIntel.blueprints.length > 0 || refIntel.bimRules.length > 0)) {
      const doc: DocumentBlock = {
        type: "document",
        id: `doc-${Date.now().toString(36)}`,
        title: "Architectural Reference Brief",
        docKind: "reference-digest",
        sections: [
          ...(refIntel.blueprints.slice(0, 2).map((b) => ({
            heading: `${b.typology} (${b.ifcClass})`,
            body: `${b.circulationPattern} Envelope: ${b.layers.envelope}. Detailing: ${b.layers.detailing}.`,
          }))),
          ...(refIntel.bimRules.slice(0, 2).map((r) => ({
            heading: `${r.ifcConcept}: ${r.principle}`,
            body: r.guidance,
          }))),
          ...(precedents.slice(0, 1).map((p) => ({
            heading: `Precedent: ${p.precedent.name} (${p.precedent.place})`,
            body: p.precedent.strategies.map((s) => `${s.strategy} → ${s.goal}`).join(" "),
          }))),
        ],
        copyText: refIntel.digest,
      };
      blocks.push(doc);
    }

    const lead = refIntel.blueprints[0];
    return {
      replyText: lead
        ? `For **${lead.typology}** (${lead.ifcClass}), Studio's curated reference index suggests ${lead.circulationPattern} Structural strategy: ${lead.structuralStrategy}. Envelope: ${lead.layers.envelope}.`
        : "Retrieved Studio's IFC spatial hierarchy principles and architectural component recipes. Tell me the building type or element you're working on and we can compose a SpatialProgram or 3D study.",
      blocks,
      toolCalls,
    };
  }

  // 9. Conversational general fallback (plain, helpful, honest about workspace capabilities)
  const projNote = input.projectContext ? ` Working within project **${input.projectContext.name}**.` : "";
  return {
    replyText: `Ready when you are.${projNote} Ask me to:\n- **Design or edit a 3D model** (for example: *"Build a single-storey courtyard pavilion with perimeter colonnade"*)\n- **Run architectural calculations** (staircase risers, accessible ramp gradient, FAR / ground coverage, scale conversion, concrete & brick quantities)\n- **Create a material palette or check geometry protection**`,
    blocks: [],
    toolCalls,
  };
}
