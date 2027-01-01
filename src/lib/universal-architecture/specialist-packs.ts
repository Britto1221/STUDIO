import { IFA_SIX_CATEGORIES } from "@/lib/competition/brief-analyzer";
import type { ProjectSpecification, SpecialistCapabilityPack } from "./types";

export const SPECIALIST_CAPABILITY_PACKS: SpecialistCapabilityPack[] = [
  {
    id: "competition-ifa-2027",
    name: "IFA Compact Living 2027 Competition Pack",
    description: "Optional competition profile for IFA Compact Living 2027 (28 m², 4 JPEG boards, 6 categories A–F).",
    matches: (text) => /\b(ifa|compact\s+living\s+2027|international\s+forum\s+for\s+architecture)\b/i.test(text),
    domainTerminology: ["28 m² compact living", "blind jury anonymity", "AI tool disclosure", "disassembly"],
    typicalSpaces: [
      { id: "sp-live", name: "Living & Transformable Work Zone", zone: "living", targetAreaSqM: 12.2, privacy: "semi-private", daylightRequired: true },
      { id: "sp-kit", name: "Galley Kitchen & Utility Spine", zone: "service", targetAreaSqM: 2.7, privacy: "service" },
      { id: "sp-bath", name: "Compact Wet Core", zone: "service", targetAreaSqM: 2.2, privacy: "private" },
      { id: "sp-sleep", name: "Sleeping Alcove / Loft", zone: "sleeping", targetAreaSqM: 4.0, privacy: "private", daylightRequired: true },
    ],
    applicableStandards: ["IFA 2027 Brief: <= 4 JPEG boards, <= 10 MB each, English, static imagery, anonymity + AI disclosure"],
    evaluationCriteria: IFA_SIX_CATEGORIES.map((c) => ({
      id: c.id,
      title: `${c.code}. ${c.title}`,
      description: c.considerations.join("; "),
    })),
    defaultDrawings: ["perspective", "site-plan", "floor-plan", "section", "elevation", "roof-plan", "detail", "diagram"],
    presentationOverride: {
      purpose: "competition-boards",
      sheetCount: 4,
      format: "jpeg",
      orientation: "landscape",
      maxFileSizeMb: 10,
      language: "English",
      anonymityRequired: true,
      aiDisclosureRequired: true,
      staticImageryOnly: true,
    },
  },
  {
    id: "residential",
    name: "Residential Architecture Pack",
    description: "Single-family, compact, and multi-storey residential spatial relationships and daylighting.",
    matches: (text) => /\b(villa|house|home|residence|residential|apartment|housing|tiny\s*home|loft|dwelling|bedroom)\b/i.test(text),
    domainTerminology: ["habitable room", "daylight factor", "cross-ventilation", "private/public threshold"],
    typicalSpaces: [
      { id: "res-living", name: "Living & Dining", zone: "social", targetAreaSqM: 28, privacy: "semi-private", daylightRequired: true },
      { id: "res-kitchen", name: "Kitchen", zone: "service", targetAreaSqM: 10, privacy: "service", adjacentTo: ["res-living"] },
      { id: "res-bed", name: "Primary Bedroom", zone: "private", targetAreaSqM: 16, privacy: "private", daylightRequired: true },
      { id: "res-bath", name: "Bathroom", zone: "service", targetAreaSqM: 5, privacy: "private" },
    ],
    applicableStandards: ["Local municipal residential egress, daylighting, and habitable room minimums"],
    evaluationCriteria: [
      { id: "spatial-functionality", title: "Spatial Functionality & Livability", description: "Room proportions, privacy zoning, and circulation efficiency" },
      { id: "environmental-performance", title: "Daylight, Ventilation & Climate Logic", description: "Orientation, shading, and passive ventilation" },
      { id: "technical-feasibility", title: "Structural & Envelope Feasibility", description: "Coherent structural grid, roof drainage, and envelope" },
    ],
    defaultDrawings: ["perspective", "site-plan", "floor-plan", "section", "elevation"],
  },
  {
    id: "educational",
    name: "Educational Architecture Pack",
    description: "Schools, classrooms, shared learning commons, acoustics, and safe circulation.",
    matches: (text) => /\b(school|classroom|campus|kindergarten|university|academy|library|educational)\b/i.test(text),
    domainTerminology: ["learning cluster", "acoustic separation", "assembly hall", "safe drop-off"],
    typicalSpaces: [
      { id: "edu-class", name: "Classrooms", zone: "learning", targetAreaSqM: 180, privacy: "semi-private", daylightRequired: true },
      { id: "edu-commons", name: "Shared Learning Commons", zone: "social", targetAreaSqM: 90, privacy: "public", daylightRequired: true },
      { id: "edu-admin", name: "Administration & Staff", zone: "admin", targetAreaSqM: 45, privacy: "semi-private" },
      { id: "edu-san", name: "Sanitation & Circulation", zone: "service", targetAreaSqM: 40, privacy: "service" },
    ],
    applicableStandards: ["Accessible egress corridors, classroom daylighting, acoustic separation"],
    evaluationCriteria: [
      { id: "learning-zoning", title: "Learning Zoning & Circulation Safety", description: "Clear separation of public drop-off, classrooms, and shared commons" },
      { id: "daylight-acoustics", title: "Daylight & Acoustic Comfort", description: "Natural light in classrooms and noise buffering" },
      { id: "accessibility-egress", title: "Accessibility & Egress", description: "Barrier-free circulation and dual egress" },
    ],
    defaultDrawings: ["site-plan", "floor-plan", "section", "elevation", "diagram", "perspective"],
  },
  {
    id: "healthcare",
    name: "Healthcare Architecture Pack",
    description: "Clinics, hospitals, clean/dirty separation, triage, and clinical workflow zoning.",
    matches: (text) => /\b(hospital|clinic|healthcare|medical|ward|triage|operating|diagnostic|pharmacy)\b/i.test(text),
    domainTerminology: ["clean/dirty separation", "triage", "patient privacy", "infection control", "service core"],
    typicalSpaces: [
      { id: "hc-triage", name: "Reception & Triage", zone: "public", targetAreaSqM: 60, privacy: "public", daylightRequired: true },
      { id: "hc-consult", name: "Consultation & Treatment", zone: "clinical", targetAreaSqM: 140, privacy: "clinical", adjacentTo: ["hc-triage"] },
      { id: "hc-support", name: "Clean Utility & Sterile Support", zone: "support", targetAreaSqM: 50, privacy: "service", adjacentTo: ["hc-consult"] },
      { id: "hc-staff", name: "Staff & Service Core", zone: "service", targetAreaSqM: 40, privacy: "service" },
    ],
    applicableStandards: ["Clinical infection-control zoning, accessible corridor widths (>= 2.4 m stretcher), emergency power/MEP"],
    evaluationCriteria: [
      { id: "clinical-workflow", title: "Clinical Workflow & Clean/Dirty Separation", description: "Non-crossing patient, staff, and sterile/waste paths" },
      { id: "accessibility-safety", title: "Accessibility & Life Safety", description: "Stretcher turning radii and barrier-free access" },
      { id: "technical-mep", title: "Technical & MEP Feasibility", description: "Service risers, ventilation, and structural grid" },
    ],
    defaultDrawings: ["site-plan", "floor-plan", "section", "diagram", "schedule"],
  },
  {
    id: "commercial",
    name: "Commercial & Workplace Pack",
    description: "Offices, retail, co-working, flexible floorplates, and vertical cores.",
    matches: (text) => /\b(office|commercial|workplace|coworking|retail|tower|headquarters|showroom)\b/i.test(text),
    domainTerminology: ["net-to-gross efficiency", "structural bay", "daylight depth", "service core"],
    typicalSpaces: [
      { id: "com-work", name: "Flexible Workspace Floorplate", zone: "workplace", targetAreaSqM: 220, privacy: "semi-private", daylightRequired: true },
      { id: "com-meet", name: "Meeting & Collaboration Suites", zone: "collaboration", targetAreaSqM: 65, privacy: "semi-private" },
      { id: "com-lobby", name: "Public Lobby & Reception", zone: "public", targetAreaSqM: 55, privacy: "public", daylightRequired: true },
      { id: "com-core", name: "Vertical Core & MEP", zone: "service", targetAreaSqM: 45, privacy: "service" },
    ],
    applicableStandards: ["Net-to-gross efficiency, fire-egress travel distance, universal accessibility"],
    evaluationCriteria: [
      { id: "floorplate-efficiency", title: "Floorplate & Core Efficiency", description: "Flexible structural bays and net-to-gross ratio" },
      { id: "facade-daylight", title: "Envelope, Daylight & Solar Control", description: "Glazing ratio and glare/solar shading" },
      { id: "urban-ground-plane", title: "Street Activation", description: "Ground-floor public interface" },
    ],
    defaultDrawings: ["site-plan", "floor-plan", "section", "elevation", "perspective"],
  },
  {
    id: "cultural-heritage",
    name: "Cultural, Religious & Heritage Pack",
    description: "Temples, museums, cultural centers, ritual sequences, and heritage conservation.",
    matches: (text) => /\b(temple|mosque|church|museum|gallery|cultural|heritage|monument|taj|brihadeeswarar|meenakshi|shrine|pavilion|sanctum)\b/i.test(text),
    domainTerminology: ["axial procession", "threshold", "sanctum/gathering", "provenance", "conservation"],
    typicalSpaces: [
      { id: "cul-gather", name: "Primary Gathering / Ritual Hall", zone: "ceremonial", targetAreaSqM: 160, privacy: "public", daylightRequired: true },
      { id: "cul-thresh", name: "Threshold Forecourt / Ambulatory", zone: "transition", targetAreaSqM: 70, privacy: "public" },
      { id: "cul-support", name: "Archive / Preparation & Service", zone: "service", targetAreaSqM: 40, privacy: "service" },
    ],
    applicableStandards: ["Heritage authenticity/provenance, universal access, crowd egress"],
    evaluationCriteria: [
      { id: "spatial-sequence", title: "Spatial Sequence & Threshold", description: "Processional clarity, proportions, and acoustic/light atmosphere" },
      { id: "contextual-authenticity", title: "Contextual & Heritage Integrity", description: "Respect for precedent, materials, and urban/landscape setting" },
    ],
    defaultDrawings: ["site-plan", "floor-plan", "section", "elevation", "perspective", "axonometric"],
  },
  {
    id: "interior",
    name: "Interior Architecture Pack",
    description: "Interior fit-outs, renovations, millwork, lighting, and material palettes.",
    matches: (text) => /\b(interior|renovation|fit-?out|remodel|loft\s+conversion|apartment\s+renovation|millwork|joinery)\b/i.test(text),
    domainTerminology: ["spatial partition", "millwork", "task/ambient lighting", "acoustic treatment"],
    typicalSpaces: [
      { id: "int-main", name: "Primary Living / Feature Zone", zone: "primary", targetAreaSqM: 35, privacy: "semi-private", daylightRequired: true },
      { id: "int-joinery", name: "Built-In Storage & Utility Wall", zone: "service", targetAreaSqM: 8, privacy: "service" },
      { id: "int-wet", name: "Renovated Wet Zone", zone: "service", targetAreaSqM: 6, privacy: "private" },
    ],
    applicableStandards: ["Existing structural wall preservation, wet-stack alignment, indoor air quality"],
    evaluationCriteria: [
      { id: "spatial-flow", title: "Spatial Flow & Clearances", description: "Furniture clearances, sightlines, and partition logic" },
      { id: "material-lighting", title: "Material Palette & Lighting", description: "Finish durability, acoustic comfort, and daylight distribution" },
    ],
    defaultDrawings: ["interior", "floor-plan", "section", "detail", "schedule"],
  },
  {
    id: "landscape-urban",
    name: "Landscape & Urban Design Pack",
    description: "Public plazas, parks, streetscapes, mixed-use masterplans, and ecology.",
    matches: (text) => /\b(landscape|park|plaza|public\s+realm|urban|masterplan|mixed-use|streetscape|courtyard|waterfront|transit)\b/i.test(text),
    domainTerminology: ["public realm", "permeability", "bioswale", "microclimate", "mixed-use podium"],
    typicalSpaces: [
      { id: "urb-plaza", name: "Public Plaza & Pedestrian Spine", zone: "public-realm", targetAreaSqM: 600, privacy: "public", daylightRequired: true },
      { id: "urb-green", name: "Biodiversity & Stormwater Park", zone: "ecology", targetAreaSqM: 450, privacy: "public", daylightRequired: true },
      { id: "urb-built", name: "Mixed-Use Active Frontage", zone: "built", targetAreaSqM: 500, privacy: "semi-private" },
    ],
    applicableStandards: ["Pedestrian accessibility, stormwater retention, heat-island mitigation, transit connectivity"],
    evaluationCriteria: [
      { id: "public-realm", title: "Public Realm & Connectivity", description: "Pedestrian continuity, active edges, and microclimate comfort" },
      { id: "ecological-resilience", title: "Ecological & Stormwater Resilience", description: "Permeable surfaces, canopy cover, and biodiversity" },
    ],
    defaultDrawings: ["urban", "landscape", "site-plan", "section", "diagram", "perspective"],
  },
  {
    id: "furniture-product",
    name: "Furniture & Product Design Pack",
    description: "Chairs, tables, modular joinery, lighting fixtures, and industrial objects.",
    matches: (text) => /\b(chair|armchair|table|desk|sofa|lamp|furniture|product\s+design|stool|bench|cabinet)\b/i.test(text),
    domainTerminology: ["ergonomics", "joinery", "load path", "upholstery", "knock-down assembly"],
    typicalSpaces: [
      { id: "obj-envelope", name: "Ergonomic Functional Envelope", zone: "object", targetAreaSqM: 0.8, privacy: "public" },
    ],
    applicableStandards: ["Anthropometric seat/work heights, stability, replaceable wear components"],
    evaluationCriteria: [
      { id: "ergonomics-proportion", title: "Ergonomics & Proportion", description: "Human-scale comfort, clearances, and visual balance" },
      { id: "joinery-materials", title: "Joinery & Material Craft", description: "Structural connections, finish durability, and repairability" },
    ],
    defaultDrawings: ["perspective", "elevation", "section", "detail", "exploded-view"],
    presentationOverride: {
      purpose: "concept-deck",
      sheetCount: 2,
      format: "png",
      orientation: "landscape",
      anonymityRequired: false,
      aiDisclosureRequired: false,
    },
  },
];

