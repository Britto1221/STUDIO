import type { SupabaseClient } from "@supabase/supabase-js";
import { AiArchitecturalSpec } from "@/lib/3d-engine/ai-architect";
import {
  createArtifactRecord,
  recordArtifactPersisted,
  recordArtifactValidation,
  type ArtifactLifecycleRecord,
} from "@/lib/artifacts/lifecycle";
import { inferProjectSpecification } from "./brief-and-understanding";
import { parseUniversalBrief, type UniversalTypology } from "./brief-parser";
import {
  buildParametricSpecFromProject,
  executeUniversalGeometryPipeline,
  planUniversalSpaces,
  validateArchitecturalGeometry,
  type ArchitecturalValidationReport,
} from "./planning-and-geometry";
import {
  type BuildingV2Spec,
  type BuildingV2ValidationReport,
} from "./interior-building-v2";
import {
  runAiArchitecturalDesignLoop,
  type AiDesignLoopMessage,
} from "./ai-architect-orchestrator";
import type { ProjectSpecification, UniversalSpacePlanResult } from "./types";

const CREATE_ARCH_3D_RE =
  /\b(create|build|design|generate|model|render|draft|reconstruct|make)\b.{0,80}\b(residence|house|villa|home|apartment|school|campus|university|hospital|clinic|mosque|masjid|museum|gallery|airport|terminal|stadium|arena|hotel|resort|factory|warehouse|industrial|pavilion|office\s+tower|skyscraper|tower|building|structure|courtyard|floor\s*plan)\b/i;

const MODIFY_ARCH_3D_RE =
  /\b(modify|update|change|increase|decrease|add|remove|move|reorganize|raise|lower|expand|shrink|convert)\b.{0,80}\b(floor|floors|storey|storeys|story|stories|height|facade|material|courtyard|bedroom|room|rooms|roof|staircase|stair|layout|residence|tower|building|school|mosque|stadium|hotel|museum|hospital|airport|pavilion|warehouse|artifact|model)\b/i;

export function isArchitecturalModificationIntent(message: string): boolean {
  return MODIFY_ARCH_3D_RE.test(message);
}

/**
 * Strict intent gate so ordinary chat messages never invoke the 3D geometry engine.
 */
export function isArchitectural3DIntent(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed || trimmed.length < 10) return false;
  if (/^(hi|hello|hey|yo|sup|thanks|thank you|ok|okay|bye|what|who|why|when|how)\b/i.test(trimmed)) {
    return false;
  }
  return CREATE_ARCH_3D_RE.test(trimmed) || MODIFY_ARCH_3D_RE.test(trimmed);
}

export interface PreviousArchArtifactSnapshot {
  id: string;
  version: number;
  title: string;
  payload: Record<string, unknown>;
}

export interface Architectural3DArtifactPayload {
  source: "universal-architecture-engine";
  category: "architecture";
  typology: UniversalTypology;
  prompt: string;
  universalSpec: ProjectSpecification;
  spacePlan: UniversalSpacePlanResult;
  archSpec: AiArchitecturalSpec;
  validation: ArchitecturalValidationReport;
  buildingV2: BuildingV2Spec;
  v2Validation: BuildingV2ValidationReport;
  aiDesign: {
    decisionSource: "ai" | "deterministic-fallback";
    provider: string;
    iterations: number;
    explanation: string;
    assumptions: string[];
    revisionHistory: Array<{
      iteration: number;
      valid: boolean;
      criticalErrors: string[];
      disconnectedRooms: string[];
    }>;
  };
  viewNames: string[];
  exportFormat: "glb";
  revisionMeta: {
    revisionNumber: number;
    parentArtifactId: string | null;
    modifiedFields: string[];
  };
  lifecycle: ArtifactLifecycleRecord;
}

