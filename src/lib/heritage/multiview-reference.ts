import type { HeritageAsset, HeritageEditability } from "./asset-types";
import { verifySourceLicense } from "./asset-provenance";

export interface CameraIntrinsics {
  fx: number;
  fy: number;
  cx: number;
  cy: number;
  widthPx: number;
  heightPx: number;
}

export interface CameraPose {
  position: [number, number, number];
  rotationMatrix?: [number, number, number, number, number, number, number, number, number];
}

export interface MultiViewReferenceFrame {
  imageId: string;
  uri: string;
  viewLabel?: string;
  intrinsics?: CameraIntrinsics;
  pose?: CameraPose;
}

export interface MultiViewReferencePack {
  asset: HeritageAsset;
  frames: MultiViewReferenceFrame[];
  calibrated: boolean;
  editability: HeritageEditability;
  commercialEligible: boolean;
  limitations: string[];
}

export function createMultiViewReferencePack(input: {
  asset: HeritageAsset;
  frames: MultiViewReferenceFrame[];
}): MultiViewReferencePack {
  const lic = verifySourceLicense(input.asset.source);
  const calibratedCount = input.frames.filter((f) => Boolean(f.intrinsics && f.pose)).length;
  const calibrated = input.frames.length > 0 && calibratedCount === input.frames.length;

  const limitations: string[] = [];
  if (!calibrated) {
    limitations.push(
      calibratedCount === 0
        ? "Camera calibration (intrinsics/poses) is absent; multi-view interpretation relies on uncalibrated visual cues."
        : `Only ${calibratedCount}/${input.frames.length} frames include calibrated camera poses/intrinsics.`,
    );
  }
  if (!lic.allowedForCommercialDistribution) {
    limitations.push(`Source license (${input.asset.source.license}) restricts commercial redistribution.`);
  }
  limitations.push("Visual/multi-view reference pack is not directly editable as semantic architectural geometry.");

  return {
    asset: {
      ...input.asset,
      editability: input.asset.editability === "mesh-only" ? "mesh-only" : "reference-only",
    },
    frames: input.frames,
    calibrated,
    editability: input.asset.editability === "mesh-only" ? "mesh-only" : "reference-only",
    commercialEligible: lic.allowedForCommercialDistribution,
    limitations,
  };
}
