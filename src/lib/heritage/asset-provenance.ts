import type { HeritageSourceInfo } from "./asset-types";

export interface SourceAuditEntry {
  id: "monuments-of-india" | "project-tirtha" | "3dcitydb" | "funes" | "citygml-open-datasets";
  name: string;
  repositoryOrUrl: string;
  codeLicense: string;
  datasetOrAssetLicense: string;
  textureLicense?: string;
  attributionRequired: string;
  commercialEligible: boolean;
  redistributionAllowed: boolean;
  modificationAllowed: boolean;
  isolationRequired: boolean;
  notes: string;
}

export const HERITAGE_SOURCE_AUDIT: readonly SourceAuditEntry[] = [
  {
    id: "monuments-of-india",
    name: "Monuments of India",
    repositoryOrUrl: "https://github.com/amananandrai/monuments-of-india",
    codeLicense: "MIT",
    datasetOrAssetLicense: "MIT (procedural builders); CC0 (Poly Haven textures); Public Domain (Natural Earth)",
    textureLicense: "CC0",
    attributionRequired: "Monuments of India, Aman Anand Rai (MIT License)",
    commercialEligible: true,
    redistributionAllowed: true,
    modificationAllowed: true,
    isolationRequired: false,
    notes: "227 procedural Three.js Indian monument builders vendored at src/lib/architecture/vendor/monuments/.",
  },
  {
    id: "project-tirtha",
    name: "Project Tirtha",
    repositoryOrUrl: "https://github.com/project-tirtha/tirtha-public",
    codeLicense: "AGPL-3.0",
    datasetOrAssetLicense: "AGPL-3.0 (codebase); external CV/photogrammetry tools vary (BSD-3/Apache-2.0/MIT/MPL-2.0)",
    attributionRequired: "Project Tirtha (AGPL-3.0)",
    commercialEligible: false,
    redistributionAllowed: false,
    modificationAllowed: true,
    isolationRequired: true,
    notes: "Strong copyleft AGPL-3.0 network clause. Isolated from Studio core; visual-only reference evaluation only.",
  },
  {
    id: "3dcitydb",
    name: "3D City Database (3DCityDB)",
    repositoryOrUrl: "https://github.com/3dcitydb/3dcitydb",
    codeLicense: "Apache-2.0",
    datasetOrAssetLicense: "Apache-2.0 (tooling); CityGML 1.0/2.0/3.0 & CityJSON schemas",
    attributionRequired: "3D City Database (Apache-2.0)",
    commercialEligible: true,
    redistributionAllowed: true,
    modificationAllowed: true,
    isolationRequired: false,
    notes: "Used as semantic CityGML/CityJSON format reference; Studio parses CityGML/CityJSON in-process without a second DB.",
  },
  {
    id: "funes",
    name: "FUNES Open 3D Architecture Dataset",
    repositoryOrUrl: "https://huggingface.co/datasets/FUNESWORLD/open-3d-architecture-dataset",
    codeLicense: "CC BY-NC 4.0",
    datasetOrAssetLicense: "CC BY-NC 4.0 (Non-Commercial)",
    attributionRequired: "FUNES.WORLD (CC BY-NC 4.0)",
    commercialEligible: false,
    redistributionAllowed: false,
    modificationAllowed: true,
    isolationRequired: true,
    notes: "73.6 GiB raw / 12.58 GiB pinhole packs; commercial use explicitly prohibited. Research benchmark only.",
  },
  {
    id: "citygml-open-datasets",
    name: "Open CityGML Building Datasets",
    repositoryOrUrl: "Per-dataset municipal open-data portals",
    codeLicense: "N/A",
    datasetOrAssetLicense: "Varies per dataset (e.g., DL-DE/BY-2.0, CC BY 4.0, ODbL)",
    attributionRequired: "Dataset-specific attribution required per entry",
    commercialEligible: true,
    redistributionAllowed: true,
    modificationAllowed: true,
    isolationRequired: false,
    notes: "Each CityGML/CityJSON dataset entry must declare its own verified license, CRS, LoD, and attribution.",
  },
] as const;

export function verifySourceLicense(source: HeritageSourceInfo): {
  allowedForIngestion: boolean;
  allowedForCommercialDistribution: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];
  if (!source.license || source.license.trim().toLowerCase() === "unknown") {
    reasons.push("License is unclear or missing; isolated until reviewed.");
    return { allowedForIngestion: false, allowedForCommercialDistribution: false, reasons };
  }
  if (!source.commercialEligible) {
    reasons.push(`Source license (${source.license}) is non-commercial or copyleft-restricted.`);
  }
  if (!source.redistributionAllowed) {
    reasons.push("Source does not permit unrestricted commercial redistribution.");
  }
  return {
    allowedForIngestion: true,
    allowedForCommercialDistribution: source.commercialEligible && source.redistributionAllowed,
    reasons,
  };
}