export interface ExecuteArchitectural3DTurnInput {
  message: string;
  userId?: string;
  conversationId?: string;
  projectId?: string;
  targetArtifactId?: string;
  supabase?: SupabaseClient;
  previousArtifact?: PreviousArchArtifactSnapshot | null;
  renderViews?: boolean;
  /** Optional provider-agnostic AI architectural reasoning callback. */
  invokeAiArchitect?: (messages: AiDesignLoopMessage[], iteration: number) => Promise<unknown>;
  /** Label of the provider used when invokeAiArchitect is supplied. */
  aiProviderLabel?: string;
}

export interface ExecuteArchitectural3DTurnResult {
  handled: true;
  artifactId: string;
  viewerUrl: string;
  exportUrl: string;
  version: number;
  parentArtifactId: string | null;
  persisted: boolean;
  typology: UniversalTypology;
  title: string;
  replyMarkdown: string;
  payload: Architectural3DArtifactPayload;
}

function applyRequestedModifications(
  baseSpec: AiArchitecturalSpec,
  message: string,
): { updated: AiArchitecturalSpec; modifiedFields: string[] } {
  const lower = message.toLowerCase();
  const modifiedFields: string[] = [];
  const clone: AiArchitecturalSpec = structuredClone(baseSpec);

  // Floors: "from two floors to three", "add another floor", "G+3", "to 5 floors"
  const wordNumbers: Record<string, number> = {
    one: 1, two: 2, three: 3, four: 4, five: 5,
    six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  };
  const toFloorsMatch = message.match(
    /\bto\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)(?:\s*(?:floor|floors|storey|storeys|story|stories|level|levels))?\b/i,
  );
  if (toFloorsMatch && /\b(floor|floors|storey|storeys|story|stories|level|levels)\b/i.test(message)) {
    const rawVal = toFloorsMatch[1].toLowerCase();
    const parsedNum = Number(rawVal);
    const nextFloors = Math.max(1, Math.min(40, Number.isFinite(parsedNum) ? parsedNum : wordNumbers[rawVal] ?? clone.footprint.floors));
    if (nextFloors !== clone.footprint.floors) {
      clone.footprint.floors = nextFloors;
      modifiedFields.push("floors");
    }
  } else if (/\badd\s+(?:another|one|1)\s+(?:floor|storey|story|level)\b/i.test(message)) {
    clone.footprint.floors = Math.min(40, clone.footprint.floors + 1);
    modifiedFields.push("floors");
  } else if (/\bremove\s+(?:one|1|a)\s+(?:floor|storey|story|level)\b/i.test(message)) {
    clone.footprint.floors = Math.max(1, clone.footprint.floors - 1);
    modifiedFields.push("floors");
  }

  // Height adjustment: "increase height"
  if (/\bincrease\b.{0,24}\bheight\b/i.test(message)) {
    const nextFh = Math.min(10, Math.round((clone.footprint.floorToFloorHeightM + 0.4) * 100) / 100);
    clone.footprint.floorToFloorHeightM = nextFh;
    modifiedFields.push("floorToFloorHeightM");
  }

  // Rebuild levels cleanly when floor count or floor height changed
  if (modifiedFields.includes("floors") || modifiedFields.includes("floorToFloorHeightM")) {
    const fh = clone.footprint.floorToFloorHeightM;
    clone.levels = Array.from({ length: clone.footprint.floors }, (_, fl) => ({
      floor: fl,
      label: `Level ${fl} (${clone.typology})`,
      elevationM: Math.round(fl * fh * 100) / 100,
      heightM: fh,
      footprintWidthM: clone.footprint.lengthM,
      footprintDepthM: clone.footprint.widthM,
      offsetX: 0,
      offsetZ: 0,
    }));
    clone.footprint.totalHeightM = Math.round(clone.footprint.floors * fh * 100) / 100;
    clone.staircase.present = clone.footprint.floors > 1;
  }

  // Facade material change
  const materialColors: Record<string, string> = {
    concrete: "#D4D0C7",
    timber: "#9D6B42",
    wood: "#9D6B42",
    brick: "#9C4C3A",
    stone: "#C8BAA2",
    marble: "#F2EDE2",
    glass: "#7FA6BE",
    steel: "#626C78",
    terracotta: "#B95F3C",
  };
  for (const [mat, hex] of Object.entries(materialColors)) {
    if (new RegExp(`\\b(facade|exterior|wall|cladding|material)\\b.{0,30}\\b${mat}\\b|\\b${mat}\\b.{0,20}\\b(facade|cladding)\\b`, "i").test(message)) {
      clone.materials.walls = `${mat} facade`;
      clone.materials.wallHex = hex;
      modifiedFields.push("materials.walls");
      break;
    }
  }

  // Courtyard addition
  if (/\bcourtyard\b/i.test(message) && !clone.rooms.some((r) => /courtyard/i.test(r.name))) {
    clone.rooms.push({
      id: `courtyard-${clone.rooms.length + 1}`,
      name: "Central Courtyard",
      floor: 0,
      x: 0,
      z: 0,
      width: Math.max(2.4, Math.min(8, Math.round(clone.footprint.lengthM * 0.28 * 10) / 10)),
      depth: Math.max(2.4, Math.min(8, Math.round(clone.footprint.widthM * 0.28 * 10) / 10)),
    });
    modifiedFields.push("rooms.courtyard");
  }

  // Roof modification
  if (/\broof\b/i.test(message)) {
    if (/\bgabl/i.test(lower)) clone.roof.type = "gabled";
    else if (/\bhip/i.test(lower)) clone.roof.type = "hipped";
    else if (/\bshed\b/i.test(lower)) clone.roof.type = "shed";
    else if (/\bbutterfly\b/i.test(lower)) clone.roof.type = "butterfly";
    else if (/\bflat\b/i.test(lower)) clone.roof.type = "flat";
    modifiedFields.push("roof.type");
  }

  // Staircase relocation
  if (/\bmove\b.{0,20}\bstair/i.test(message)) {
    clone.staircase.x = Math.round(clone.footprint.lengthM * 0.2 * 10) / 10;
    modifiedFields.push("staircase.position");
  }

  // Bedroom enlargement
  if (/\bincrease\b.{0,24}\bbedroom\b/i.test(message)) {
    const bed = clone.rooms.find((r) => /bedroom/i.test(r.name));
    if (bed) {
      bed.width = Math.min(40, Math.round((bed.width + 1.0) * 10) / 10);
      bed.depth = Math.min(40, Math.round((bed.depth + 0.8) * 10) / 10);
      modifiedFields.push("rooms.bedroom");
    }
  }

  return {
    updated: AiArchitecturalSpec.parse(clone),
    modifiedFields,
  };
}

