import type { Concept, GeometryMapping } from "../schema";

const rule = (how: string): GeometryMapping => ({ kind: "composition", how });
const formMap = (form: "sweep" | "loft" | "revolve" | "extrude" | "mesh", how: string): GeometryMapping => ({ kind: "form", form, how });
const item = (category: Concept["category"]) => (
  id: string,
  term: string,
  synonyms: string[],
  definition: string,
  geometry: GeometryMapping,
  extra: Partial<Omit<Concept, "id" | "term" | "synonyms" | "category" | "definition" | "geometry">> = {},
): Concept => ({ id, term, synonyms, category, definition, geometry, ...extra });

const typology = item("typology");
const element = item("element");
const principle = (
  id: string,
  term: string,
  synonyms: string[],
  definition: string,
  how: string,
): Concept => ({ id, term, synonyms, category: "principle", definition, geometry: rule(how) });
const modern = item("contemporary");

/**
 * Composable architectural knowledge covering large-span/public typologies, structural systems,
 * climate-responsive passive design, daylighting, acoustics, circulation, accessibility, interiors,
 * and landscape architecture. Never hardcodes a single building template.
 */
export const SYSTEM_CONCEPTS: Concept[] = [
  // ---------------------------------------------------------------- typologies
  typology("airport-terminal", "Airport terminal", ["terminal building", "aviation terminal", "departure hall", "concourse terminal"],
    "A transport facility organising landside drop-off, check-in/security processing, airside departure concourses, and boarding piers under a legible long-span roof.",
    rule("Separate landside check-in hall from airside pier/gate wings via a central processing zone; span the main hall with branching columns or long-span truss assemblies and continuous clerestory daylighting."),
    { relations: { contains: ["concourse", "truss", "clerestory", "vertical-core"] }, check: "Verify clear axial flow from entry to concourse and unobstructed gate pier circulation.", limits: "Aviation security, baggage-handling and life-safety codes are jurisdiction-dependent and not certified here." }),
  typology("railway-station", "Railway station", ["train station", "rail terminal", "transit station", "train shed"],
    "A transit building uniting a civic concourse hall with sheltered linear platforms spanned by an arched or vaulted train shed.",
    rule("Pair a civic headhouse/concourse mass with parallel platform canopies or a wide vaulted train shed built via arched custom-section sweeps or pathArray trusses along the track axis."),
    { relations: { contains: ["concourse", "barrel-vault", "truss", "skybridge"] }, check: "Check platform clearances, over-track footbridge/underpass links, and daylight penetration." }),
  typology("hospital", "Hospital", ["medical centre", "clinic complex", "healthcare building", "ward block"],
    "A complex healthcare facility separating public/outpatient arrival, diagnostic podium, inpatient ward wings with daylight courts, and vertical service cores.",
    rule("Place wide diagnostic/emergency podium levels below narrower ward wings arranged around landscaped light courts (`subtract: true`) so patient rooms receive daylight; anchor with distinct public and clinical vertical cores."),
    { relations: { contains: ["podium", "courtyard", "vertical-core", "functional-zoning"] }, check: "Check daylight court widths against wall height, ambulance canopy clearance, and separated service/public entries.", limits: "Clinical infection control, medical gases and healthcare codes vary by jurisdiction and are not certified." }),
  typology("shopping-mall", "Shopping mall", ["retail galleria", "shopping centre", "atrium mall", "commercial galleria"],
    "A multi-level commercial complex organised around top-lit galleria spines and central multi-storey atria linked by escalators and bridges.",
    rule("Stack multi-storey retail plates around continuous slab voids (`voids` / subtracted atrium masses), link opposing galleries with `bridge` sweeps, and top with a glazed gridshell or barrel skylight."),
    { relations: { contains: ["atrium", "concourse", "skybridge", "gridshell"] }, check: "Ensure upper-level balconies and bridges align with atrium voids and stair/escalator arrivals." }),
  typology("exhibition-pavilion", "Exhibition pavilion", ["expo pavilion", "display pavilion", "open pavilion"],
    "An expressive, often experimental building designed for temporary or permanent display, foregrounding structure, daylight, and fluid indoor-outdoor movement.",
    rule("Compose an unobstructed display volume using a thin shell, hypar mesh, or branching canopy program with perimeter glazing and shaded external terraces."),
    { relations: { contains: ["shell-structure", "cantilever", "landscaped-plaza"] } }),
  typology("observation-tower", "Observation tower", ["viewing tower", "lookout tower", "spire tower"],
    "A tall vertical landmark rising from a public plinth to an elevated viewing deck, expressing lateral stability via an exoskeleton, diagrid, or core.",
    rule("Combine a grounded public base/plinth, a central circulation core (lift + stair), a tapered/twisted structural shaft or exoskeleton via `programs`, and a wider glazed observation deck at the summit."),
    { relations: { contains: ["exoskeleton", "diagrid", "vertical-core", "plinth"] } }),
  typology("mixed-use-complex", "Mixed-use complex", ["mixed use", "hybrid building", "podium tower"],
    "A multi-programme development integrating retail/civic podiums, public plazas, and distinct office or residential upper volumes.",
    rule("Articulate the ground/podium levels for public porosity and distinct entries, set upper residential/office volumes back on landscaped roof terraces, and provide separate vertical cores per use."),
    { relations: { contains: ["podium", "setback", "vertical-core", "landscaped-plaza"] } }),
  typology("underground-space", "Underground space", ["subterranean", "underground hall", "sunken building", "buried", "earth-sheltered"],
    "Architecture excavated below grade, lit by sunken courtyards, light wells, or sculptural surface entrance pavilions.",
    rule("Place subterranean storeys or forms using negative `offset` / excavated courtyard walls below a surface datum, linked upward via a prominent entrance pavilion, stair void, and top-lit skylight."),
    { relations: { contains: ["atrium", "courtyard"] }, check: "Check ramp/stair descent path from grade and daylight entry into lower levels." }),

  // ---------------------------------------------------------------- structural & assembly systems
  element("truss", "Structural truss", ["roof truss", "steel truss", "warren truss", "pratt truss", "truss girder"],
    "A triangulated framework of chords and web members spanning large clear distances efficiently in bending.",
    formMap("sweep", "Define a reusable truss assembly in `programs.definitions` using 3D `sweep` chords (`elevations`) and diagonals, then repeat along the span with `linear`, `radial`, or `pathArray` (`instanced: true`)."),
    { relations: { partOf: ["airport-terminal", "railway-station"] }, check: "Confirm truss depth is proportioned to span (typically span/12 to span/20) and bears on columns or walls." }),
  element("skybridge", "Skybridge", ["pedestrian bridge", "link bridge", "elevated walkway", "atrium bridge"],
    "An enclosed or open elevated bridge connecting separated building wings or spanning across an atrium.",
    formMap("sweep", "Use a `bridge`-role sweep or boxed loft between wings at an upper storey datum, optionally glazed with side rails."),
    { relations: { partOf: ["shopping-mall", "railway-station"] }, check: "Ensure both ends meet occupied floor plates or openings at the same storey elevation." }),
  modern("branching-canopy", "Branching canopy", ["tree column", "dendritic column", "branching roof", "canopy tree"],
    "A structural support system where angled struts radiate upward from column trunks to carry a wide roof canopy.",
    formMap("sweep", "Define a single column-and-branch module in `programs.definitions` with 3D `sweep` arms (`elevations`) and radial/nested instances, then array across the hall."),
    { relations: { partOf: ["airport-terminal"] } }),
  modern("cable-net", "Suspended roof / cable net", ["cable roof", "suspended canopy", "tension roof", "catenary roof"],
    "A long-span roof hung in tension from perimeter masts, compression rings, or arches.",
    formMap("mesh", "Model a doubly curved catenary/saddle membrane via `mesh` or smooth `loft` (`thickness`, `openEnds: true`) suspended between expressed perimeter masts/rings."),
    { limits: "Pre-stress equilibrium and cable sizing require specialist structural engineering." }),
  element("vertical-core", "Vertical core", ["elevator core", "lift core", "stair core", "service core"],
    "A consolidated shaft grouping stairs, lifts, and risers to stabilise tall or multi-storey buildings and organise circulation.",
    formMap("extrude", "Model as continuous aligned slab `voids` across all storeys paired with enclosing core walls or an `extrude` (`role: core`, `thickness`) shaft and `stairs`.")),
  element("mezzanine", "Mezzanine", ["intermediate floor", "gallery deck", "balcony tier"],
    "An intermediate partial floor overlooking a taller double-height space below.",
    formMap("extrude", "Place an upper-level floor plate covering part of the ground footprint with a `rail` sweep along the open edge and a stair connecting from below.")),

  // ---------------------------------------------------------------- climate, daylight, acoustics, circulation, landscape
  principle("daylighting", "Daylighting", ["natural light", "top lighting", "skylight", "sawtooth roof", "light well"],
    "Designing openings, clerestories, skylights, and court proportions to bring usable natural light deep into occupied spaces while controlling glare.",
    "Maintain court/light-well width ≥ 0.5× surrounding height, place clerestories or glazed atrium roofs over deep floor plates, and add shading fins on sun-facing glazing."),
  principle("cross-ventilation", "Cross-ventilation", ["natural ventilation", "passive cooling", "breezeway"],
    "Aligning openings on opposing or adjacent façades and keeping floor plates narrow enough for prevailing breezes to flush heat.",
    "Place operable windows/louvres on opposite walls or around narrow courtyard wings (typically ≤ 14 m wing depth for natural cross-flow)."),
  principle("stack-ventilation", "Stack ventilation", ["thermal chimney", "solar chimney", "buoyancy ventilation"],
    "Using height difference between low air inlets and high clerestory/lantern outlets to exhaust warm air passively.",
    "Include a high-level lantern, clerestory monitor, or atrium exhaust above occupied halls."),
  principle("solar-orientation", "Solar orientation & shading", ["sun control", "passive solar", "shading", "climate-responsive"],
    "Tailoring glazing ratios, deep overhangs, chhajjas, and brise-soleil orientation to mitigate solar heat gain.",
    "Pair large glazed walls in warm climates with deep overhangs, pergolas, brise-soleil sweeps, or jaali screens."),
  principle("functional-zoning", "Functional zoning", ["spatial zoning", "public private separation", "service separation", "circulation zoning"],
    "Grouping spaces by acoustic, security, public-access, and service needs so conflicting flows do not cross.",
    "Separate public concourses/foyers from quiet/back-of-house or clinical zones with dedicated entries and clear transitional thresholds."),
  principle("universal-access", "Universal accessibility", ["accessibility", "accessible route", "step-free access", "wheelchair ramp"],
    "Providing step-free routes, ramps, lifts, and adequate corridor/door clearances so all users navigate independently.",
    "Ensure ground entrances with `entrySteps` pair with an accessible ramp/level route, keep door approaches clear of columns, and include lift cores in multi-storey buildings. Compliance standards depend on local jurisdiction."),
  element("acoustic-baffle", "Acoustic baffle / canopy", ["acoustic cloud", "sound reflector", "acoustic panel", "baffle ceiling"],
    "Suspended or wall-mounted angled panels shaped to diffuse or reflect sound uniformly across an auditorium or concourse.",
    formMap("extrude", "Array thin angled `extrude` or `sweep` blades beneath the hall ceiling via `programs` (`linear` or `pathArray`, `instanced: true`)."),
    { relations: { partOf: ["cinema-auditorium", "performing-arts-theatre"] }, limits: "Reverberation time (RT60) and acoustic isolation require specialist acoustic analysis." }),
  element("ceiling-baffle-grid", "Ceiling baffle system", ["slatted ceiling", "ceiling fins", "coffered ceiling"],
    "A rhythmic overhead grid of linear slats, coffers, or beams integrating lighting and acoustic absorption.",
    formMap("extrude", "Create a single baffle profile in `programs.definitions` and repeat across the hall ceiling with `linear` or `surfaceArray` (`instanced: true`).")),
  element("landscaped-plaza", "Landscaped plaza", ["civic plaza", "forecourt", "terraced landscape", "courtyard garden", "paving terrace"],
    "Designed exterior ground planes—steps, terraces, planters, shading pergolas, and water basins—that anchor the building in its site.",
    formMap("extrude", "Compose stepped site `plinth`s, low planter/retaining `extrude` edges (`role: landscape`), and shading `pergolas` framing the main approach.")),
];