export const GENERAL_HYBRID_FALLBACK_PACK: SpecialistCapabilityPack = {
  id: "general-hybrid",
  name: "General & Hybrid Spatial Intelligence Pack",
  description: "Fallback capability for unfamiliar, multi-domain, or hybrid architectural/3D projects.",
  matches: () => true,
  domainTerminology: ["programmatic zoning", "circulation", "structural logic", "contextual fit"],
  typicalSpaces: [
    { id: "gen-primary", name: "Primary Functional Zone", zone: "primary", targetAreaSqM: 50, privacy: "semi-private", daylightRequired: true },
    { id: "gen-support", name: "Support & Service Zone", zone: "service", targetAreaSqM: 15, privacy: "service" },
  ],
  applicableStandards: ["General spatial clearance, structural stability, and user-supplied constraints"],
  evaluationCriteria: [
    { id: "program-alignment", title: "Alignment with Stated Requirements", description: "Coverage of explicit user brief and constraints" },
    { id: "spatial-coherence", title: "Spatial & Geometric Coherence", description: "Clear zoning, access, and structural/material logic" },
  ],
  defaultDrawings: ["perspective", "floor-plan", "section", "elevation"],
};

export function resolveSpecialistPacks(
  rawText: string,
  specHint?: Partial<ProjectSpecification>,
): SpecialistCapabilityPack[] {
  const matched = SPECIALIST_CAPABILITY_PACKS.filter((p) => p.matches(rawText, specHint));
  return matched.length > 0 ? matched : [GENERAL_HYBRID_FALLBACK_PACK];
}