/**
 * Loads the latest persisted 3D artifact for a conversation or explicit target ID
 * so modification prompts preserve design continuity and create a new linked version.
 */
async function loadPreviousArtifact(
  supabase: SupabaseClient,
  input: { conversationId?: string; targetArtifactId?: string },
): Promise<PreviousArchArtifactSnapshot | null> {
  if (input.targetArtifactId) {
    const { data } = await supabase
      .from("artifacts")
      .select("id, version, title, payload")
      .eq("id", input.targetArtifactId)
      .eq("kind", "3d_model")
      .maybeSingle();
    if (data && data.payload && typeof data.payload === "object") {
      return {
        id: data.id,
        version: data.version ?? 1,
        title: data.title,
        payload: data.payload as Record<string, unknown>,
      };
    }
  }
  if (input.conversationId) {
    const { data } = await supabase
      .from("artifacts")
      .select("id, version, title, payload")
      .eq("conversation_id", input.conversationId)
      .eq("kind", "3d_model")
      .order("version", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data && data.payload && typeof data.payload === "object") {
      return {
        id: data.id,
        version: data.version ?? 1,
        title: data.title,
        payload: data.payload as Record<string, unknown>,
      };
    }
  }
  return null;
}

/**
 * Executes the complete live Chat-to-3D pipeline:
 * Brief interpretation -> Space planning -> Parametric geometry -> Validation ->
 * (Optional) 7-view rendering -> Artifact lifecycle -> Supabase persistence.
 */
