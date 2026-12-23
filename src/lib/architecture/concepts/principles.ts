import type { Concept, GeometryMapping } from "../schema";
import type { Composition } from "../compositions";

// Design principles, form-making strategies and building typologies. Principles carry how Studio applies them
// when it completes a design; they are read from the user's drawing first, never imposed on it.

const rule = (how: string, composition?: Composition): GeometryMapping => ({ kind: "composition", ...(composition ? { composition } : {}), how });
const principle = (id: string, term: string, synonyms: string[], definition: string, how: string, composition?: Composition): Concept =>
  ({ id, term, synonyms, category: "principle", definition, geometry: rule(how, composition) });

export const PRINCIPLES: Concept[] = [
  { ...principle("architectural-tectonics", "Tectonics", ["tectonic architecture", "poetics of construction", "expressed construction"],
    "Architectural expression shaped by how materials are assembled, joined and supported.",
    "Align roof and facade bays with the chosen structural supports. Model exposed junctions and keep cladding separate from its supporting frame."),
    sources: ["https://mitpress.mit.edu/9780262561495/studies-in-tectonic-culture/"], related: ["rhythm", "datum", "solid-and-void"] },
  { ...principle("stereotomic-construction", "Stereotomic construction", ["stereotomic architecture", "stereotomy", "stereotomic base", "massive earthwork"],
    "An architectural reading of massive, continuous construction closely tied to the ground.",
    "Express a solid base with native occupied mass and subtract openings or courtyards where needed. Articulate the junction with a lightweight upper frame rather than adding imitation masonry trim."),
    sources: ["https://www.arch.columbia.edu/books/reader/221-modeling-history"], related: ["architectural-tectonics", "solid-and-void", "threshold"] },
  { ...principle("critical-regionalism", "Critical regionalism", ["critical regionalist", "architecture of place", "regional modernism"],
    "A design approach that interprets local climate, construction, landscape and culture through contemporary architecture.",
    "Choose the massing and arrival sequence from actual site conditions. Change roof eaves, screen depth and material transitions by exposure and construction context."),
    sources: ["https://www.arch.columbia.edu/books/reader/221-modeling-history"], related: ["threshold", "courtyard", "architectural-tectonics"] },
  { ...principle("compression-and-release", "Compression and release", ["spatial compression", "compressed threshold", "low entry and tall hall"],
    "A sequence in which a constrained threshold opens into a larger or taller space.",
    "Coordinate a relatively low covered entry or narrower bay with a taller destination volume or courtyard. Preserve clear circulation and show both in section."),
    sources: ["https://franklloydwright.org/seven-hidden-gems-frank-lloyd-wrights-usonian-period/"], related: ["threshold", "proportion", "axis"] },
  { ...principle("architectural-biomimicry", "Biomimicry", ["biomimetic architecture", "bio-inspired envelope", "nature-inspired environmental design"],
    "Using an observed function or process in nature as a design analogy for a building system.",
    "Name the intended environmental function and map it to parameters such as screen openness, shading depth or vent position. Use measured evidence for performance claims."),
    sources: ["https://www.mdpi.com/2313-7673/8/1/107"], related: ["modular-system", "freeform-shell"] },
  principle("axis", "Axis", ["central axis", "main axis", "axial line", "processional axis"], "A line, real or implied, that organises elements along it and about which they may be arranged.",
    "If the drawn façade has a central axis (portal, dome or tower on the centre line), continue it through the depth of the plan: the main mass, dome and rear elevation stay centred on it.", "axial-symmetric"),
  principle("datum", "Datum", ["reference line", "common line", "datum line"], "A line, plane or volume that gathers diverse elements into order by their common relationship to it.",
    "Keep shared heights continuous around the building: cornice, parapet, sill and string-course levels drawn on one elevation run round all developed elevations."),
  principle("rhythm", "Rhythm", ["cadence", "beat", "bay rhythm", "pattern of bays"], "Regular or patterned recurrence of elements and intervals that the eye follows across a façade.",
    "Measure the drawn bay spacing and opening sizes and continue the same bay module along developed walls, centring the bays on each wall."),
  principle("repetition", "Repetition", ["repeated elements", "module repeated"], "The recurrence of identical or similar elements, building unity and pattern.",
    "Repeat drawn elements (arches, windows, fins, chhatris) at the same module; repeat symmetric elements by mirror or radial copies rather than redrawing them."),
  principle("hierarchy", "Hierarchy", ["importance", "dominance", "primary and secondary"], "The articulation of an element's importance by size, shape or placement relative to others.",
    "Keep the most important element (dome, portal, tower) the largest and most central; developed sides should be subordinate to the principal façade unless the design is equal on all sides."),
  principle("balance", "Balance", ["visual balance", "equilibrium"], "A state in which elements of different visual weight are arranged to feel stable, symmetrically or not.",
    "Where the design is asymmetric, balance a large mass with several smaller ones or a tower against a long low wing rather than forcing symmetry."),
  principle("proportion", "Proportion", ["ratio", "proportions", "harmonic proportion", "golden ratio"], "The relation of parts to one another and to the whole, often by ratio.",
    "Use drawn or confirmed dimensions where available; label inferred depth, opening heights and dome proportions as assumptions for review."),
  principle("scale", "Scale", ["human scale", "monumental scale", "size relationship"], "The size of a building or element relative to the human body and to its surroundings.",
    "Hold storey heights and door sizes to human scale; monumental elements may be larger, but stairs, doors and parapets stay at human dimensions."),
  {
    id: "threshold", term: "Threshold", synonyms: ["architectural threshold", "spatial threshold", "entry threshold", "threshold space"],
    category: "principle", definition: "A transition between spaces, often marked by a change in enclosure, level, light, material or direction.",
    geometry: { kind: "native", element: "opening", how: "Create an opening in its host wall and compose the approach, door or portal and receiving space around it. Keep the route continuous across both sides." },
    related: ["axis", "spatial-continuity", "courtyard"],
  },
  principle("unity", "Unity", ["coherence", "consistency", "one language"], "The quality of all parts belonging to one whole.",
    "Use the same architectural language, materials and details on developed sides as on the drawn ones; avoid introducing foreign elements."),
  principle("harmony", "Harmony", ["agreement", "fit"], "Pleasing agreement of parts in a composition.", "Choose developed forms that share the drawn ones' shapes: the same arch type, dome profile and mouldings."),
  principle("contrast", "Contrast", ["opposition", "juxtaposition"], "Deliberate difference — light and heavy, solid and glazed, curved and straight — that sharpens each.",
    "Keep intended contrasts: a glazed volume against a solid one stays glazed when extended."),
  principle("emphasis", "Emphasis", ["focal point", "accent"], "Drawing attention to one element so it dominates the composition.", "Do not add competing focal elements on developed sides; the emphasised portal or dome stays unique unless repeated by design."),
  principle("symmetry", "Symmetry", ["mirror symmetry", "bilateral symmetry", "symmetrical"], "Balanced, mirror-like distribution of equal forms about a common line or point.",
    "If the drawn façade is symmetric about its axis, keep developed elevations symmetric about theirs; a fourfold-symmetric monument repeats its principal elevation on every side.", "bilateral"),
  principle("asymmetry", "Asymmetry", ["asymmetrical", "irregular balance", "informal balance"], "Composition without mirror correspondence, balanced by weight and placement.",
    "Never mirror an intentionally asymmetric design; continue its offset masses and the direction of its movement into the developed sides.", "asymmetric"),
  principle("solid-and-void", "Solid and void", ["mass and opening", "solid void", "figure ground"], "The relationship between enclosed mass and openings, recesses or open space.",
    "Hold the drawn ratio of opening to wall on developed sides; a heavily massed front should not be followed by fully glazed sides unless the design calls for it."),
  principle("spatial-continuity", "Spatial continuity", ["flowing space", "continuity", "open flow"], "Spaces that flow into one another without hard division.",
    "Continue curved and glazed envelopes around corners rather than ending them at the drawn façade's edge."),
  principle("additive-transformation", "Additive transformation", ["addition", "adding volumes", "additive form"], "A form developed by attaching further forms to a primary one.",
    "Develop wings, towers and pavilions as attached secondary masses subordinate to the main one."),
  principle("subtractive-transformation", "Subtractive transformation", ["subtraction", "carving", "cut away"], "A form developed by removing portions from a primary volume while keeping its identity.",
    "Express recesses, courtyards and loggias as voids cut from the main mass (recessed openings, courtyard ring, arcades)."),
  principle("dimensional-transformation", "Dimensional transformation", ["stretching", "elongation", "scaling"], "Altering a form's dimensions while it keeps its identity.", "Extend a drawn module in length or height rather than inventing a new one."),
  principle("modular-organisation", "Modular organisation", ["module", "modular", "modular grid"], "Organisation by a repeated unit of dimension.", "Use the drawn bay as the module for plan depth and developed façades."),
  principle("centralised-organisation", "Centralised organisation", ["central plan", "centralised plan", "centralized"], "A dominant central space with secondary spaces grouped around it.", "Centre the dome or main volume; place secondary elements radially or at the corners.", "radial"),
  principle("linear-organisation", "Linear organisation", ["linear plan", "series of spaces"], "Spaces arranged in a line or along a spine.", "Extend along the length; developed ends close the line.", "linear"),
  principle("radial-organisation", "Radial organisation", ["radial plan", "radiating", "star plan"], "Linear arms extending from a central space.", "Repeat arms or elements by radial copies about the centre.", "radial"),
  principle("clustered-organisation", "Clustered organisation", ["cluster", "grouped forms", "clustered"], "Spaces grouped by proximity or shared traits rather than a geometric order.", "Develop additional masses close to the existing ones, varied in size, without forcing alignment.", "clustered"),
  principle("grid-organisation", "Grid organisation", ["grid plan", "structural grid", "column grid"], "Forms and spaces ordered by a regular three-dimensional grid.", "Place columns, bays and openings on one grid continued from the drawn bays."),
  principle("courtyard-organisation", "Courtyard organisation", ["court plan", "around a courtyard", "introverted plan"], "Rooms arranged around an open central court.", "Develop the rear as a courtyard: wings or arcades enclosing an open centre behind the principal mass.", "courtyard"),
];

