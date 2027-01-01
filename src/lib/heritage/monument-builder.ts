import * as THREE from "three";
import {
  IDENTITY_TRANSFORM,
  SCENE_COORDINATE_SYSTEM,
  SCENE_COORDINATE_UNITS,
  SceneManifest,
} from "@/lib/scene/manifest";
import type { HeritageAsset, HeritageConversionReport, SemanticArchitecturalComponent } from "./asset-types";
import { validateHeritageGeometry } from "./asset-validation";
import {
  applyHeritageComponentMutation,
  extractSemanticComponents,
  type HeritageEditMutation,
} from "./component-extraction";
import { getHeritageAssetById } from "./registry";

// Import verified MIT-licensed monument builders directly from Monuments of India
import { buildTaj } from "@/lib/architecture/vendor/monuments/monuments/taj-mahal.js";
import { buildBrihadeeswara } from "@/lib/architecture/vendor/monuments/monuments/brihadeeswara-temple.js";
import { buildMeenakshi } from "@/lib/architecture/vendor/monuments/monuments/meenakshi-temple.js";
import { buildRedFort } from "@/lib/architecture/vendor/monuments/monuments/red-fort.js";
import { buildHumayun } from "@/lib/architecture/vendor/monuments/monuments/humayuns-tomb.js";
import { buildShoreTemple } from "@/lib/architecture/vendor/monuments/monuments/shore-temple.js";
import { buildVirupaksha } from "@/lib/architecture/vendor/monuments/monuments/virupaksha-temple-hampi.js";
import { buildKonark } from "@/lib/architecture/vendor/monuments/monuments/konark-sun-temple.js";
import { buildSanchi } from "@/lib/architecture/vendor/monuments/monuments/sanchi-stupa.js";
import { buildHawaMahal } from "@/lib/architecture/vendor/monuments/monuments/hawa-mahal.js";

const BUILDER_MAP: Record<string, () => { group: THREE.Group; target?: number[]; zoom?: number }> = {
  "taj-mahal": buildTaj,
  "brihadeeswara-temple": buildBrihadeeswara,
  "meenakshi-temple": buildMeenakshi,
  "red-fort": buildRedFort,
  "humayuns-tomb": buildHumayun,
  "shore-temple": buildShoreTemple,
  "virupaksha-temple-hampi": buildVirupaksha,
  "konark-sun-temple": buildKonark,
  "sanchi-stupa": buildSanchi,
  "hawa-mahal": buildHawaMahal,
};

export interface BuiltHeritageArtifact {
  asset: HeritageAsset;
  group: THREE.Group;
  components: SemanticArchitecturalComponent[];
  report: HeritageConversionReport;
  sceneManifest: SceneManifest;
}

