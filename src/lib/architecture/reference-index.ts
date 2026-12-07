import { precedent } from "./precedents";

/**
 * Curated Architectural Reference & Semantic BIM Intelligence Index.
 *
 * Distills open IFC/bSDD spatial containment principles, multi-scale tectonic anatomy
 * (Levels 1-5), and documented typological proportions into compact deterministic guidance
 * so Studio can synthesize functional spatial programs before constructing 3D geometry.
 * No third-party copyrighted course text or raw external datasets are redistributed here.
 */

export type SemanticBimRule = {
  id: string;
  principle: string;
  ifcConcept: string;
  guidance: string;
  verificationHint: string;
};

export type TypologyReference = {
  id: string;
  typology: string;
  aliases: string[];
  ifcClass: string;
  styles: string[];
  precedentIds: string[];
  sources?: { title: string; url: string }[];
  modelDecisions?: { decision: string; capabilities: string[] }[];
  requiredZones: {
    key: string;
    label: string;
    zone: "public" | "semi-public" | "restricted" | "service" | "outdoor";
    daylight: "high" | "filtered" | "controlled" | "minimal";
    acoustics: "open" | "buffered" | "isolated";
    minAreaRatio: number;
  }[];
  circulationPattern: string;
  structuralStrategy: string;
  layers: {
    site: string;
    massing: string;
    structure: string;
    envelope: string;
    detailing: string;
  };
  criticalRequirements: string[];
};

export const SEMANTIC_BIM_RULES: SemanticBimRule[] = [
  {
    id: "ifc-containment",
    principle: "Hierarchical spatial containment",
    ifcConcept: "IfcSite -> IfcBuilding -> IfcBuildingStorey -> IfcSpace",
    guidance: "Every occupied interior space must sit on a valid storey datum with explicit floor plate, enclosing walls/voids, and arrival paths.",
    verificationHint: "Check that multi-storey buildings connect consecutive storeys through aligned stairs/voids or explicit vertical lift cores.",
  },
  {
    id: "ifc-space-boundaries",
    principle: "Semantic enclosure and acoustic/thermal boundary separation",
    ifcConcept: "IfcRelSpaceBoundary",
    guidance: "Separate dark/high-noise volumes (auditoria, plant rooms, clinical diagnostics) from daylit public foyers using partition walls, airlock vestibules, and acoustic buffers.",
    verificationHint: "Check that noisy or windowless halls sit behind buffer lobbies or service zones rather than floating directly in a bare exterior box.",
  },
  {
    id: "ifc-load-path",
    principle: "Continuous structural gravity & lateral load path",
    ifcConcept: "IfcRoof -> IfcBeam/IfcMember -> IfcColumn/IfcWall -> IfcSlab",
    guidance: "Long-span roofs, canopies, shells, and skybridges must transfer loads down through piers, masts, cores, or bearing walls to ground datums rather than hovering disconnected.",
    verificationHint: "Verify elevated roofs and canopies align structurally with supporting columns, piers, cores, or perimeter bearing envelopes.",
  },
  {
    id: "ifc-circulation",
    principle: "Legible arrival-to-destination circulation sequence",
    ifcConcept: "IfcDoor -> Lobby/Concourse -> VerticalCore -> DestinationSpace",
    guidance: "Connect exterior plaza/drop-off through sheltered entrance canopies and glazed portals into primary concourses, aisles, vomitories, and upper-level stairs/bridges.",
    verificationHint: "Verify unobstructed exterior entry doors and interior passageways linking circulation spine to assembly rooms.",
  },
  {
    id: "ifc-multi-scale-detailing",
    principle: "Multi-scale tectonic resolution (Levels 1-5)",
    ifcConcept: "IfcFurnishingElement / IfcRailing / IfcShadingDevice / IfcCurtainWall",
    guidance: "Pair primary structural shells with recessed reveals, mullions, louvers, canopies, railings, seating tiers, counters, baffles, and site plazas.",
    verificationHint: "Check that public halls include interior elements, entrance canopies, and façade depth rather than unarticulated plain walls.",
  },
];

