import { Concept } from "../schema";

// Original design guidance anchored in publications about the work. The entries are references, not style presets.
export const ARCHITECTURAL_REFERENCES = [
  {
    id: "tadao-ando", term: "Tadao Ando", synonyms: ["Ando concrete architecture", "Tadao Andō"],
    definition: "Study the way bounded geometric spaces use concrete walls, controlled openings and outdoor courts to frame daylight and movement.",
    related: ["courtyard", "clerestory", "threshold"], materials: ["exposed-concrete"],
    placement: "Model the entrance turn and light slot as actual walls and openings. Review the approach and the occupied room in section.",
    sources: ["https://www.pritzkerprize.com/biography-tadao-ando"],
  },
  {
    id: "balkrishna-doshi", term: "Balkrishna Doshi", synonyms: ["B V Doshi", "Balkrishna Vithaldas Doshi"],
    definition: "Study how climate, local construction and everyday collective life inform the arrangement of housing and civic spaces.",
    related: ["courtyard", "vault", "plinth"],
    placement: "Link repeated space modules through shaded shared thresholds and courts. Show access and transitions from public to private.",
    sources: ["https://www.pritzkerprize.com/laureates/balkrishna-doshi"],
  },
  {
    id: "frei-otto", term: "Frei Otto", synonyms: ["Otto tensile architecture"],
    definition: "Study lightweight spans, cable-supported membranes and flexible gridshell systems with visible support and anchorage.",
    related: ["tensile-membrane", "gridshell", "space-frame"], materials: ["steel", "tensile-fabric"],
    placement: "Place the mast and anchor geometry before shaping a bounded membrane or lattice. Record the envelope as conceptual without form-finding analysis.",
    sources: ["https://www.pritzkerprize.com/laureates/frei-otto"],
  },
  {
    id: "glenn-murcutt", term: "Glenn Murcutt", synonyms: ["Murcutt architecture"],
    definition: "Study climate-responsive lightweight buildings through their relationship to ground, wind, sunlight, rain and operable envelopes.",
    related: ["overhang", "louvers", "cross-ventilation"], materials: ["steel", "timber"],
    placement: "Resolve a raised floor, roof edge and screened openings against the supplied site before adding secondary detail.",
    sources: ["https://www.pritzkerprize.com/node/248"],
  },
].map((entry) => Concept.parse({ ...entry, category: "architectural-reference",
  limits: "Reference for original design work. Studio does not attribute generated work to the architect or reproduce a specific building." }));
