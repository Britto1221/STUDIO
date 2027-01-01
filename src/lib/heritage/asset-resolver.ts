import type { HeritageAsset } from "./asset-types";
import { verifySourceLicense } from "./asset-provenance";
import { recognizeHeritageMonument } from "./monument-recognition";
import { getHeritageAssetById } from "./registry";

export interface HeritageResolutionResult {
  found: boolean;
  asset: HeritageAsset | null;
  availableForCommercialUse: boolean;
  status: "resolved" | "not-in-library" | "no-monument-intent";
  message: string;
}

export function resolveHeritageAssetRequest(promptOrId: string): HeritageResolutionResult {
  const byId = getHeritageAssetById(promptOrId.trim());
  if (byId) {
    const lic = verifySourceLicense(byId.source);
    return {
      found: true,
      asset: byId,
      availableForCommercialUse: lic.allowedForCommercialDistribution,
      status: "resolved",
      message: `Resolved "${byId.name}" (${byId.architecturalStyle ?? byId.category}, ${byId.editability}).`,
    };
  }

  const recognized = recognizeHeritageMonument(promptOrId);
  if (recognized.matched && recognized.asset) {
    const lic = verifySourceLicense(recognized.asset.source);
    return {
      found: true,
      asset: recognized.asset,
      availableForCommercialUse: lic.allowedForCommercialDistribution,
      status: "resolved",
      message: `Recognized "${recognized.asset.name}" via "${recognized.matchedAlias}" (${recognized.asset.source.license}, ${recognized.asset.editability}).`,
    };
  }

  if (recognized.isUnsupportedNamedLandmark) {
    return {
      found: false,
      asset: null,
      availableForCommercialUse: false,
      status: "not-in-library",
      message: `"${recognized.requestedName}" is not yet available in Studio's verified Heritage Asset Library. I will not substitute another monument or claim historical accuracy; you can request an interpretive AI-generated architectural concept instead.`,
    };
  }

  return {
    found: false,
    asset: null,
    availableForCommercialUse: false,
    status: "no-monument-intent",
    message: "No registered heritage monument matched.",
  };
}