export const REFERENCE_BLUEPRINTS: TypologyReference[] = [
  {
    id: "ref-stadium",
    typology: "Stadium & Sports Arena",
    aliases: ["stadium", "football stadium", "arena", "bowl", "bleachers", "grandstand", "athletic venue"],
    ifcClass: "IfcBuilding (Sports & Assembly)",
    styles: ["contemporary", "high-tech"],
    precedentIds: ["munich-olympic-stadium"],
    requiredZones: [
      { key: "pitch", label: "Playing pitch & track apron", zone: "outdoor", daylight: "high", acoustics: "open", minAreaRatio: 0.25 },
      { key: "bowl", label: "Stepped multi-tier spectator seating bowl", zone: "public", daylight: "filtered", acoustics: "open", minAreaRatio: 0.35 },
      { key: "concourse", label: "Perimeter spectator concourse & vomitories", zone: "public", daylight: "filtered", acoustics: "buffered", minAreaRatio: 0.18 },
      { key: "plaza", label: "Turnstile entry plaza & external ramp ring", zone: "outdoor", daylight: "high", acoustics: "open", minAreaRatio: 0.1 },
    ],
    circulationPattern: "Radial perimeter turnstile plazas feed ringed concourses, ascending via radial ramps and vomitory portals into tiered seating aisles.",
    structuralStrategy: "Radial concrete/steel raker tiers anchored inside an articulated ring beam, crowned by perimeter V-piers carrying cantilevered radial trusses and an oculus tension canopy.",
    layers: {
      site: "Broad civic apron, radial pedestrian approach, subtle pitch depression inside concourse embankment.",
      massing: "Continuous oval/polygonal concourse drum enclosing lower & upper seating bowl tiers around a central field.",
      structure: "Perimeter structural bays/piers supporting radial cantilevered roof trusses, tension ring purlins, and corner floodlight pylons.",
      envelope: "Articulated exterior louvred/fin facade around the concourse ring with glazed VIP club boxes and open vomitory portals.",
      detailing: "Marked playing field (touchlines, center circle, penalty boxes, goal frames), continuous radial aisles, safety balustrades, and bowl stairways.",
    },
    criticalRequirements: [
      "Continuous enclosure of spectator seating around pitch with clear sightlines",
      "Structural support piers/masts grounded to podium meeting cantilevered roof trusses",
      "Visible pitch markings and concourse entry portals/vomitories",
    ],
  },
  {
    id: "ref-cinema",
    typology: "Multiplex Cinema & Theatre",
    aliases: ["cinema", "multiplex", "movie theatre", "screening", "auditorium", "performing arts", "theatre", "concert hall"],
    ifcClass: "IfcBuilding (Assembly / Cultural)",
    styles: ["contemporary", "art-deco"],
    precedentIds: ["centre-pompidou"],
    requiredZones: [
      { key: "foyer", label: "Double-height ticket lobby & concession concourse", zone: "public", daylight: "high", acoustics: "open", minAreaRatio: 0.22 },
      { key: "auditoria", label: "Raked acoustic auditorium chambers", zone: "semi-public", daylight: "minimal", acoustics: "isolated", minAreaRatio: 0.5 },
      { key: "projection", label: "Projection & service corridor spine", zone: "service", daylight: "minimal", acoustics: "isolated", minAreaRatio: 0.1 },
    ],
    circulationPattern: "Sheltered street marquee -> glazed lobby with ticketing counter & monumental foyer stair -> acoustic vestibule corridors -> stepped auditorium aisles facing stage/screen.",
    structuralStrategy: "Exposed glazed steel-framed double-height lobby volume contrasting against acoustically heavy, stepped auditorium fly-loft boxes.",
    layers: {
      site: "Street-facing drop-off plaza under deep illuminated entrance marquee/canopy with sculptural pylons/signage blades.",
      massing: "Stepped upper auditorium fly volumes projecting above a transparent glazed public foyer wing rather than a single flat black box.",
      structure: "Long-span roof trusses over clear-span auditorium bays; lobby colonnade supporting mezzanine gallery.",
      envelope: "Glazed mullioned public frontage with deep canopy overhang and ribbed acoustic metal/terracotta rainscreen panels on auditoria.",
      detailing: "Raked seating tiers, aisle steps, projection screens/stage proscenium, ticketing island, mezzanine stair railings, and acoustic ceiling baffles.",
    },
    criticalRequirements: [
      "Differentiated transparent public foyer mass vs opaque acoustic auditorium halls",
      "Stepped/raked auditorium interiors with screens/stages and acoustic ceiling baffles",
      "Entrance marquee canopy, ticketing counter, and lobby circulation doors into halls",
    ],
  },
  {
    id: "ref-airport",
    typology: "International Airport Terminal",
    aliases: ["airport", "terminal", "aviation", "concourse", "gate", "baggage", "check-in", "departure", "jetway"],
    ifcClass: "IfcBuilding (Transport Terminal)",
    styles: ["high-tech", "contemporary", "parametricism"],
    precedentIds: ["stansted-terminal"],
    requiredZones: [
      { key: "landside", label: "Landside drop-off canopy & ticketing check-in hall", zone: "public", daylight: "high", acoustics: "buffered", minAreaRatio: 0.25 },
      { key: "processing", label: "Security screening & central mezzanine transfer", zone: "semi-public", daylight: "filtered", acoustics: "buffered", minAreaRatio: 0.15 },
      { key: "airside", label: "Airside departure concourse & gate lounges", zone: "semi-public", daylight: "high", acoustics: "open", minAreaRatio: 0.42 },
      { key: "bridges", label: "Apron boarding piers & telescoping jetways", zone: "restricted", daylight: "filtered", acoustics: "buffered", minAreaRatio: 0.1 },
    ],
    circulationPattern: "Unidirectional kerbside canopy -> check-in islands -> security bottleneck -> expanded airside departure spine -> projecting boarding piers & jetway bridges.",
    structuralStrategy: "Modular 3D diagrid or branching tree columns lifting continuous soaring wing-like vault/monitor roof with uninterrupted column-free concourse sightlines.",
    layers: {
      site: "Landside vehicle drop-off lane and kerb canopy opposite airside tarmac pier extensions.",
      massing: "Central wide headhouse processing pavilion flowing into elongated airside concourse and projecting gate finger piers / boarding bridges.",
      structure: "Y-branching structural trees / steel space-frame trusses aligned with deep cantilevered wing eaves.",
      envelope: "Full-height tilted/mullioned curtain walls shielded by deep horizontal solar brise-soleil louvers and clerestory roof monitors.",
      detailing: "Check-in islands, baggage carousels, gate seating clusters, security portals, interior mezzanine bridges, and cylindrical apron jetways.",
    },
    criticalRequirements: [
      "Distinct landside entry canopy, central check-in/security headhouse, and projecting airside boarding piers",
      "Interior operational assemblies (check-in desks, gate lounge seating) inside main concourse",
      "Solar shading louvers/canopy overhangs and clerestory daylighting",
    ],
  },
  {
    id: "ref-hospital",
    typology: "Hospital & Healthcare Complex",
    aliases: ["hospital", "clinic", "medical", "healthcare", "ward", "sanatorium"],
    ifcClass: "IfcBuilding (Healthcare)",
    styles: ["modernism", "contemporary"],
    precedentIds: ["paimio-sanatorium"],
    requiredZones: [
      { key: "diagnostics", label: "Wide clinical & emergency diagnostic podium", zone: "semi-public", daylight: "filtered", acoustics: "buffered", minAreaRatio: 0.35 },
      { key: "wards", label: "Daylit perimeter inpatient ward wings & terraces", zone: "restricted", daylight: "high", acoustics: "isolated", minAreaRatio: 0.45 },
      { key: "cores", label: "Separated clinical and visitor vertical cores", zone: "semi-public", daylight: "minimal", acoustics: "buffered", minAreaRatio: 0.12 },
    ],
    circulationPattern: "Dual-entry flow: covered ambulance bay separates trauma traffic from main landscaped outpatient lobby; dual vertical cores serve courtyard ward wings.",
    structuralStrategy: "Deep-plan structural grid podium carrying slender solar-oriented upper ward bars punctured by therapeutic landscaped courtyards.",
    layers: {
      site: "Separated ambulance drop-off canopy, visitor garden forecourt, and inner therapeutic courtyard voids.",
      massing: "Wide 2-storey clinical podium crowned by recessed finger/courtyard inpatient ward wings and rooftop plant screen.",
      structure: "Regular reinforced concrete frame expressed via perimeter balconies, solar brise-soleil fins, and proud lift/stair cores.",
      envelope: "Clean terracotta/render spandrels with rhythmic ribbon glazing and deep sun-shading balconies.",
      detailing: "Ambulance porte-cochère, courtyard greenery, roof helipad/screen deck, patient terrace railings, and stair cores connecting all storeys.",
    },
    criticalRequirements: [
      "Separated public entry vs emergency/ambulance bay",
      "Courtyard daylight voids piercing upper inpatient wings",
      "Complete vertical circulation connecting podium through top ward floor",
    ],
  },
  {
    id: "ref-station",
    typology: "Railway Station & Transit Shed",
    aliases: ["railway station", "train station", "terminus", "train shed", "rail"],
    ifcClass: "IfcBuilding (Transit)",
    styles: ["high-tech", "industrial", "contemporary"],
    precedentIds: ["liege-guillemins"],
    requiredZones: [
      { key: "headhouse", label: "Civic ticket concourse & landmark clock/beacon tower", zone: "public", daylight: "high", acoustics: "open", minAreaRatio: 0.28 },
      { key: "platforms", label: "Long-span arched train shed & island boarding platforms", zone: "public", daylight: "high", acoustics: "open", minAreaRatio: 0.58 },
      { key: "footbridge", label: "Over-track passenger skybridge & vertical stairs", zone: "public", daylight: "filtered", acoustics: "buffered", minAreaRatio: 0.1 },
    ],
    circulationPattern: "Civic station square -> ticket headhouse -> transverse platform apron or elevated skybridge descending via escalators/stairs to linear island platforms.",
    structuralStrategy: "Rhythmic transverse arched steel trusses with longitudinal tie purlins and glazed barrel skylight spanning parallel platforms.",
    layers: {
      site: "Forecourt civic plaza paired with open-ended track corridor aligned cleanly along the shed axis.",
      massing: "Solid civic headhouse + campanile clock tower joined to an open-ended vaulted train shed spanning recessed rail platforms.",
      structure: "Curved tubular/arch rib trusses with edge girders and overhead cross-platform bridge.",
      envelope: "Glazed clerestory arched roof crown with masonry/stone concourse base and open train portals.",
      detailing: "Island platforms with tactile/safety trim, passenger benches, shelter kiosks, clock tower lantern, and cross-track bridge railings.",
    },
    criticalRequirements: [
      "Civic headhouse + tower clearly coupled to open-ended arched train shed",
      "Platform islands + cross-platform skybridge / vertical stairs",
    ],
  },
  {
    id: "ref-mall",
    typology: "Shopping Mall & Galleria Atrium",
    aliases: ["mall", "shopping mall", "galleria", "retail", "department store"],
    ifcClass: "IfcBuilding (Commercial Retail)",
    styles: ["contemporary", "high-tech"],
    precedentIds: ["centre-pompidou"],
    requiredZones: [
      { key: "atrium", label: "Multi-level central skylit atrium void", zone: "public", daylight: "high", acoustics: "open", minAreaRatio: 0.25 },
      { key: "galleries", label: "Perimeter retail anchor & gallery arcades", zone: "public", daylight: "filtered", acoustics: "buffered", minAreaRatio: 0.55 },
      { key: "bridges", label: "Cross-atrium pedestrian skybridges & escalators", zone: "public", daylight: "high", acoustics: "open", minAreaRatio: 0.08 },
    ],
    circulationPattern: "Monumental glazed entrance -> multi-storey skylit atrium core -> continuous balcony loops connected by diagonal escalators and skybridges.",
    structuralStrategy: "Perimeter steel/concrete retail grid enclosing a tall atrium crowned by a vaulted/gridshell skylight.",
    layers: {
      site: "Pedestrian promenade and recessed multi-door glazed entrance pavilion.",
      massing: "Multi-storey retail block articulated with glazed entrance drum, projecting anchor bays, and raised skylight lantern.",
      structure: "Deep-truss atrium roof gridshell + exposed skybridge girders.",
      envelope: "Articulated masonry/metal piers framing shopfront display glazing and corner lantern drums.",
      detailing: "Glass atrium guardrails/balustrades around every floor void, skybridge decks, anchor stairs, and central atrium seating court.",
    },
    criticalRequirements: [
      "Continuous stacked atrium void across upper levels crowned by skylight roof",
      "Internal balconies/skybridges linking opposing gallery slabs plus perimeter stair access",
    ],
  },
  {
    id: "ref-museum",
    typology: "Organic Museum & Cultural Centre",
    aliases: ["museum", "cultural centre", "gallery", "aquarium", "exhibition", "pavilion"],
    ifcClass: "IfcBuilding (Cultural)",
    styles: ["parametricism", "organic", "modernism"],
    precedentIds: ["heydar-aliyev-center", "barcelona-pavilion"],
    requiredZones: [
      { key: "atrium", label: "Sculpted arrival lobby & orientation court", zone: "public", daylight: "high", acoustics: "open", minAreaRatio: 0.25 },
      { key: "galleries", label: "Top-lit & controlled exhibition galleries / habitats", zone: "semi-public", daylight: "controlled", acoustics: "buffered", minAreaRatio: 0.55 },
      { key: "terrace", label: "Sculpture plaza & outdoor amphitheatre deck", zone: "outdoor", daylight: "high", acoustics: "open", minAreaRatio: 0.15 },
    ],
    circulationPattern: "Sweeping plaza steps lead beneath deep folded cantilever folds into central atrium, ascending along sculptural ramp/galleries.",
    structuralStrategy: "Double-curved shell or interlocking vaulted plates clipped over recessed curtain-wall glazing and stepped floor plates.",
    layers: {
      site: "Terraced stone cultural plaza with reflecting basins and sculpted approach stairs.",
      massing: "Fluid folded or interlocking curved roof/wall envelopes enclosing multi-level gallery boxes.",
      structure: "Expressed space-frame ribs / double-curved shell thickness supporting cantilevered canopy lips.",
      envelope: "Smooth sculptural GFRC/stone skins folded cleanly back at deep recessed glass entrance canyons.",
      detailing: "Interior sculpture fins/plinths, meandering gallery ramps, light scoops, and reflecting pool borders.",
    },
    criticalRequirements: [
      "Recessed glazed entry threshold visible beneath sculptural canopy/shell folds",
      "Real interior gallery plates, ramps, or exhibit installations visible in cutaway/interior view",
    ],
  },
  {
    id: "ref-skyscraper",
    typology: "Contemporary Skyscraper & Observation Tower",
    aliases: ["skyscraper", "tower", "high-rise", "office tower", "observation tower", "mixed-use", "mixed use"],
    ifcClass: "IfcBuilding (High-Rise)",
    styles: ["contemporary", "high-tech", "parametricism"],
    precedentIds: ["centre-pompidou"],
    requiredZones: [
      { key: "podium", label: "Civic triple-height lobby podium & public plaza", zone: "public", daylight: "high", acoustics: "buffered", minAreaRatio: 0.3 },
      { key: "core", label: "Rigid central lift & egress stair core", zone: "service", daylight: "minimal", acoustics: "isolated", minAreaRatio: 0.12 },
      { key: "shaft", label: "Tapered / twisted upper office or residential floors", zone: "restricted", daylight: "high", acoustics: "buffered", minAreaRatio: 0.45 },
      { key: "crown", label: "Sky-garden setback terrace & beacon crown", zone: "semi-public", daylight: "high", acoustics: "open", minAreaRatio: 0.08 },
    ],
    circulationPattern: "Canopied lobby podium feeds express lift banks inside central structural core up to mid-rise sky lobbies and upper setbacks.",
    structuralStrategy: "Central braced concrete/steel core paired with external diagrid/exoskeleton or twisted perimeter mullions and setback transfer truss.",
    layers: {
      site: "Landscaped corner plaza with entrance porte-cochère and podium steps.",
      massing: "Grounded multi-storey podium crowned by sculpted twisting/tapered shaft and stepped sky-deck crown.",
      structure: "Exposed perimeter diagrid rings / floor slab edge bands visible inside glass skin + proud central core.",
      envelope: "Glazed curtain wall articulated by instanced perimeter mullions, spandrel bands, and sun-shading fins.",
      detailing: "Podium entrance canopy, stacked floor plates visible through glazing, sky-terrace railings, and crown beacon.",
    },
    criticalRequirements: [
      "Distinguished podium entrance vs sculpted shaft vs crown/sky-terrace termination",
      "Expressed internal structural floor plates & continuous central core",
    ],
  },
  {
    id: "ref-public-library",
    typology: "Public Library and Learning Space",
    aliases: ["public library", "neighbourhood library", "library", "reading room", "learning centre"],
    ifcClass: "IfcBuilding (Cultural and Learning)", styles: [], precedentIds: [],
    sources: [{ title: "IFLA Key Issues in Building Design", url: "https://www.ifla.org/publications/key-issues-in-building-design/" },
      { title: "IFLA/UNESCO Public Library Service Guidelines", url: "https://www.ifla.org/wp-content/uploads/2019/05/assets/hq/publications/archive/the-public-library-service/publ97.pdf" }],
    requiredZones: [
      { key: "arrival", label: "Public welcome and orientation", zone: "public", daylight: "high", acoustics: "open", minAreaRatio: 0 },
      { key: "collections", label: "Accessible collections and browsing", zone: "public", daylight: "filtered", acoustics: "buffered", minAreaRatio: 0 },
      { key: "study", label: "Quiet reading and individual study", zone: "public", daylight: "controlled", acoustics: "isolated", minAreaRatio: 0 },
      { key: "learning", label: "Group learning and events", zone: "semi-public", daylight: "filtered", acoustics: "buffered", minAreaRatio: 0 },
    ],
    circulationPattern: "Make the public route legible from the entrance. Arrange active and quiet destinations so event traffic need not cross quiet study.",
    structuralStrategy: "Choose floor and structural bays that accommodate the collection loading and allow future rearrangement of reading and learning layouts.",
    layers: { site: "Accessible approach from street and transit.", massing: "Articulate public arrival, quiet study and shared learning as distinct spatial conditions.",
      structure: "Coordinate shelf planning and structural spans.", envelope: "Control glare and heat gain at reading spaces.", detailing: "Use readable entrances, legible shelving aisles and lighting for different reading tasks." },
    criticalRequirements: ["Confirm space needs with the programme and users before fixing floor areas", "Keep quiet and active routes distinct"],
    modelDecisions: [
      { decision: "Compare massing and plan arrangements against distinct room adjacencies without assuming a style or a site geometry.", capabilities: ["create_spatial_program", "explore_architectural_concepts"] },
      { decision: "Check that reading seats, shelving and doors fit their room boundaries.", capabilities: ["inspect_spatial_relationships", "validate_geometry"] },
    ],
  },
  {
    id: "ref-archive",
    typology: "Public Archive and Collection Storage",
    aliases: ["archive", "archives", "records storage", "archival research"],
    ifcClass: "IfcBuilding (Cultural and Storage)", styles: [], precedentIds: [],
    sources: [{ title: "NARA Archival Storage Standards", url: "https://www.archives.gov/foia/directives/nara1571" },
      { title: "National Archives at College Park design account", url: "https://www.archives.gov/files/preservation/technical/tip13.pdf" }],
    requiredZones: [
      { key: "welcome", label: "Public arrival and orientation", zone: "public", daylight: "high", acoustics: "open", minAreaRatio: 0 },
      { key: "reading", label: "Supervised reading room", zone: "semi-public", daylight: "controlled", acoustics: "buffered", minAreaRatio: 0 },
      { key: "collections", label: "Restricted collections storage", zone: "restricted", daylight: "minimal", acoustics: "isolated", minAreaRatio: 0 },
      { key: "handling", label: "Collection intake and processing", zone: "service", daylight: "controlled", acoustics: "buffered", minAreaRatio: 0 },
    ],
    circulationPattern: "Lead visitors to supervised public rooms. Route collection intake, processing and retrieval through a separate controlled staff path.",
    structuralStrategy: "Separate storage loads and service access from the public hall. Confirm the storage system before sizing structure or assigning floor area.",
    layers: { site: "Separate the public approach from collection delivery.", massing: "Give the public entrance a legible frontage and position secure storage along the staff route.",
      structure: "Plan collection-supporting spans and bays.", envelope: "Give public rooms suitable daylight and storage a controlled envelope.", detailing: "Model controlled thresholds and collection handling clearances." },
    criticalRequirements: ["Dedicated path for collection handling", "Supervised research remains accessible by the public route"],
    modelDecisions: [
      { decision: "Compare arrangements with distinct visitor and collection paths and a supervised connection at the research room.", capabilities: ["create_spatial_program", "explore_architectural_concepts", "inspect_spatial_relationships"] },
    ],
  },
  {
    id: "ref-palace-monument",
    typology: "Historical Palace and Monumental Complex",
    aliases: ["palace", "monument", "mosque", "temple", "cathedral", "historic"],
    ifcClass: "IfcBuilding (Heritage / Civic)",
    styles: ["mughal", "gothic", "classical-roman", "neoclassical", "ottoman", "rajput"],
    precedentIds: ["barcelona-pavilion"],
    requiredZones: [
      { key: "plinth", label: "Raised ceremonial plinth & Axial entrance pishtaq/portico", zone: "public", daylight: "high", acoustics: "open", minAreaRatio: 0.2 },
      { key: "hall", label: "Vaulted/domed sanctuary, reading rotunda or durbar hall", zone: "public", daylight: "filtered", acoustics: "buffered", minAreaRatio: 0.48 },
      { key: "cloister", label: "Arcaded cloister / courtyard ambulatory & mezzanine", zone: "semi-public", daylight: "filtered", acoustics: "open", minAreaRatio: 0.25 },
    ],
    circulationPattern: "Axial ceremonial stair onto raised plinth -> monumental portal / portico -> arcaded court or rotunda -> symmetrical upper galleries & corner towers/chhatris.",
    structuralStrategy: "Load-bearing arcade bays and corner piers/buttresses carrying vaulted aisles, drum transitions, and crowning dome/lantern.",
    layers: {
      site: "Stepped stone plinth terrace with axial water channel/pool garden.",
      massing: "Hierarchical primary domed/vaulted mass flanked by symmetrical arcaded cloister wings and corner towers/chhatris.",
      structure: "Colonnades, pointed/semicircular arcades, flying buttresses or iwan portals seating domes cleanly on drums.",
      envelope: "Deep recessed arcade niches, carved jaali/tracery screens, rusticated masonry plinth, string courses, and chhajja/classical cornice.",
      detailing: "Finials, entrance steps, parapet battlements/railings, reading tables/pews, and fluted column capitals.",
    },
    criticalRequirements: [
      "Complete vertical hierarchy of plinth -> base mass -> drum -> dome/crown (no floating crowns)",
      "Consistent historical vocabulary across arches, surrounds, cornice, and symmetry",
    ],
  },
];

