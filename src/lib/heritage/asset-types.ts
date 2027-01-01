import type { SceneManifest } from "@/lib/scene/manifest";

export type HeritageCategory =
  | "monument"
  | "temple"
  | "fort"
  | "palace"
  | "tomb"
  | "heritage-building"
  | "residential"
  | "commercial"
  | "urban-building";

export type HeritageAccuracy = "documented" | "reconstructed" | "interpretive";

export type HeritageEditability =
  | "fully-editable"
  | "partially-editable"
  | "mesh-only"
  | "visual-only"
  | "reference-only";

export type GeneralComponentKind =
  | "foundation"
  | "plinth"
  | "floor"
  | "wall"
  | "column"
  | "beam"
  | "slab"
  | "door"
  | "window"
  | "opening"
  | "arch"
  | "roof"
  | "parapet"
  | "stair"
  | "balcony"
  | "railing"
  | "facade";

export type IndianHeritageComponentKind =
  | "shikhara"
  | "vimana"
  | "gopuram"
  | "mandapa"
  | "garbhagriha"
  | "chhatri"
  | "dome"
  | "minaret"
  | "chajja"
  | "jali"
  | "jharokha"
  | "bracket"
  | "carved-pillar"
  | "mandala"
  | "plinth-moulding"
  | "ornamental-arch"
  | "pishtaq"
  | "drum"
  | "finial"
  | "charbagh"
  | "nandi"
  | "prakara";

export type SemanticComponentKind =
  | GeneralComponentKind
  | IndianHeritageComponentKind
  | "landscape"
  | "unknown";

export interface SemanticArchitecturalComponent {
  id: string;
  key: string;
  name: string;
  kind: SemanticComponentKind;
  parentId?: string;
  childrenIds: string[];
  position: [number, number, number];
  rotation: [number, number, number];
  dimensions: [number, number, number];
  material: string;
  geometryRef: string;
  visible: boolean;
  editable: boolean;
  editableProperties: Array<"height" | "scale" | "diameter" | "material" | "visible" | "position">;
  validationRules: string[];
}

export interface HeritageSourceInfo {
  repository: string;
  sourceAssetId?: string;
  license: string;
  attribution?: string;
  originalFormat?: string;
  commercialEligible: boolean;
  redistributionAllowed: boolean;
  modificationAllowed: boolean;
}

export interface HeritageAsset {
  id: string;
  name: string;
  aliases: string[];
  country: string;
  state?: string;
  location?: string;
  category: HeritageCategory;
  architecturalStyle?: string;
  historicalPeriod?: string;
  source: HeritageSourceInfo;
  accuracy: HeritageAccuracy;
  geometryFormat?: string;
  editability: HeritageEditability;
  supportedViews: Array<"3D" | "Front" | "Side" | "Plan" | "Section" | "Rooms" | "Details">;
  components?: SemanticArchitecturalComponent[];
  sceneManifest?: SceneManifest;
  metadata: Record<string, unknown>;
}

export interface HeritageConversionReport {
  assetId: string;
  sourceFormat: string;
  valid: boolean;
  editability: HeritageEditability;
  meshCount: number;
  triangleCount: number;
  degenerateTriangles: number;
  boundingBox: {
    min: [number, number, number];
    max: [number, number, number];
    size: [number, number, number];
  };
  componentCount: number;
  editableComponentCount: number;
  issues: string[];
  warnings: string[];
}
