export type UniversalTypology =
  | "residence"
  | "office_tower"
  | "school"
  | "hospital"
  | "mosque"
  | "museum"
  | "airport"
  | "stadium"
  | "hotel"
  | "industrial"
  | "pavilion";

export type UniversalMaterialKey =
  | "concrete"
  | "brick"
  | "stone"
  | "marble"
  | "timber"
  | "steel"
  | "glass"
  | "terracotta"
  | "cseb";

export type UniversalAtmosphere = "dawn" | "daylight" | "night";

export interface ParsedUniversalBrief {
  rawBrief: string;
  title: string;
  typology: UniversalTypology;
  floors: number;
  floorHeightM: number;
  totalHeightM: number;
  widthM: number;
  depthM: number;
  primaryMaterial: UniversalMaterialKey;
  accentMaterial: UniversalMaterialKey;
  atmosphere: UniversalAtmosphere;
  hasCourtyard: boolean;
  hasPool: boolean;
  hasGarden: boolean;
  assumptions: string[];
}

const TYPOLOGY_DEFAULTS: Record<
  UniversalTypology,
  { title: string; floors: number; floorHeightM: number; widthM: number; depthM: number; primary: UniversalMaterialKey; accent: UniversalMaterialKey }
> = {
  residence: { title: "Contemporary Residence", floors: 2, floorHeightM: 3.2, widthM: 14, depthM: 12, primary: "concrete", accent: "timber" },
  office_tower: { title: "Commercial Office Tower", floors: 18, floorHeightM: 3.8, widthM: 36, depthM: 28, primary: "glass", accent: "steel" },
  school: { title: "Educational Campus", floors: 3, floorHeightM: 3.6, widthM: 42, depthM: 26, primary: "brick", accent: "concrete" },
  hospital: { title: "Healthcare Facility", floors: 5, floorHeightM: 4.0, widthM: 48, depthM: 30, primary: "concrete", accent: "glass" },
  mosque: { title: "Contemporary Mosque", floors: 1, floorHeightM: 9.0, widthM: 32, depthM: 32, primary: "marble", accent: "stone" },
  museum: { title: "Contemporary Museum", floors: 2, floorHeightM: 6.0, widthM: 46, depthM: 34, primary: "stone", accent: "glass" },
  airport: { title: "Airport Terminal", floors: 2, floorHeightM: 7.5, widthM: 84, depthM: 40, primary: "steel", accent: "glass" },
  stadium: { title: "Sports Stadium", floors: 3, floorHeightM: 6.5, widthM: 110, depthM: 88, primary: "concrete", accent: "steel" },
  hotel: { title: "Resort Hotel", floors: 7, floorHeightM: 3.4, widthM: 44, depthM: 24, primary: "stone", accent: "timber" },
  industrial: { title: "Industrial Facility", floors: 1, floorHeightM: 8.5, widthM: 58, depthM: 32, primary: "steel", accent: "concrete" },
  pavilion: { title: "Architectural Pavilion", floors: 1, floorHeightM: 5.5, widthM: 22, depthM: 16, primary: "timber", accent: "glass" },
};

function detectTypology(text: string): UniversalTypology {
  const s = text.toLowerCase();
  if (/\b(mosque|masjid|minaret|prayer hall)\b/.test(s)) return "mosque";
  if (/\b(stadium|arena|ballpark|sports complex)\b/.test(s)) return "stadium";
  if (/\b(skyscraper|high[- ]?rise|office tower|commercial tower|tower)\b/.test(s)) return "office_tower";
  if (/\b(airport|terminal|station|concourse|transit)\b/.test(s)) return "airport";
  if (/\b(museum|gallery|cultural|exhibition|library)\b/.test(s)) return "museum";
  if (/\b(hospital|clinic|healthcare|medical)\b/.test(s)) return "hospital";
  if (/\b(school|university|college|campus|classroom)\b/.test(s)) return "school";
  if (/\b(hotel|resort|hospitality)\b/.test(s)) return "hotel";
  if (/\b(factory|warehouse|industrial|plant|workshop)\b/.test(s)) return "industrial";
  if (/\b(villa|house|residence|home|apartment|housing|bungalow)\b/.test(s)) return "residence";
  return "pavilion";
}

