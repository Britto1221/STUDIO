import * as THREE from "three";
import { verifySourceLicense } from "./asset-provenance";
import {
  assertSafeFilename,
  convertCityGmlToGroup,
  convertCityJsonToGroup,
  convertObjToGroup,
  detectExternalFormat,
  validateGlbHeader,
} from "./asset-conversion";
import type { HeritageAsset, HeritageConversionReport } from "./asset-types";
import { validateHeritageGeometry } from "./asset-validation";
import { extractSemanticComponents } from "./component-extraction";
import { classifyAssetEditability } from "./editability";

export const MAX_INGESTION_BYTES = 50 * 1024 * 1024; // 50 MiB limit

export interface IngestAssetInput {
  asset: HeritageAsset;
  filename: string;
  content: string | Uint8Array;
  unitScaleToMetres?: number;
}

export interface IngestAssetOutput {
  ok: boolean;
  asset: HeritageAsset;
  group?: THREE.Group;
  report: HeritageConversionReport;
  licenseStatus: ReturnType<typeof verifySourceLicense>;
  error?: string;
}

export function ingestHeritageAsset(input: IngestAssetInput): IngestAssetOutput {
  const byteLength =
    typeof input.content === "string"
      ? Buffer.byteLength(input.content, "utf8")
      : input.content.byteLength;

  const licenseStatus = verifySourceLicense(input.asset.source);
  const emptyReport = (issue: string, fmt = "unknown"): HeritageConversionReport => ({
    assetId: input.asset.id,
    sourceFormat: fmt,
    valid: false,
    editability: input.asset.editability,
    meshCount: 0,
    triangleCount: 0,
    degenerateTriangles: 0,
    boundingBox: { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0] },
    componentCount: 0,
    editableComponentCount: 0,
    issues: [issue],
    warnings: [],
  });

  if (!licenseStatus.allowedForIngestion) {
    return {
      ok: false,
      asset: input.asset,
      report: emptyReport(licenseStatus.reasons.join(" ")),
      licenseStatus,
      error: "LICENSE_REJECTED",
    };
  }

  try {
    assertSafeFilename(input.filename);
  } catch (err) {
    return {
      ok: false,
      asset: input.asset,
      report: emptyReport(err instanceof Error ? err.message : "Unsafe filename."),
      licenseStatus,
      error: "UNSAFE_FILENAME",
    };
  }

  if (byteLength > MAX_INGESTION_BYTES) {
    return {
      ok: false,
      asset: input.asset,
      report: emptyReport(`File size (${byteLength} bytes) exceeds ${MAX_INGESTION_BYTES} byte limit.`),
      licenseStatus,
      error: "FILE_TOO_LARGE",
    };
  }

  let format = detectExternalFormat(input.filename);
  if (format === "unknown" && typeof input.content === "string") {
    format = detectExternalFormat(input.content.slice(0, 512));
  }
  if (format === "unknown") {
    return {
      ok: false,
      asset: input.asset,
      report: emptyReport(`Unsupported external asset format for "${input.filename}".`),
      licenseStatus,
      error: "UNSUPPORTED_FORMAT",
    };
  }

  let group = new THREE.Group();
  try {
    if (format === "citygml" && typeof input.content === "string") {
      group = convertCityGmlToGroup(input.content).group;
    } else if (format === "cityjson" && typeof input.content === "string") {
      group = convertCityJsonToGroup(input.content).group;
    } else if (format === "obj" && typeof input.content === "string") {
      group = convertObjToGroup(input.content);
    } else if (format === "glb" && input.content instanceof Uint8Array) {
      const check = validateGlbHeader(input.content);
      if (!check.valid) {
        return {
          ok: false,
          asset: input.asset,
          report: emptyReport(check.error ?? "Invalid GLB header.", "glb"),
          licenseStatus,
          error: "INVALID_GLB",
        };
      }
      return {
        ok: true,
        asset: input.asset,
        report: {
          ...emptyReport("GLB binary header validated; runtime Three.js GLTFLoader required for mesh decode.", "glb"),
          valid: true,
          issues: [],
          warnings: ["GLB header valid; full mesh decoding occurs in Three.js GLTFLoader."],
        },
        licenseStatus,
      };
    } else {
      return {
        ok: false,
        asset: input.asset,
        report: emptyReport(`Format "${format}" requires binary/text adapter matching its payload type.`, format),
        licenseStatus,
        error: "UNSUPPORTED_PAYLOAD",
      };
    }
  } catch (err) {
    return {
      ok: false,
      asset: input.asset,
      report: emptyReport(err instanceof Error ? err.message : "Conversion failed.", format),
      licenseStatus,
      error: "CONVERSION_FAILED",
    };
  }

  // Unit normalization
  if (input.unitScaleToMetres && input.unitScaleToMetres !== 1) {
    group.scale.multiplyScalar(input.unitScaleToMetres);
  }

  // Coordinate-system normalization: ground lowest point at y = 0
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  if (!box.isEmpty() && Number.isFinite(box.min.y)) {
    group.position.y -= box.min.y;
  }

  const components = extractSemanticComponents(group);
  const editability =
    input.asset.editability === "visual-only"
      ? "visual-only"
      : classifyAssetEditability(components);

  const report = validateHeritageGeometry({
    assetId: input.asset.id,
    sourceFormat: format,
    root: group,
    components,
    editability,
  });

  const updatedAsset: HeritageAsset = {
    ...input.asset,
    editability,
    components,
  };

  return {
    ok: report.valid,
    asset: updatedAsset,
    group,
    report,
    licenseStatus,
    ...(report.valid ? {} : { error: "VALIDATION_FAILED" }),
  };
}
