import { z } from "zod";
import { ARCH_SHAPES } from "./component-schema";

// The façade grammar's parameters: how a building's exterior walls are articulated: opening heads and
// surrounds, reveals, sills, glazing, base, string courses, cornice, pilasters, niches, joints, fins and spandrels.
// Bounded enums and lengths only; a deterministic builder (facade.ts) turns them into geometry. Defaults come from
// the design language; a student's or planner's explicit choice overrides them.

export const SURROUNDS = ["none", "band", "architrave", "alfiz", "hood", "aedicule", "frame", "archivolt"] as const;
export const CORNICES = ["none", "band", "corbelled", "classical", "chhajja", "parapet", "crenellated"] as const;
export const GLAZING = ["plain", "cross", "grid", "tracery", "lattice", "louvred"] as const;

export const FacadeSpec = z.object({
  /** Window head and door head shapes. */
  head: z.enum(ARCH_SHAPES), doorHead: z.enum(ARCH_SHAPES),
  surround: z.enum(SURROUNDS), doorSurround: z.enum(SURROUNDS),
  sill: z.enum(["none", "slab", "bracketed"]),
  keystone: z.boolean(), voussoirs: z.boolean(),
  /** Depth of the glass behind the outer wall face, in metres. */
  reveal: z.number().min(0).max(1.5),
  glazing: z.enum(GLAZING),
  /** Height of the projecting base course on ground-floor walls; 0 for none. */
  plinth: z.number().min(0).max(3),
  stringCourse: z.boolean(),
  cornice: z.enum(CORNICES),
  pilasters: z.enum(["none", "bays", "corners"]),
  niches: z.enum(["none", "arched", "panel"]),
  /** Ground-storey stone courses with recessed joints. */
  rustication: z.boolean(),
  /** Cladding or formwork panel module, in metres; 0 for none. */
  joints: z.number().min(0).max(6),
  /** Depth of vertical shading fins, in metres; 0 for none. */
  fins: z.number().min(0).max(1.5),
  /** Opaque spandrel panels at the floor line of glazed walls. */
  spandrels: z.boolean(),
}).partial();
export type FacadeSpec = z.infer<typeof FacadeSpec>;
export const FACADE_FIELDS = Object.keys(FacadeSpec.shape) as [keyof FacadeSpec, ...(keyof FacadeSpec)[]];
export type Facade = Required<FacadeSpec>;

const PLAIN: Facade = {
  head: "flat", doorHead: "flat", surround: "none", doorSurround: "none", sill: "none", keystone: false, voussoirs: false,
  reveal: 0.08, glazing: "plain", plinth: 0, stringCourse: false, cornice: "none", pilasters: "none", niches: "none",
  rustication: false, joints: 0, fins: 0, spandrels: false,
};

/** Functional, style-neutral detailing for source-free conceptual designs; named traditions keep their own grammar. */
export const FUNCTIONAL_FACADE: FacadeSpec = {
  surround: "frame", doorSurround: "frame", sill: "slab", reveal: 0.16, glazing: "grid", plinth: 0.32, cornice: "band",
};

const islamic = (head: Facade["head"]): Partial<Facade> => ({
  head, doorHead: head, surround: "alfiz", doorSurround: "alfiz", sill: "slab", reveal: 0.35, glazing: "lattice",
  plinth: 0.9, stringCourse: true, cornice: "chhajja", niches: "arched",
});
const classical: Partial<Facade> = {
  head: "flat", doorHead: "semicircular", surround: "architrave", doorSurround: "aedicule", sill: "bracketed", keystone: true,
  reveal: 0.22, glazing: "grid", plinth: 0.9, stringCourse: true, cornice: "classical", pilasters: "bays", rustication: true,
};