const strategy = (id: string, term: string, synonyms: string[], definition: string, geometry: GeometryMapping): Concept =>
  ({ id, term, synonyms, category: "form", definition, geometry });
const loft = (how: string): GeometryMapping => ({ kind: "form", form: "loft", how });
const sweep = (how: string): GeometryMapping => ({ kind: "form", form: "sweep", how });
const revolve = (how: string): GeometryMapping => ({ kind: "form", form: "revolve", how });

export const FORMS: Concept[] = [
  strategy("extruded-form", "Extruded form", ["extrusion", "prism", "extruded volume"], "A volume produced by lifting a plan outline straight up.", { kind: "native", element: "level", how: "A storey's perimeter walls and slabs: the plan outline extruded by the storey height." }),
  strategy("interlocking-volumes", "Interlocking volumes", ["interpenetrating volumes", "interlocked masses"], "Two volumes overlapping so each shares part of the other's space.", { kind: "native", element: "level", how: "Overlapping perimeters on different storeys or an added loft mass that overlaps the main perimeter." }),
  strategy("intersecting-forms", "Intersecting forms", ["colliding volumes", "crossing forms"], "Forms that pass through one another at an angle, their intersection left legible.", loft("Loft forms set at angles to the main perimeter, crossing it; non-orthogonal perimeters.")),
  strategy("offset-volumes", "Offset volumes", ["shifted volumes", "staggered volumes", "stacked boxes"], "Volumes stacked or set side by side with deliberate shifts.", { kind: "native", element: "level", how: "Upper storeys with perimeters shifted from those below; overhanging parts become cantilevers." }),
  strategy("tapered-form", "Tapered form", ["taper", "tapering", "battered"], "A form narrowing with height.", loft("A loft whose upper profiles are scaled down; or a tower with a smaller top radius.")),
  strategy("twisted-form", "Twisted form", ["twisting tower", "twist", "rotating floors", "helical"], "A form whose plan rotates progressively with height.", loft("A loft of the same floor outline rotated by equal increments at each profile; up to six profiles, Studio keeps vertices corresponding.")),
  strategy("folded-surface", "Folded surface", ["folded plate", "origami roof", "pleated"], "A surface bent along creases into planar facets.", loft("A loft with zig-zag profiles, folded roof lofts, or compose_architectural_assembly (system: 'folded-plate-roof').")),
  strategy("terraced-massing", "Terraced massing", ["stepped massing", "terraces", "stepped building", "ziggurat-like"], "A mass stepping back as it rises, each level a terrace for the next.", { kind: "native", element: "level", how: "Each storey's perimeter inside the one below; Studio roofs exposed parts as terraces. Plinth components for solid stepped bases." }),
  strategy("radial-form", "Radial form", ["radiating form", "rotational symmetry"], "Elements repeated around a centre.", { kind: "composition", composition: "radial", how: "Radial copies of components about a centre point; revolves for continuous forms." }),
  strategy("revolved-profile", "Revolved profile", ["revolution", "lathe", "rotational form"], "A form generated by rotating a profile about an axis.", revolve("A revolve with centre, [radius, height] profile and sweep angle; domes and drums are revolved components.")),
  strategy("swept-profile", "Swept profile", ["sweep", "extruded along a path", "ribbon"], "A section moved along a path.", sweep("A sweep along a polyline, arc, Bézier or ellipse spine with width and height, optionally varying.")),
  strategy("lofted-envelope", "Lofted envelope", ["loft", "skinned form", "transitioning section"], "A surface passing through a series of sections.", loft("A loft through two to six corresponding profiles at rising elevations.")),
  strategy("ruled-surface", "Ruled surface", ["hyperbolic paraboloid", "hypar", "ruled form"], "A surface swept by a straight line, such as a hyperbolic paraboloid.", loft("A two-profile loft whose profiles are rotated or offset: straight lines join corresponding vertices.")),
  strategy("double-curved-surface", "Double-curved surface", ["doubly curved", "synclastic", "anticlastic", "compound curve"], "A surface curving in two directions at once.", revolve("A revolve (synclastic domes) or a multi-profile loft with curved outlines; curved-spline sweeps.")),
  strategy("freeform-shell", "Freeform shell", ["blob", "free-form roof", "organic shell", "sculptural shell"], "A thin continuous curved envelope without a simple geometric rule.", loft("A loft with smooth curved profiles (role shell or roof); revolves for rounded parts.")),
  strategy("voronoi-pattern", "Voronoi pattern", ["voronoi", "cellular pattern", "organic cells"], "A pattern of irregular cells dividing a surface by nearest seed points.", { kind: "approximate", using: "A hex screen pattern", limitation: "Irregular Voronoi cells are not generated; screens use regular grid, diagonal, hex or star cells." }),
  strategy("tessellated-surface", "Tessellated surface", ["tessellation", "faceted surface", "tiled facets"], "A surface covered by repeated tiles or facets without gaps.", { kind: "approximate", using: "Faceted domes, screens with regular cells, or folded lofts", limitation: "Arbitrary tiling of curved surfaces is not generated." }),
  strategy("modular-system", "Modular system", ["prefabricated modules", "repeated units", "modular"], "Architecture assembled from repeated standard units.", { kind: "composition", how: "Repeat storeys (add_level copying a layout), repeated fins and identical components at a fixed module." }),
];