function scoreBlueprint(bp: TypologyReference, tokens: string[], styles: string[]): number {
  let score = 0;
  for (const alias of bp.aliases) {
    const words = alias.toLowerCase().split(/\s+/);
    if (words.every((w) => tokens.includes(w) || tokens.some((t) => t.startsWith(w)))) {
      score += words.length > 1 ? 6 : 3;
    }
  }
  for (const st of styles) if (bp.styles.includes(st)) score += 2;
  return score;
}

/**
 * Retrieve curated architectural typology blueprints and relevant semantic BIM principles
 * matching a user request or recognized architectural elements within a tight token cap.
 */
export function retrieveReferenceIntelligence(query: string, options: {
  styles?: string[];
  limit?: number;
  maxChars?: number;
} = {}) {
  const tokens = query.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean);
  const styles = options.styles ?? [];
  const ranked = REFERENCE_BLUEPRINTS
    .map((bp) => ({ bp, score: scoreBlueprint(bp, tokens, styles) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, options.limit ?? 2)
    .map((entry) => entry.bp);

  const selectedRules = SEMANTIC_BIM_RULES.filter((rule) => {
    if (ranked.length > 0) return true;
    const text = `${rule.principle} ${rule.ifcConcept}`.toLowerCase();
    return tokens.some((t) => t.length > 3 && text.includes(t));
  }).slice(0, ranked.length ? 4 : 2);

  const lines: string[] = [];
  for (const r of selectedRules) {
    lines.push(`BIM RULE (${r.ifcConcept}): ${r.guidance}`);
  }
  for (const bp of ranked) {
    lines.push(
      `REFERENCE BLUEPRINT [${bp.typology} | ${bp.ifcClass}]:`,
      `  Zones: ${bp.requiredZones.map((z) => `${z.label} (${z.zone}, daylight ${z.daylight}${z.minAreaRatio ? `, ~${Math.round(z.minAreaRatio * 100)}%` : ""})`).join("; ")}`,
      `  Circulation: ${bp.circulationPattern}`,
      `  Structure: ${bp.structuralStrategy}`,
      ...(bp.modelDecisions?.slice(0, 1).map(({ decision, capabilities }) => `  Model decisions: ${decision} Tools: ${capabilities.join(", ")}.`) ?? []),
      `  Multi-scale layers: Site=${bp.layers.site} | Mass=${bp.layers.massing} | Frame=${bp.layers.structure} | Envelope=${bp.layers.envelope} | Detail=${bp.layers.detailing}`,
    );
  }
  const documentedPrecedents = [...new Set(ranked.flatMap(({ precedentIds }) => precedentIds))].flatMap((id) => {
    const record = precedent(id);
    return record ? [{ id, title: record.name, source: `https://www.wikidata.org/wiki/${record.wikidata}`,
      strategies: record.strategies.slice(0, 2) }] : [];
  }).slice(0, 4);

  let digest = "";
  const cap = options.maxChars ?? 2400;
  for (const line of lines) {
    if ((digest ? digest.length + 1 : 0) + line.length > cap) break;
    digest = digest ? `${digest}\n${line}` : line;
  }

  return {
    blueprints: ranked,
    bimRules: selectedRules,
    documentedPrecedents,
    digest,
  };
}
