import type { Concept } from "../schema";

// Studio-authored conceptual guidance. These are design checks, not jurisdictional rules or certifications.
export const DESIGN_PRACTICE: Concept[] = [
  {
    id: "public-library", term: "Public library", synonyms: ["library", "library building", "reading library", "community library"], category: "typology",
    definition: "A building that supports reading, access to collections, staff work and community activity.",
    geometry: { kind: "composition", how: "Stage entry, reading, collections, staff and service areas as spaces with circulation links; place furniture and equipment in the model without blocking doors or routes." },
    check: "Trace the public route from entrance to reading areas and check staff and collection access separately.",
    limits: "The required spaces, storage, environmental controls and accessible clearances depend on the brief and applicable local requirements.",
  },
  {
    id: "human-clearance", term: "Human clearance", synonyms: ["anthropometry", "body clearance", "furniture clearance", "turning space"], category: "principle",
    definition: "Space needed for people to approach, use and move around architectural elements and equipment.",
    geometry: { kind: "composition", how: "Place furniture and equipment at the requested dimensions, retain clear approach areas, and check the route between door openings and occupied spaces." },
    check: "Review clear approaches and turning locations against the actual brief and applicable local requirements.",
    limits: "Body dimensions and accessibility requirements vary by users and jurisdiction; no compliance is established by this conceptual check.",
    sources: ["https://www.access-board.gov/ada/"],
  },
  {
    id: "acoustic-separation", term: "Acoustic separation", synonyms: ["noise isolation", "acoustic buffer", "sound isolation", "quiet rooms"], category: "principle",
    definition: "Spatial and construction separation between noise sources and spaces that need quieter conditions.",
    geometry: { kind: "composition", how: "Place a buffer or vestibule between incompatible spaces, enclose rooms with walls and openings, and avoid routing noisy circulation through quiet rooms." },
    check: "Inspect adjacency, intervening partitions and openings between the noisy and quiet spaces.",
    limits: "Geometry alone does not establish sound isolation, reverberation performance or regulatory compliance.",
    sources: ["https://legacy.wbdg.org/space-types/auditorium"],
  },
  {
    id: "equipment-access", term: "Equipment access", synonyms: ["maintenance clearance", "equipment maintenance", "service access", "plant access"], category: "principle",
    definition: "A planned route and working area for installing, maintaining and replacing building equipment.",
    geometry: { kind: "composition", how: "Represent the equipment and its access route as separate spaces or fixtures, with door openings and an unobstructed approach from the service circulation." },
    check: "Inspect whether the equipment can be approached and removed through the modelled openings.",
    limits: "Clearance depends on the specified equipment, safe-work requirements and local rules; do not assume a generic value.",
  },
  {
    id: "circulation-continuity", term: "Circulation continuity", synonyms: ["continuous route", "connected route", "accessible path", "arrival sequence"], category: "principle",
    definition: "A usable sequence of connected paths and openings from an entrance to intended destinations.",
    geometry: { kind: "composition", how: "Stage the route and room adjacencies in the spatial program, then connect them with openings, circulation areas and vertical elements in the construction plan." },
    check: "Trace each intended route through doors and between levels; report unmodelled or obstructed connections.",
    limits: "A geometric route check is not an evacuation, fire-safety or accessibility certification.",
    sources: ["https://www.access-board.gov/ada/"],
  },
  {
    id: "drawing-annotation", term: "Drawing annotation", synonyms: ["drawing scale", "dimension annotation", "drawing title block", "sheet scale"], category: "principle",
    definition: "Labels, dimensions, scale and other notes that explain the contents and limits of an architectural drawing.",
    geometry: { kind: "composition", how: "Place drawing views and confirmed labels in the presentation sheet; keep scale and dimensions editable and omit values not established by the model or brief." },
    check: "Compare each displayed dimension and scale with its source and identify conceptual or unverified drawings.",
    limits: "A presentation sheet does not replace checked construction documents.",
  },
];
