import type { HeritageAsset } from "./asset-types";
import { HERITAGE_ASSET_REGISTRY } from "./registry";

function normalizePhrase(input: string): string {
  return input
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface MonumentRecognitionResult {
  matched: boolean;
  asset: HeritageAsset | null;
  matchedAlias?: string;
  isUnsupportedNamedLandmark: boolean;
  requestedName?: string;
}

const KNOWN_UNSUPPORTED_LANDMARKS = [
  "qutub minar",
  "charminar",
  "india gate",
  "gateway of india",
  "mysore palace",
  "victoria memorial",
  "ellora caves",
  "ajanta caves",
  "golden temple",
  "lotus temple",
];

export function recognizeHeritageMonument(prompt: string): MonumentRecognitionResult {
  const norm = ` ${normalizePhrase(prompt)} `;

  // Sort longer aliases first so "meenakshi amman temple" matches before shorter forms
  const candidates: Array<{ asset: HeritageAsset; alias: string }> = [];
  for (const asset of HERITAGE_ASSET_REGISTRY) {
    for (const alias of [asset.name, ...asset.aliases]) {
      candidates.push({ asset, alias: normalizePhrase(alias) });
    }
  }
  candidates.sort((a, b) => b.alias.length - a.alias.length);

  for (const { asset, alias } of candidates) {
    if (alias && norm.includes(` ${alias} `)) {
      return {
        matched: true,
        asset,
        matchedAlias: alias,
        isUnsupportedNamedLandmark: false,
      };
    }
  }

  for (const landmark of KNOWN_UNSUPPORTED_LANDMARKS) {
    if (norm.includes(` ${landmark} `)) {
      return {
        matched: false,
        asset: null,
        isUnsupportedNamedLandmark: true,
        requestedName: landmark,
      };
    }
  }

  return {
    matched: false,
    asset: null,
    isUnsupportedNamedLandmark: false,
  };
}