const typology = (id: string, term: string, synonyms: string[], definition: string, how: string): Concept =>
  ({ id, term, synonyms, category: "typology", definition, geometry: { kind: "composition", how } });

export const TYPOLOGIES: Concept[] = [
  typology("mosque", "Mosque", ["masjid", "jama masjid", "friday mosque"], "A place of Muslim congregational prayer: a prayer hall oriented to Mecca, usually with a courtyard, ablution fountain and minarets.", "Prayer hall across the qibla side of a courtyard; dome over the mihrab bay; arcaded riwaqs; minarets at corners or the entrance."),
  typology("mausoleum", "Mausoleum", ["tomb", "maqbara", "rauza", "memorial tomb"], "A monumental tomb building, usually centralised and domed, often on a plinth within a garden.", "Centralised mass on a plinth, equal façades on all sides, dome on drum, corner towers or chhatris."),
  typology("temple", "Temple", ["shrine", "mandir", "sanctuary"], "A building for worship, organised along an approach to an inner sanctum.", "Axial sequence from entrance to sanctum; heights rising or falling toward the sanctum."),
  typology("church", "Church", ["cathedral", "basilica", "chapel"], "A Christian place of worship, typically a nave with aisles, transepts and an apse, with towers.", "Long nave of repeated bays, cross axis at the transept, towers at the west front."),
  typology("palace", "Palace", ["mahal", "royal residence"], "A large ceremonial residence organised around courtyards and public halls.", "Courtyards in sequence, a principal façade, pavilions at corners."),
  typology("fort", "Fort", ["fortress", "citadel", "qila", "castle"], "A defended enclosure of thick walls, towers and gates.", "Thick perimeter walls with towers at corners, crenellated parapets, a monumental gate."),
  typology("school", "School", ["primary school", "classroom block", "educational building"], "Classrooms, halls and play spaces organised for daylight, ventilation and supervision.", "Classroom wings with corridors, a hall, courtyards or play spaces, generous windows."),
  typology("museum", "Museum", ["gallery", "exhibition building"], "Galleries for display, often top-lit, with a public entrance hall.", "Entrance hall and sequences of galleries; large solid walls with controlled openings."),
  typology("cultural-centre", "Cultural centre", ["cultural building", "arts centre", "performing arts centre", "concert hall"], "A public building for performances, exhibitions and gatherings.", "A large hall volume with foyers and smaller rooms, expressive envelope."),
  typology("house", "House", ["residence", "villa", "home", "bungalow"], "A dwelling for one household.", "Living spaces on the ground floor, bedrooms above or to one side, a roof suited to climate."),
  typology("apartment-block", "Apartment block", ["housing block", "flats", "residential building", "multistorey housing"], "A multistorey building of repeated dwellings off shared stairs and corridors.", "Repeated storeys, stair cores, balconies in rhythm, a ground-floor entrance."),
  typology("office-tower", "Office tower", ["high-rise", "skyscraper", "tower block", "commercial tower"], "A tall building of repeated office floors around a core.", "Podium, repeated floor plates with curtain walls, a crown."),
  principle("procession", "Architectural procession", ["spatial procession", "axial sequence", "threshold progression", "ceremonial approach"],
    "An intentional sequence of approach, framed thresholds, compressed passages and released public volumes that builds spatial orientation and arrival.",
    "Sequence the civic forecourt, develop_entrance, double-height hall and framed courtyard views along clear sightlines.",
    "axial-symmetric"),
  principle("facade-permeability", "Façade permeability", ["facade porosity", "filtered daylight", "solar porosity", "layered screen", "environmental skin"],
    "Graduated control of view, airflow, glare and solar heat gain through layered screens, deep reveals, brise-soleil and recessed loggias.",
    "Layer openings with develop_facade_zone reveals/fins or compose_architectural_assembly (continuous-jaali, double-skin-envelope, recessed-colonnade)."),
  principle("structural-expression", "Structural expression", ["exposed structure", "expressive structure", "tectonic legibility", "expressed load path"],
    "Making gravity and lateral load paths readable on the exterior through regular column bays, deep edge beams, trusses, diagrids or folded roofs.",
    "Align bays in develop_facade_zone, columns in recessed-colonnade, or external ribs with diagrid-exoskeleton / folded-plate-roof."),
  principle("monumentality", "Monumentality", ["civic grandeur", "monumental scale", "architectural permanence", "heroic scale"],
    "Civic presence achieved through clear massing hierarchy, elevated plinths, generous colonnaded thresholds and disciplined proportion rather than ornament alone.",
    "Establish a podium or plinth datum, carved primary/secondary masses, and an overscaled develop_entrance or recessed-colonnade."),
  principle("climate-responsive-design", "Climate-responsive design", ["bioclimatic architecture", "passive solar control", "vernacular microclimate", "passive cooling"],
    "Shaping massing orientation, roof overhangs, porous screens, courtyard self-shading and cross-ventilation to work with sun, wind and rain.",
    "Pair shaded courtyards or water basins with overhanging folded roofs, jaali screens, double-skin envelopes and deep reveals."),
  principle("hybrid-programme", "Hybrid programme", ["hybrid building", "mixed programme", "cross-programmed building", "multi-use civic building"],
    "Combining civic, cultural, public and quieter programmatic zones inside one legible sectional and massing hierarchy.",
    "Separate noisy public ground realms from quieter upper plates using podium-and-volume massing, double-height atriums and skybridges."),
];