function withServerCanvasShim<T>(fn: () => T): T {
  if (typeof globalThis.document !== "undefined") {
    return fn();
  }
  const noopCtx = {
    fillStyle: "",
    strokeStyle: "",
    font: "",
    textAlign: "left",
    textBaseline: "top",
    lineWidth: 1,
    fillRect: () => {},
    strokeRect: () => {},
    clearRect: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    fill: () => {},
    stroke: () => {},
    fillText: () => {},
    measureText: (txt: string) => ({ width: txt.length * 8 }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
  };
  const fakeDoc = {
    createElement: () => ({
      width: 512,
      height: 256,
      getContext: () => noopCtx,
    }),
  };
  (globalThis as unknown as { document: unknown }).document = fakeDoc;
  try {
    return fn();
  } finally {
    delete (globalThis as unknown as { document?: unknown }).document;
  }
}

export function buildHeritageMonument(assetId: string): BuiltHeritageArtifact | null {
  const asset = getHeritageAssetById(assetId);
  const builder = BUILDER_MAP[assetId];
  if (!asset || !builder) return null;

  const built = withServerCanvasShim(() => builder());
  const group = built.group;
  group.name = `heritage-${asset.id}`;

  const components = extractSemanticComponents(group);
  const report = validateHeritageGeometry({
    assetId: asset.id,
    sourceFormat: asset.geometryFormat ?? "threejs-procedural",
    root: group,
    components,
    editability: asset.editability,
  });

  const [sx, sy, sz] = report.boundingBox.size;

  const sceneManifest = SceneManifest.parse({
    id: `heritage-${asset.id}`,
    version: 1,
    coordinateSystem: SCENE_COORDINATE_SYSTEM,
    units: SCENE_COORDINATE_UNITS,
    assets: [
      {
        id: `heritage-${asset.id}`,
        category: "architecture",
        representation: "procedural-terrain",
        transform: {
          ...IDENTITY_TRANSFORM,
          position: [0, 0, 0],
        },
        bounds: {
          world: {
            mode: "world",
            unit: SCENE_COORDINATE_UNITS,
            min: report.boundingBox.min,
            max: report.boundingBox.max,
            size: [Math.max(sx, 0.1), Math.max(sy, 0.1), Math.max(sz, 0.1)],
          },
        },
        provenance: "procedural",
        exportable: false,
        assetMetadata: {
          name: asset.name,
          tags: components.map((c) => c.key),
        },
        validationStatus: report.valid ? "valid" : "invalid",
      },
    ],
    relationships: [],
    environment: {
      lightingPreset: "daylight",
      backgroundHex: "#F4F1EA",
      groundPlane: true,
    },
    dependencies: [],
    validation: {
      status: report.valid ? "valid" : "invalid",
      issues: report.issues,
    },
  });

  return {
    asset: {
      ...asset,
      components,
      sceneManifest,
    },
    group,
    components,
    report,
    sceneManifest,
  };
}

export function parseHeritageEditInstruction(prompt: string): HeritageEditMutation | null {
  const lower = prompt.toLowerCase();

  if (/\b(hide|remove)\b.*\b(landscape|landscaping|garden|charbagh|trees)\b/.test(lower)) {
    return { op: "set_visibility", targetPart: "charbagh", visible: false };
  }
  if (/\bshow only\b.*\b(main|temple|structure|monument)\b/.test(lower)) {
    return { op: "show_only_main" };
  }

  const pctMatch = lower.match(/\b(increase|raise|grow|reduce|decrease)\b.*\b(dome|minaret|vimana|gopuram|shikhara|plinth|drum)\b.*\b(\d+(?:\.\d+)?)\s*%/);
  if (pctMatch) {
    const isDecrease = pctMatch[1] === "reduce" || pctMatch[1] === "decrease";
    const pct = Number(pctMatch[3]) / 100;
    const factor = isDecrease ? Math.max(0.2, 1 - pct) : 1 + pct;
    return { op: "scale_height", targetPart: pctMatch[2], factor };
  }

  if (/\b(increase|widen)\b.*\b(column|pillar|minaret|dome)\b.*\bdiameter\b/.test(lower)) {
    const target = lower.includes("dome") ? "dome" : lower.includes("minaret") ? "minaret" : "mandapa";
    return { op: "scale_diameter", targetPart: target, factor: 1.1 };
  }

  if (/\b(sandstone|marble|granite|limestone)\b/.test(lower)) {
    const matMap: Record<string, { hex: string; label: string }> = {
      sandstone: { hex: "#B96E4B", label: "Red Sandstone" },
      marble: { hex: "#F2EFE9", label: "White Marble" },
      granite: { hex: "#8B867E", label: "Carved Granite" },
      limestone: { hex: "#DED6C6", label: "Limestone" },
    };
    const key = Object.keys(matMap).find((k) => lower.includes(k)) ?? "sandstone";
    const targetPart = lower.includes("dome") ? "dome" : "chamber";
    return {
      op: "change_material",
      targetPart,
      colorHex: matMap[key].hex,
      materialLabel: matMap[key].label,
    };
  }

  return null;
}

export function applyHeritageEdit(
  built: BuiltHeritageArtifact,
  instructionOrMutation: string | HeritageEditMutation,
): { ok: boolean; summary: string; report: HeritageConversionReport; components: SemanticArchitecturalComponent[] } {
  const mutation =
    typeof instructionOrMutation === "string"
      ? parseHeritageEditInstruction(instructionOrMutation)
      : instructionOrMutation;

  if (!mutation) {
    return {
      ok: false,
      summary: "Could not map instruction to a supported semantic heritage edit.",
      report: built.report,
      components: built.components,
    };
  }

  const res = applyHeritageComponentMutation(built.group, mutation);
  const nextComponents = extractSemanticComponents(built.group);
  const nextReport = validateHeritageGeometry({
    assetId: built.asset.id,
    sourceFormat: built.asset.geometryFormat ?? "threejs-procedural",
    root: built.group,
    components: nextComponents,
    editability: built.asset.editability,
  });

  return {
    ok: res.applied && nextReport.valid,
    summary: res.summary,
    report: nextReport,
    components: nextComponents,
  };
}

export interface HeritageRevisionSnapshot {
  revision: number;
  label: string;
  nodeStates: Map<string, { scale: [number, number, number]; visible: boolean }>;
}

export function createHeritageSnapshot(
  built: BuiltHeritageArtifact,
  revision: number,
  label: string,
): HeritageRevisionSnapshot {
  const nodeStates = new Map<string, { scale: [number, number, number]; visible: boolean }>();
  built.group.traverse((obj) => {
    nodeStates.set(obj.uuid, {
      scale: [obj.scale.x, obj.scale.y, obj.scale.z],
      visible: obj.visible,
    });
  });
  return { revision, label, nodeStates };
}

export function restoreHeritageSnapshot(
  built: BuiltHeritageArtifact,
  snapshot: HeritageRevisionSnapshot,
): { restored: boolean; components: SemanticArchitecturalComponent[]; report: HeritageConversionReport } {
  built.group.traverse((obj) => {
    const st = snapshot.nodeStates.get(obj.uuid);
    if (st) {
      obj.scale.set(st.scale[0], st.scale[1], st.scale[2]);
      obj.visible = st.visible;
    }
  });
  const components = extractSemanticComponents(built.group);
  const report = validateHeritageGeometry({
    assetId: built.asset.id,
    sourceFormat: built.asset.geometryFormat ?? "threejs-procedural",
    root: built.group,
    components,
    editability: built.asset.editability,
  });
  return { restored: true, components, report };
}