export async function executeArchitectural3DTurn(
  input: ExecuteArchitectural3DTurnInput,
): Promise<ExecuteArchitectural3DTurnResult> {
  const isModify = isArchitecturalModificationIntent(input.message);
  let previous = input.previousArtifact ?? null;
  if (!previous && isModify && input.supabase) {
    previous = await loadPreviousArtifact(input.supabase, {
      conversationId: input.conversationId,
      targetArtifactId: input.targetArtifactId,
    }).catch(() => null);
  }

  const prevArchParsed = previous?.payload?.archSpec
    ? AiArchitecturalSpec.safeParse(previous.payload.archSpec)
    : null;
  const prevSpec = previous?.payload?.universalSpec as ProjectSpecification | undefined;

  let universalSpec: ProjectSpecification;
  let archSpec: AiArchitecturalSpec;
  let typology: UniversalTypology;
  let modifiedFields: string[] = [];
  let version = 1;
  let parentArtifactId: string | null = null;

  if (prevArchParsed?.success && prevSpec && isModify) {
    universalSpec = {
      ...prevSpec,
      userIntent: input.message,
    };
    const mod = applyRequestedModifications(prevArchParsed.data, input.message);
    archSpec = mod.updated;
    modifiedFields = mod.modifiedFields;
    typology = (archSpec.typology as UniversalTypology) || parseUniversalBrief(prevSpec.userIntent).typology;
    version = (previous?.version ?? 1) + 1;
    parentArtifactId = previous?.id ?? null;
  } else {
    const parsed = parseUniversalBrief(input.message);
    typology = parsed.typology;
    universalSpec = inferProjectSpecification({
      message: input.message,
      site: {
        widthM: parsed.widthM,
        depthM: parsed.depthM,
      },
    });
    universalSpec.geometryConstraints.floors = parsed.floors;
    universalSpec.assumptions = [
      ...new Set([...universalSpec.assumptions, ...parsed.assumptions]),
    ];
    archSpec = buildParametricSpecFromProject(universalSpec);
  }

  const spacePlan = planUniversalSpaces(universalSpec, archSpec);
  const validation = validateArchitecturalGeometry(universalSpec, archSpec);
  const aiLoop = await runAiArchitecturalDesignLoop({
    brief: input.message,
    baseArchSpec: archSpec,
    maxIterations: 3,
    invokeModel: input.invokeAiArchitect,
  });
  const buildingV2 = aiLoop.buildingV2;
  const v2Validation = aiLoop.validation;

  let viewNames = ["3d-perspective", "front-elevation", "side-elevation", "floor-plan", "section"];
  if (input.renderViews) {
    const executed = await executeUniversalGeometryPipeline(universalSpec, archSpec);
    viewNames = executed.viewNames;
  }

  let artifactId = `arch-${universalSpec.projectId}-v${version}`;
  let persisted = false;
  const title = archSpec.title.slice(0, 120) || "Architectural 3D Model";

  let lifecycle = createArtifactRecord({
    artifactId,
    conversationId: input.conversationId ?? null,
    title,
    pathway: "architectural_3d",
  });
  lifecycle = {
    ...lifecycle,
    revisions: {
      ...lifecycle.revisions,
      latestWorkingRevision: version,
    },
  };
  lifecycle = recordArtifactValidation(lifecycle, {
    revision: version,
    passed: validation.valid,
    summary: `${validation.structuralStrategy} · ${validation.checks.filter((c) => c.passed).length}/${validation.checks.length} checks passed`,
  });

  const payload: Architectural3DArtifactPayload = {
    source: "universal-architecture-engine",
    category: "architecture",
    typology,
    prompt: input.message,
    universalSpec,
    spacePlan,
    archSpec,
    validation,
    buildingV2,
    v2Validation,
    aiDesign: {
      decisionSource: aiLoop.decisionSource,
      provider: aiLoop.decisionSource === "ai" ? (input.aiProviderLabel ?? "configured-provider") : "deterministic",
      iterations: aiLoop.iterations,
      explanation: aiLoop.explanation,
      assumptions: aiLoop.assumptions,
      revisionHistory: aiLoop.revisionHistory,
    },
    viewNames,
    exportFormat: "glb",
    revisionMeta: {
      revisionNumber: version,
      parentArtifactId,
      modifiedFields,
    },
    lifecycle,
  };

  if (input.supabase && input.userId) {
    const summary = `${archSpec.footprint.floors}F ${typology.replace("_", " ")} · ${archSpec.footprint.lengthM.toFixed(1)}×${archSpec.footprint.widthM.toFixed(1)}×${archSpec.footprint.totalHeightM.toFixed(1)} m (${validation.structuralStrategy})`;
    const insertRow = {
      user_id: input.userId,
      conversation_id: input.conversationId ?? null,
      project_id: input.projectId ?? null,
      kind: "3d_model",
      title,
      summary: summary.slice(0, 2000),
      version,
      parent_id: parentArtifactId,
      payload,
    };
    const { data, error } = await input.supabase
      .from("artifacts")
      .insert(insertRow)
      .select("id")
      .single();
    if (!error && data?.id) {
      artifactId = data.id;
      persisted = true;
      lifecycle = recordArtifactPersisted(
        { ...lifecycle, artifactId },
        version,
      );
      payload.lifecycle = lifecycle;
      await input.supabase
        .from("artifacts")
        .update({ payload })
        .eq("id", artifactId);
    }
  }

  const viewerUrl = `/app/artifacts/${encodeURIComponent(artifactId)}`;
  const exportUrl = `/api/artifacts/${encodeURIComponent(artifactId)}/export`;
  const modLine =
    modifiedFields.length > 0
      ? `\n- **Modified:** ${modifiedFields.join(", ")} (from v${version - 1})`
      : "";
  const assumptionsLine =
    universalSpec.assumptions.length > 0
      ? `\n- **Assumptions:** ${universalSpec.assumptions.slice(0, 3).join("; ")}`
      : "";
  const replyMarkdown = [
    `Generated **${title}** (\`${typology}\`, **v${version}**):`,
    `- **Footprint & Height:** ${archSpec.footprint.lengthM.toFixed(1)} × ${archSpec.footprint.widthM.toFixed(1)} × ${archSpec.footprint.totalHeightM.toFixed(1)} m (${archSpec.footprint.floors} floors, ${validation.structuralStrategy})`,
    `- **Rooms / Zones:** ${v2Validation.checkedRooms} (${v2Validation.checkedPartitions} partitions, ${v2Validation.checkedStairs} stair flight(s), lift core: ${buildingV2.liftCore.present ? "yes" : "no"}) · **Openings:** ${archSpec.openings.length} · **Validation:** ${validation.checks.filter((c) => c.passed).length}/${validation.checks.length} checks passed (V2: ${v2Validation.valid ? "valid" : "issues found"} · Source: \`${aiLoop.decisionSource}\`, ${aiLoop.iterations} iter)${modLine}${assumptionsLine}`,
    `- **Persistence:** ${persisted ? "Saved to Supabase" : "Generated locally (not persisted)"}`,
    "",
    `> **3D Architectural Artifact · Rev ${version}**`,
    `> **${title}** — \`${typology}\` · ${archSpec.footprint.lengthM.toFixed(1)} × ${archSpec.footprint.widthM.toFixed(1)} × ${archSpec.footprint.totalHeightM.toFixed(1)} m (${archSpec.footprint.floors}F)`,
    `> [**Open Interactive 3D Viewer**](${viewerUrl})${persisted ? ` · [**Export GLB**](${exportUrl})` : ""}`,
  ].join("\n");

  return {
    handled: true,
    artifactId,
    viewerUrl,
    exportUrl,
    version,
    parentArtifactId,
    persisted,
    typology,
    title,
    replyMarkdown,
    payload,
  };
}
