import type { SupabaseClient } from "@supabase/supabase-js";
import {
  AiArchitecturalSpec,
  buildArchitecturalModelFromAiSpec,
} from "@/lib/3d-engine/ai-architect";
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
import type { BespokeSceneSpec } from "./scene-representation";
import type { AutonomousRefinementOptions } from "./visual-refinement-loop";
import type { ProjectSpecification, UniversalSpacePlanResult } from "./types";
import { canonicalGeometryFromArchSpec } from "./to-canonical-geometry";
import type { Geometry } from "@/lib/vision/schemas";

/** Escapes JSON so untrusted strings can never terminate an inline script or inject HTML. */
function serializeInlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/&/g, "\\u0026")
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const CREATE_ARCH_3D_RE =
  /\b(create|build|design|generate|model|render|draft|reconstruct|make)\b.{0,80}\b(residence|house|villa|home|apartment|school|campus|university|hospital|clinic|mosque|masjid|museum|gallery|airport|terminal|stadium|arena|hotel|resort|factory|warehouse|industrial|pavilion|office\s+tower|skyscraper|tower|building|structure|courtyard|floor\s*plan|taj\s+mahal|monument|mausoleum|memorial|palace|castle|fort|temple|church|cathedral|chapel|library|theatre|theater|auditorium|mall|station|bridge|dome|minaret|landmark|in\s+3d|3d\s+model)\b/i;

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
  /** Canonical Studio geometry compiled deterministically from archSpec (same schema the tool registry uses). */
  geometry: Geometry;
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
    /** Stable id shared by every persisted revision of this artifact lineage. */
    logicalArtifactId?: string;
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
  /** Optional callback for AI-generated BespokeSceneSpec objects. */
  invokeAiBespoke?: (systemPrompt: string, userPrompt: string) => Promise<unknown>;
  /** Optional renderer & multimodal vision critique callbacks for the bounded refinement loop. */
  renderInspectionViews?: AutonomousRefinementOptions["renderViews"];
  invokeVisionCritique?: AutonomousRefinementOptions["invokeVisionCritique"];
  maxRefinementIterations?: number;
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
  let logicalArtifactId: string | null = null;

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
    const prevMeta = previous?.payload?.revisionMeta;
    logicalArtifactId =
      prevMeta && typeof prevMeta === "object" && "logicalArtifactId" in prevMeta &&
      typeof (prevMeta as { logicalArtifactId?: unknown }).logicalArtifactId === "string"
        ? (prevMeta as { logicalArtifactId: string }).logicalArtifactId
        : (previous?.id ?? null);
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

  const canonicalGeometry = canonicalGeometryFromArchSpec(archSpec);
  const payload: Architectural3DArtifactPayload = {
    source: "universal-architecture-engine",
    category: "architecture",
    typology,
    prompt: input.message,
    universalSpec,
    spacePlan,
    archSpec,
    geometry: canonicalGeometry,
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
      ...(logicalArtifactId ? { logicalArtifactId } : {}),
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
      payload.revisionMeta.logicalArtifactId = logicalArtifactId ?? artifactId;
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
function buildInlineLibreChatArtifactBlock(input: {
  artifactId: string;
  title: string;
  typology: UniversalTypology;
  archSpec: AiArchitecturalSpec;
}): string {
  const rawTitle = input.title.replace(/["<>]/g, "").trim().slice(0, 60) || "Studio 3D Model";
  const safeTitle = escapeHtmlText(rawTitle);
  const model = buildArchitecturalModelFromAiSpec(input.archSpec);
  const cfg = serializeInlineJson({
    title: rawTitle,
    typology: input.typology,
    levels: model.levels,
    rooms: model.rooms,
    walls: model.walls,
    openings: model.openings,
    palette: model.materialPalette,
    roofType: model.roofType ?? input.archSpec.roof.type,
    roofOverhangM: model.roofOverhangM ?? input.archSpec.roof.overhangM ?? 0.4,
    hasStairs: model.hasStairs,
    staircase: input.archSpec.staircase,
    footprint: input.archSpec.footprint,
  });
  const vendorOrigin = (process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/+$/, "");
  const threeModuleUrl = `${vendorOrigin}/artifacts/vendor/three.module.js`;
  const orbitControlsUrl = `${vendorOrigin}/artifacts/vendor/OrbitControls.js`;
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<title>${safeTitle}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:100%;height:100%;overflow:hidden;background:#0f172a;font-family:system-ui,-apple-system,sans-serif;color:#f8fafc}
canvas{display:block;width:100%;height:100%;touch-action:none}
header{position:fixed;top:12px;left:12px;max-width:min(360px,calc(100vw - 24px));padding:8px 12px;border-radius:10px;background:rgba(15,23,42,.52);border:1px solid rgba(255,255,255,.12);backdrop-filter:blur(10px);pointer-events:none}
header h1{font-size:14px;font-weight:600;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
header p{font-size:11px;opacity:.75;margin-top:2px;line-height:1.3}
aside{position:fixed;top:12px;right:12px;width:168px;max-height:32vh;overflow:auto;padding:8px 10px;border-radius:10px;background:rgba(15,23,42,.52);border:1px solid rgba(255,255,255,.12);backdrop-filter:blur(10px);font-size:11px;line-height:1.45}
aside h2{font-size:10px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;opacity:.65;margin-bottom:4px}
aside li{list-style:none;display:flex;justify-content:space-between;gap:6px;padding:1px 0}
aside span{opacity:.6;font-variant-numeric:tabular-nums}
nav{position:fixed;bottom:12px;left:0;right:0;display:flex;flex-wrap:wrap;justify-content:center;gap:6px;padding:0 12px;pointer-events:none}
.row{display:flex;gap:3px;padding:3px;border-radius:999px;background:rgba(15,23,42,.62);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(10px);pointer-events:auto}
button{border:0;background:transparent;color:#e2e8f0;font-size:11px;font-weight:500;padding:5px 10px;border-radius:999px;cursor:pointer}
button:hover{background:rgba(255,255,255,.1)}
button.active{background:#f0c77a;color:#1e1b18}
@media(max-width:520px){aside{display:none}}
</style>
<script type="importmap">{"imports":{"three":${serializeInlineJson(threeModuleUrl)},"three/addons/controls/OrbitControls.js":${serializeInlineJson(orbitControlsUrl)}}}</script>
</head>
<body>
<header><h1>${safeTitle}</h1><p id="sub"></p></header>
<aside><h2>Rooms / Spaces</h2><ul id="room-list"></ul></aside>
<nav>
  <div class="row"><button class="active" data-m="dawn">Dawn</button><button data-m="noon">Noon</button><button data-m="night">Moonlight</button></div>
  <div class="row"><button class="active" data-v="front">Front</button><button data-v="side">Side</button><button data-v="aerial">Aerial</button><button id="rot">Rotate</button></div>
</nav>
<script type="module">
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
const C = ${cfg};
const roomsEl = document.getElementById("room-list");
for (const room of C.rooms) {
  const li = document.createElement("li");
  const name = document.createElement("strong");
  name.textContent = room.name;
  const floor = document.createElement("span");
  floor.textContent = "L" + room.floor;
  li.append(name, floor);
  roomsEl.appendChild(li);
}
document.getElementById("sub").textContent = C.typology.replace("_"," ") + " · " + C.footprint.floors + "F · " + C.footprint.lengthM.toFixed(1) + "×" + C.footprint.widthM.toFixed(1) + "×" + C.footprint.totalHeightM.toFixed(1) + "m · " + C.rooms.length + " rooms · " + C.openings.length + " openings · drag to orbit";
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xd8b4b8, 0.004);
const cam = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.5, 900);
const ctrl = new OrbitControls(cam, renderer.domElement);
ctrl.enableDamping = true; ctrl.maxPolarAngle = Math.PI * 0.49;
const skyU = { uT:{value:new THREE.Color(0x5b649c)}, uM:{value:new THREE.Color(0xdba09e)}, uH:{value:new THREE.Color(0xf6cc9c)} };
scene.add(new THREE.Mesh(new THREE.SphereGeometry(420,24,18), new THREE.ShaderMaterial({side:THREE.BackSide,uniforms:skyU,vertexShader:"varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",fragmentShader:"uniform vec3 uT,uM,uH;varying vec3 v;void main(){float h=clamp(normalize(v).y,0.,1.);gl_FragColor=vec4(h<.35?mix(uH,uM,h/.35):mix(uM,uT,(h-.35)/.65),1.);}"})));
const hemi = new THREE.HemisphereLight(0xffe5d8, 0x3b4438, 0.95); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffdfb0, 2.2); sun.position.set(60, 55, 65); sun.castShadow = true; sun.shadow.mapSize.set(2048,2048); sun.shadow.bias = -0.0005; scene.add(sun);
const rim = new THREE.DirectionalLight(0x9ec5ff, 0.55); rim.position.set(-55, 35, -45); scene.add(rim);
const gnd = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(120, C.footprint.lengthM * 8), Math.max(120, C.footprint.widthM * 8)), new THREE.MeshStandardMaterial({color:0x365231,roughness:0.95})); gnd.rotation.x = -Math.PI/2; gnd.receiveShadow = true; scene.add(gnd);
const pal = C.palette || {};
const mWall = new THREE.MeshStandardMaterial({color:pal.wallHex || "#DCD4C4",roughness:0.68});
const mWallIn = new THREE.MeshStandardMaterial({color:pal.accentHex || "#C9C0B0",roughness:0.78});
const mTrim = new THREE.MeshStandardMaterial({color:pal.trimHex || "#263D32",roughness:0.42,metalness:0.28});
const mGlass = new THREE.MeshStandardMaterial({color:pal.glassTintHex || "#5f8ea8",roughness:0.08,metalness:0.45,transparent:true,opacity:0.76,emissive:0x000000,emissiveIntensity:0});
const mDoor = new THREE.MeshStandardMaterial({color:pal.woodHex || "#8B5E3C",roughness:0.58});
const mFloor = new THREE.MeshStandardMaterial({color:pal.stoneHex || "#C9C2B4",roughness:0.84});
const mRoof = new THREE.MeshStandardMaterial({color:pal.roofHex || "#3B3F3D",roughness:0.76});
const mRoomA = new THREE.MeshStandardMaterial({color:0xe6d9bf,roughness:0.9});
const mRoomB = new THREE.MeshStandardMaterial({color:0xd9cdb8,roughness:0.9});
const mPlinth = new THREE.MeshStandardMaterial({color:0xb8b0a3,roughness:0.9});
const addBox=(w,h,d,m,x,y,z,ry=0)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);mesh.position.set(x,y,z);mesh.rotation.y=ry;mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);return mesh;};
addBox(C.footprint.lengthM + 6, 0.24, C.footprint.widthM + 6, mPlinth, 0, -0.06, 0);
const levels = [...C.levels].sort((a,b)=>a.floor-b.floor);
for (const lvl of levels) {
  const f = lvl.footprint;
  addBox(f.width, 0.18, f.depth, mFloor, f.offsetX, lvl.elevationM + 0.09, f.offsetZ);
  const floorRooms = C.rooms.filter(r => r.floor === lvl.floor);
  floorRooms.forEach((room, idx) => {
    addBox(Math.max(0.2, room.width - 0.12), 0.025, Math.max(0.2, room.depth - 0.12), idx % 2 === 0 ? mRoomA : mRoomB, room.x, lvl.elevationM + 0.195, room.z);
  });
}
for (const wall of C.walls) {
  const lvl = levels.find(l => l.floor === wall.floor) || levels[0];
  const base = lvl ? lvl.elevationM : 0;
  const dx = wall.end[0] - wall.start[0], dz = wall.end[1] - wall.start[1];
  const len = Math.hypot(dx, dz);
  if (len < 0.05) continue;
  const ux = dx / len, uz = dz / len;
  const rot = Math.atan2(-dz, dx);
  const horiz = Math.abs(dx) >= Math.abs(dz);
  const ops = C.openings.filter(op => {
    if (op.floor !== wall.floor) return false;
    if (horiz ? op.axis !== "x" : op.axis !== "z") return false;
    const normalDistance = horiz ? Math.abs(op.center[2] - wall.start[1]) : Math.abs(op.center[0] - wall.start[0]);
    if (normalDistance > 0.6) return false;
    const proj = (op.center[0] - wall.start[0]) * ux + (op.center[2] - wall.start[1]) * uz;
    return proj >= -0.25 && proj <= len + 0.25;
  }).map(op => {
    const proj = (op.center[0] - wall.start[0]) * ux + (op.center[2] - wall.start[1]) * uz;
    return {
      kind: op.kind,
      start: Math.max(0, proj - op.width / 2),
      end: Math.min(len, proj + op.width / 2),
      bottom: op.center[1] - op.height / 2,
      top: op.center[1] + op.height / 2,
    };
  }).sort((a, b) => a.start - b.start);
  const seg = (s, e, bottom, top) => {
    if (e - s <= 0.02 || top - bottom <= 0.02) return;
    const mid = (s + e) / 2;
    addBox(e - s, top - bottom, wall.thickness, wall.exterior ? mWall : mWallIn, wall.start[0] + ux * mid, (bottom + top) / 2, wall.start[1] + uz * mid, rot);
  };
  let cursor = 0;
  for (const op of ops) {
    const s = Math.max(0, Math.min(len, op.start));
    const e = Math.max(s, Math.min(len, op.end));
    if (s > cursor) seg(cursor, s, base, base + wall.height);
    const bottom = Math.max(base, Math.min(base + wall.height, op.bottom));
    const top = Math.max(bottom, Math.min(base + wall.height, op.top));
    if (bottom > base) seg(s, e, base, bottom);
    if (top < base + wall.height) seg(s, e, top, base + wall.height);
    const mid = (s + e) / 2;
    const ow = Math.max(0.15, e - s - 0.08), oh = Math.max(0.2, top - bottom - 0.08);
    const ox = wall.start[0] + ux * mid, oy = (bottom + top) / 2, oz = wall.start[1] + uz * mid;
    addBox(ow, oh, 0.08, op.kind === "door" ? mDoor : mGlass, ox, oy, oz, rot);
    addBox(ow + 0.14, 0.08, 0.22, mTrim, ox, oy + oh / 2 + 0.04, oz, rot);
    addBox(ow + 0.14, 0.08, 0.26, mTrim, ox, oy - oh / 2 - 0.04, oz, rot);
    if (op.kind !== "door" && ow > 0.9) {
      addBox(0.05, oh, 0.14, mTrim, ox, oy, oz, rot);
    }
    cursor = Math.max(cursor, e);
  }
  if (cursor < len) seg(cursor, len, base, base + wall.height);
}
const topLevel = levels[levels.length - 1];
if (topLevel) {
  const tf = topLevel.footprint;
  const roofY = topLevel.elevationM + topLevel.heightM + 0.11;
  const ov = Math.max(0, C.roofOverhangM || 0);
  addBox(tf.width + ov * 2, 0.22, tf.depth + ov * 2, mRoof, tf.offsetX, roofY, tf.offsetZ);
  addBox(tf.width + ov * 2 + 0.12, 0.16, 0.18, mTrim, tf.offsetX, roofY + 0.19, tf.offsetZ + tf.depth / 2 + ov);
  addBox(tf.width + ov * 2 + 0.12, 0.16, 0.18, mTrim, tf.offsetX, roofY + 0.19, tf.offsetZ - tf.depth / 2 - ov);
  addBox(0.18, 0.16, tf.depth + ov * 2, mTrim, tf.offsetX - tf.width / 2 - ov, roofY + 0.19, tf.offsetZ);
  addBox(0.18, 0.16, tf.depth + ov * 2, mTrim, tf.offsetX + tf.width / 2 + ov, roofY + 0.19, tf.offsetZ);
}
if (C.hasStairs && levels.length > 1) {
  const st = C.staircase || { x: 0, z: 0, widthM: 1.2, steps: 12 };
  const rise = (levels[1].elevationM + (levels[1].heightM || 3)) / Math.max(4, st.steps || 12);
  for (let i = 0; i < (st.steps || 12); i++) {
    addBox(st.widthM || 1.2, rise * (i + 1), 0.28, mTrim, st.x || 0, (rise * (i + 1)) / 2, (st.z || 0) + i * 0.28);
  }
}
const R = Math.max(C.footprint.lengthM, C.footprint.widthM, C.footprint.totalHeightM) * 1.55, cy = C.footprint.totalHeightM * 0.48;
const views={front:[[0,cy+R*0.22,R*1.25],[0,cy*0.85,0]],side:[[R*1.25,cy+R*0.2,0],[0,cy*0.85,0]],aerial:[[R*0.4,cy+R*1.25,R*0.85],[0,0,0]]};
const setV=k=>{const [p,t]=views[k];cam.position.set(...p);ctrl.target.set(...t);ctrl.update();document.querySelectorAll("[data-v]").forEach(b=>b.classList.toggle("active",b.dataset.v===k));};
const modes={dawn:[0x5b649c,0xdba09e,0xf6cc9c,0xd8b4b8,0xffdfb0,2.2,0],noon:[0x3b82c4,0x7cb5e2,0xdcebf7,0xd4e6f2,0xfff8e8,2.6,0],night:[0x0b1224,0x152340,0x203558,0x152136,0x8eb4e8,0.9,0.85]};
const setM=k=>{const [t,m,h,f,sc,si,wi]=modes[k];skyU.uT.value.setHex(t);skyU.uM.value.setHex(m);skyU.uH.value.setHex(h);scene.fog.color.setHex(f);sun.color.setHex(sc);sun.intensity=si;mGlass.emissive.setHex(wi>0?0xffc46b:0x000000);mGlass.emissiveIntensity=wi;document.querySelectorAll("[data-m]").forEach(b=>b.classList.toggle("active",b.dataset.m===k));};
document.querySelectorAll("[data-v]").forEach(b=>b.onclick=()=>setV(b.dataset.v));
document.querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>setM(b.dataset.m));
document.getElementById("rot").onclick=e=>{ctrl.autoRotate=!ctrl.autoRotate;e.target.classList.toggle("active",ctrl.autoRotate);};
setV("front"); setM("dawn");
addEventListener("resize",()=>{cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
(function loop(){requestAnimationFrame(loop);ctrl.update();renderer.render(scene,cam);})();
</script>
</body>
</html>`;
  return [
    `:::artifact{identifier="${escapeHtmlText(input.artifactId)}" type="text/html" title="${safeTitle}"}`,
    "```html",
    html,
    "```",
    ":::",
  ].join("\n");
}

  const replyMarkdown = [
    `Alright, blueprints dusted off and virtual bricks officially stacked! Here's **${title}** (\`${typology}\`, **v${version}**) — fresh out of Studio's geometry oven:`,
    `- **Footprint & Height:** ${archSpec.footprint.lengthM.toFixed(1)} × ${archSpec.footprint.widthM.toFixed(1)} × ${archSpec.footprint.totalHeightM.toFixed(1)} m (${archSpec.footprint.floors} floors, ${validation.structuralStrategy}) — no leaning towers today.`,
    `- **Inside the Box:** ${v2Validation.checkedRooms} rooms/zones (${v2Validation.checkedPartitions} partitions, ${v2Validation.checkedStairs} stair flight(s), lift core: ${buildingV2.liftCore.present ? "yes" : "no"}) · **Openings:** ${archSpec.openings.length} · **Checks:** ${validation.checks.filter((c) => c.passed).length}/${validation.checks.length} passed (${v2Validation.valid ? "clean build!" : "needs a quick tweak"} · \`${aiLoop.decisionSource}\`, ${aiLoop.iterations} iter)${modLine}${assumptionsLine}`,
    "",
    buildInlineLibreChatArtifactBlock({ artifactId, title, typology, archSpec }),
    "",
    `Take a spin around the model and roast any wall you don't like — I can take it (probably).`,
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

/**
 * Generates a self-contained inline LibreChat `:::artifact{type="text/html"}` block
 * that renders any validated BespokeSceneSpec directly in the artifact drawer.
 */
export function buildInlineBespokeLibreChatArtifactBlock(input: {
  artifactId: string;
  spec: BespokeSceneSpec;
}): string {
  const safeTitle = escapeHtmlText(input.spec.title.replace(/[<>]/g, "").slice(0, 120) || "Studio 3D Model");
  const serialized = serializeInlineJson({
    title: input.spec.title,
    typology: input.spec.typology,
    environment: input.spec.environment,
    cameras: input.spec.cameras,
    materials: input.spec.materials,
    components: input.spec.components,
  });

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<title>${safeTitle}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:100%;height:100%;overflow:hidden;background:#1b1a33;font-family:system-ui,-apple-system,sans-serif;color:#fff8ee}
canvas{display:block;width:100%;height:100%;touch-action:none}
header{position:fixed;top:14px;left:16px;right:16px;pointer-events:none;text-shadow:0 1px 8px rgba(0,0,0,.55)}
header h1{font-family:Georgia,serif;font-size:22px;font-weight:400}
header p{font-size:12px;opacity:.85;margin-top:2px}
nav{position:fixed;bottom:14px;left:0;right:0;display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none}
.row{display:flex;gap:4px;padding:4px;border-radius:999px;background:rgba(20,20,34,.58);border:1px solid rgba(255,248,238,.22);backdrop-filter:blur(10px);pointer-events:auto}
button{border:0;background:transparent;color:#fff8ee;font-size:12px;font-weight:500;padding:6px 12px;border-radius:999px;cursor:pointer}
button.active{background:#f0c77a;color:#231b0c}
</style>
<script type="importmap">{"imports":{"three":"/artifacts/vendor/three.module.js","three/addons/controls/OrbitControls.js":"/artifacts/vendor/OrbitControls.js"}}</script>
</head>
<body>
<header><h1>${safeTitle}</h1><p id="sub"></p></header>
<nav>
  <div class="row"><button class="active" data-m="dawn">Dawn</button><button data-m="noon">Noon</button><button data-m="night">Moonlight</button></div>
  <div class="row"><button class="active" data-v="front">Front</button><button data-v="side">Side</button><button data-v="aerial">Aerial</button><button id="rot">Rotate</button></div>
</nav>
<script type="module">
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
const S = ${serialized};
document.getElementById("sub").textContent = S.typology.replace("_"," ") + " · " + S.components.length + " components · drag to orbit";
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xd8b4b8, 0.0025);
const cam = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.5, 950);
const ctrl = new OrbitControls(cam, renderer.domElement);
ctrl.enableDamping = true; ctrl.maxPolarAngle = Math.PI * 0.495;
const skyU = { uT:{value:new THREE.Color(0x5b649c)}, uM:{value:new THREE.Color(0xdba09e)}, uH:{value:new THREE.Color(0xf6cc9c)} };
scene.add(new THREE.Mesh(new THREE.SphereGeometry(480,24,18), new THREE.ShaderMaterial({side:THREE.BackSide,uniforms:skyU,vertexShader:"varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",fragmentShader:"uniform vec3 uT,uM,uH;varying vec3 v;void main(){float h=clamp(normalize(v).y,0.,1.);gl_FragColor=vec4(h<.35?mix(uH,uM,h/.35):mix(uM,uT,(h-.35)/.65),1.);}"})));
const hemi = new THREE.HemisphereLight(0xffe5d8, 0x3b4438, 0.95); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffdfb0, 2.2); sun.position.set(80, 95, 75); sun.castShadow = true; sun.shadow.mapSize.set(1024,1024); scene.add(sun);
const gnd = new THREE.Mesh(new THREE.PlaneGeometry(700,700), new THREE.MeshStandardMaterial({color:S.environment.groundColor,roughness:0.95})); gnd.rotation.x=-Math.PI/2; gnd.position.y=-0.05; gnd.receiveShadow=true; scene.add(gnd);
const mats = new Map();
for (const m of S.materials) { mats.set(m.id, new THREE.MeshStandardMaterial({ color: m.color, roughness: m.roughness, metalness: m.metalness, opacity: m.opacity ?? 1, transparent: !!m.transparent })); }
const fallback = new THREE.MeshStandardMaterial({ color: "#cccccc", roughness: 0.7 });
for (const c of S.components) {
  const { width: w, height: h, depth: d, radiusTop: rt, radiusBottom: rb } = c.dimensions;
  let g;
  if (c.primitive === "cylinder" || c.primitive === "minaret") g = new THREE.CylinderGeometry(rt ?? w*0.42, rb ?? w*0.5, h, 20);
  else if (c.primitive === "cone" || c.primitive === "tree") g = new THREE.ConeGeometry(rb ?? w*0.48, h, 14);
  else if (c.primitive === "sphere") g = new THREE.SphereGeometry(rb ?? Math.min(w,h)*0.5, 22, 16);
  else if (c.primitive === "dome") g = new THREE.SphereGeometry(rb ?? w*0.5, 26, 16, 0, Math.PI*2, 0, Math.PI*0.62);
  else if (c.primitive === "torus") g = new THREE.TorusGeometry(rb ?? w*0.45, Math.max(0.25, h*0.35), 12, 28);
  else g = new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(g, mats.get(c.materialId) ?? fallback);
  mesh.position.set(c.position[0], c.position[1] + h/2, c.position[2]);
  if (c.primitive === "torus") mesh.rotation.x = Math.PI/2; else mesh.rotation.y = c.rotationY || 0;
  mesh.castShadow = c.primitive !== "pool" && c.category !== "landscape";
  mesh.receiveShadow = true;
  scene.add(mesh);
}
const setV = k => { const p = S.cameras[k] || S.cameras.front; cam.position.set(...p.position); ctrl.target.set(...p.target); ctrl.update(); document.querySelectorAll("[data-v]").forEach(b=>b.classList.toggle("active",b.dataset.v===k)); };
const modes = { dawn:[0x5b649c,0xdba09e,0xf6cc9c,0xd8b4b8,0xffdfb0,2.2], noon:[0x3b82c4,0x7cb5e2,0xdcebf7,0xd4e6f2,0xfff8e8,2.6], night:[0x0b1224,0x152340,0x203558,0x152136,0x8eb4e8,0.9] };
const setM = k => { const [t,m,h,f,sc,si] = modes[k]; skyU.uT.value.setHex(t); skyU.uM.value.setHex(m); skyU.uH.value.setHex(h); scene.fog.color.setHex(f); sun.color.setHex(sc); sun.intensity=si; document.querySelectorAll("[data-m]").forEach(b=>b.classList.toggle("active",b.dataset.m===k)); };
document.querySelectorAll("[data-v]").forEach(b=>b.onclick=()=>setV(b.dataset.v));
document.querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>setM(b.dataset.m));
document.getElementById("rot").onclick=e=>{ctrl.autoRotate=!ctrl.autoRotate;e.target.classList.toggle("active",ctrl.autoRotate);};
setV("front"); setM(S.environment.defaultLighting || "dawn");
addEventListener("resize",()=>{cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
(function loop(){requestAnimationFrame(loop);ctrl.update();renderer.render(scene,cam);})();
</script>
</body>
</html>`;

  return [
    `:::artifact{identifier="${escapeHtmlText(input.artifactId)}" type="text/html" title="${safeTitle}"}`,
    "```html",
    html,
    "```",
    ":::",
  ].join("\n");
}