/** Façade grammar defaults per design language: what the style's walls commonly do, never added ornament for its own sake. */
const STYLE_FACADES: Record<string, Partial<Facade>> = {
  mughal: islamic("pointed"), "indo-islamic": islamic("pointed"), persian: islamic("pointed"), islamic: islamic("pointed"),
  ottoman: { ...islamic("pointed"), surround: "frame", glazing: "grid", cornice: "corbelled", voussoirs: true, niches: "none" },
  moorish: { ...islamic("horseshoe"), cornice: "crenellated" }, moroccan: { ...islamic("horseshoe"), cornice: "band" },
  rajput: { ...islamic("multifoil"), surround: "frame", sill: "bracketed", glazing: "lattice" },
  "indo-saracenic": { ...islamic("multifoil"), surround: "hood", glazing: "grid", pilasters: "corners" },
  "classical-greek": { ...classical, head: "flat", doorHead: "flat", rustication: false },
  "classical-roman": { ...classical, head: "semicircular", voussoirs: true },
  neoclassical: classical, renaissance: { ...classical, surround: "aedicule" }, baroque: { ...classical, surround: "aedicule", head: "segmental" },
  rococo: { ...classical, head: "segmental" }, colonial: { ...classical, pilasters: "corners", rustication: false, cornice: "corbelled" },
  romanesque: { head: "semicircular", doorHead: "semicircular", surround: "band", doorSurround: "archivolt", voussoirs: true, keystone: false,
    sill: "slab", reveal: 0.35, glazing: "plain", plinth: 0.7, stringCourse: true, cornice: "corbelled", pilasters: "bays" },
  gothic: { head: "lancet", doorHead: "pointed", surround: "hood", doorSurround: "archivolt", sill: "slab", reveal: 0.3, glazing: "tracery",
    plinth: 0.8, stringCourse: true, cornice: "parapet" },
  "art-nouveau": { head: "elliptical", doorHead: "elliptical", surround: "band", sill: "slab", reveal: 0.15, glazing: "grid", plinth: 0.6, stringCourse: true, cornice: "corbelled" },
  "art-deco": { head: "flat", doorHead: "flat", surround: "frame", doorSurround: "frame", sill: "slab", reveal: 0.18, glazing: "grid", plinth: 1.2,
    stringCourse: false, cornice: "corbelled", pilasters: "bays" },
  brutalism: { surround: "frame", doorSurround: "frame", reveal: 0.45, glazing: "grid", cornice: "band", joints: 1.2 },
  modernism: { reveal: 0.06, glazing: "grid", cornice: "band" }, "international-style": { reveal: 0.04, glazing: "grid", cornice: "band", spandrels: true },
  bauhaus: { reveal: 0.05, glazing: "grid", cornice: "band" }, minimalism: { reveal: 0.12 },
  "high-tech": { glazing: "grid", spandrels: true, fins: 0.3, cornice: "band" },
  contemporary: { glazing: "grid", spandrels: true, fins: 0.35, cornice: "band", surround: "frame", doorSurround: "frame", reveal: 0.2 },
  parametricism: { glazing: "grid", spandrels: true, fins: 0.5 }, futuristic: { glazing: "grid", spandrels: true, fins: 0.4 },
  tropical: { glazing: "louvred", sill: "slab", surround: "frame", reveal: 0.15, plinth: 0.45 },
  vernacular: { glazing: "cross", sill: "slab", surround: "band", reveal: 0.15, plinth: 0.4 },
  "climate-responsive": { glazing: "louvred", fins: 0.4, reveal: 0.2 }, sustainable: { glazing: "grid", fins: 0.35, spandrels: true },
  "ancient-egyptian": { surround: "frame", cornice: "corbelled", plinth: 0.8, reveal: 0.5 },
  mesopotamian: { head: "semicircular", doorHead: "semicircular", surround: "band", cornice: "crenellated", pilasters: "bays", reveal: 0.5 },
  byzantine: { head: "semicircular", doorHead: "semicircular", surround: "band", voussoirs: true, sill: "slab", reveal: 0.3, cornice: "corbelled", stringCourse: true },
};

/** The façade grammar for a design: the first style that has one, then the explicit choices. */
export function facadeFor(styles: readonly string[] = [], explicit: FacadeSpec = {}): Facade {
  const base = styles.map((id) => STYLE_FACADES[id]).find(Boolean) ?? {};
  return { ...PLAIN, ...base, ...explicit };
}