function detectMaterials(text: string, fallback: [UniversalMaterialKey, UniversalMaterialKey]): [UniversalMaterialKey, UniversalMaterialKey] {
  const s = text.toLowerCase();
  const keys: UniversalMaterialKey[] = ["cseb", "terracotta", "marble", "timber", "brick", "stone", "glass", "steel", "concrete"];
  const found = keys.filter((k) => new RegExp(`\\b${k}\\b`).test(s));
  if (found.length >= 2) return [found[0], found[1]];
  if (found.length === 1) return [found[0], found[0] === fallback[1] ? fallback[0] : fallback[1]];
  return fallback;
}

export function parseUniversalBrief(rawBrief: string): ParsedUniversalBrief {
  const text = rawBrief.trim() || "Modern architectural pavilion";
  const typology = detectTypology(text);
  const defaults = TYPOLOGY_DEFAULTS[typology];
  const assumptions: string[] = [];

  // Parse explicit floors ("G+3", "18-storey", "12 floors", "single-storey")
  let floors = defaults.floors;
  const gPlus = text.match(/\bG\s*\+\s*(\d{1,2})\b/i);
  const numFloors = text.match(/\b(\d{1,2})\s*[- ]?(?:storey|story|storeys|stories|floor|floors|level|levels)\b/i);
  if (gPlus) {
    floors = Math.max(1, Math.min(40, Number(gPlus[1]) + 1));
  } else if (numFloors) {
    floors = Math.max(1, Math.min(40, Number(numFloors[1])));
  } else if (/\bsingle[- ]?storey\b|\bone[- ]?storey\b/i.test(text)) {
    floors = 1;
  } else if (/\btwo[- ]?storey\b/i.test(text)) {
    floors = 2;
  } else if (/\bthree[- ]?storey\b/i.test(text)) {
    floors = 3;
  } else {
    assumptions.push(`Assumed ${floors} floor(s) typical for ${typology}.`);
  }

  // Parse explicit footprint dimensions ("12m x 18m", "40 x 25 m")
  let widthM = defaults.widthM;
  let depthM = defaults.depthM;
  const dim = text.match(/\b(\d+(?:\.\d+)?)\s*m?\s*[×xX]\s*(\d+(?:\.\d+)?)\s*m\b/);
  if (dim) {
    widthM = Math.max(6, Math.min(200, Number(dim[1])));
    depthM = Math.max(6, Math.min(200, Number(dim[2])));
  } else {
    assumptions.push(`Assumed ${widthM}m × ${depthM}m primary footprint (not specified in brief).`);
  }

  const [primaryMaterial, accentMaterial] = detectMaterials(text, [defaults.primary, defaults.accent]);

  let atmosphere: UniversalAtmosphere = "dawn";
  if (/\b(night|moonlight|evening|dark|illuminated)\b/i.test(text)) atmosphere = "night";
  else if (/\b(day|noon|daylight|sunny|midday)\b/i.test(text)) atmosphere = "daylight";

  const hasCourtyard = /\b(courtyard|atrium|cloister|plaza)\b/i.test(text) || typology === "mosque" || typology === "school";
  const hasPool = /\b(pool|water|reflecting|fountain|pond)\b/i.test(text) || typology === "mosque" || typology === "museum";
  const hasGarden = /\b(garden|tree|landscape|park|green|charbagh|vegetation)\b/i.test(text) || typology === "residence" || typology === "hotel" || typology === "school";

  return {
    rawBrief: text,
    title: defaults.title,
    typology,
    floors,
    floorHeightM: defaults.floorHeightM,
    totalHeightM: Number((floors * defaults.floorHeightM).toFixed(1)),
    widthM,
    depthM,
    primaryMaterial,
    accentMaterial,
    atmosphere,
    hasCourtyard,
    hasPool,
    hasGarden,
    assumptions,
  };
}
