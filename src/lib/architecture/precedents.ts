import type { MaterialName } from "../model/materials";
import { findConcepts } from "./knowledge";
import type { SIDE_TREATMENTS } from "../vision/construction-schema";

// The precedent layer: documented buildings, each identified by its Wikidata item, described as design-logic
// tuples (a strategy: what is built; a goal: why), after the method of ArchLogicRAG (Li et al., Automation in
// Construction, 2025, doi:10.1016/j.autcon.2025.106756). The method is reimplemented here; no ArchLogicRAG code,
// prompt or extracted data is used. Every observation is original Studio wording about well-documented features.
// Wikidata identifiers (CC0) were checked against the Styles in Stone extract of Wikidata (Hotham, 2026); the
// modern entries that appear in the WikiArch case list (CC0) are marked. A strategy may carry `apply`: what it
// means for completing a design, in Studio's own terms. Precedents inform; they never override the student.

type Side = "left" | "right" | "rear";
export type Apply = {
  /** How undrawn sides relate to the drawn front in this precedent. */
  sides?: Partial<Record<Side, (typeof SIDE_TREATMENTS)[number]>>;
  /** Library concepts the precedent pairs with this strategy: suggestions, never added automatically. */
  suggest?: string[];
};
export type Strategy = { strategy: string; goal: string; apply?: Apply };
export type Climate = "hot-arid" | "hot-humid" | "temperate" | "cold" | "mediterranean";
export type Precedent = {
  id: string; name: string;
  /** Wikidata item id. */
  wikidata: string; place: string; built: string;
  typology: string[]; styles: string[]; climate: Climate;
  /** Library principle ids for the organisation (centralised-organisation, courtyard-organisation, symmetry …). */
  organisation: string[];
  /** Library concept ids of the elements the building is known for. */
  elements: string[];
  materials: MaterialName[];
  strategies: Strategy[];
  /** Also listed in the WikiArch case set (ArchLogicRAG, CC0). */
  wikiarch?: boolean;
};

const ALL_SIDES: Apply["sides"] = { left: "continue", right: "continue", rear: "mirror" };

const p = (id: string, name: string, wikidata: string, place: string, built: string, typology: string[], styles: string[], climate: Climate,
  organisation: string[], elements: string[], materials: MaterialName[], strategies: Strategy[], wikiarch = false): Precedent =>
  ({ id, name, wikidata, place, built, typology, styles, climate, organisation, elements, materials, strategies, ...(wikiarch ? { wikiarch } : {}) });

export const PRECEDENTS: Precedent[] = [
  // ---------------------------------------------------------------- Mughal and Indo-Islamic
  p("taj-mahal", "Taj Mahal", "Q9141", "Agra, India", "1632–1653", ["mausoleum"], ["mughal", "indo-islamic"], "hot-arid",
    ["centralised-organisation", "symmetry", "axis", "hierarchy"],
    ["plinth", "pishtaq", "iwan", "dome-drum", "onion-dome", "chhatri", "minaret", "finial", "jaali"], ["marble", "sandstone"], [
      { strategy: "Four equal façades, each a tall central pishtaq flanked by two tiers of smaller arched recesses, with chamfered corners.", goal: "The tomb reads complete and centred from every axis of the garden.", apply: { sides: ALL_SIDES, suggest: ["pishtaq"] } },
      { strategy: "A high onion dome on a tall drum, with an open chhatri over each corner of the roof.", goal: "A clear hierarchy: one dominant crown, four subordinate pavilions.", apply: { suggest: ["onion-dome", "dome-drum", "chhatri"] } },
      { strategy: "A broad square plinth with a free-standing minaret at each corner, set away from the tomb.", goal: "The minarets frame the tomb and mark the plinth without crowding it.", apply: { suggest: ["plinth", "minaret"] } },
    ]),
  p("humayuns-tomb", "Humayun's Tomb", "Q189648", "Delhi, India", "1560–1572", ["mausoleum"], ["mughal", "persian"], "hot-arid",
    ["centralised-organisation", "symmetry", "axis"], ["plinth", "arcade", "pishtaq", "dome-drum", "hemispherical-dome", "chhatri", "finial"], ["sandstone", "marble"], [
      { strategy: "A high terrace whose faces are an arcade of uniform arched cells around all four sides.", goal: "Lifts the tomb and gives the base a continuous rhythm.", apply: { sides: ALL_SIDES, suggest: ["plinth", "arcade"] } },
      { strategy: "Red sandstone walls outlined with bands of white marble, with a white double dome on a drum.", goal: "Material contrast articulates the frame and crowns the composition.", apply: { suggest: ["dome-drum", "chhatri"] } },
    ]),
  p("bibi-ka-maqbara", "Bibi Ka Maqbara", "Q856259", "Aurangabad, India", "1660s", ["mausoleum"], ["mughal"], "hot-arid",
    ["centralised-organisation", "symmetry"], ["plinth", "pishtaq", "onion-dome", "minaret", "chhatri"], ["marble", "plaster"], [
      { strategy: "A tomb on a high platform with corner minarets and a single onion dome, each face centred on a pishtaq.", goal: "Repeats the Taj Mahal's centralised scheme at a smaller scale.", apply: { sides: ALL_SIDES } },
    ]),
  p("jama-masjid-delhi", "Jama Masjid, Delhi", "Q233678", "Delhi, India", "1650–1656", ["mosque"], ["mughal", "indo-islamic"], "hot-arid",
    ["courtyard-organisation", "axis", "symmetry"], ["courtyard", "monumental-gateway", "arcade", "onion-dome", "minaret", "chhatri"], ["sandstone", "marble"], [
      { strategy: "A raised courtyard entered by stepped gateways on three sides, the prayer hall closing the fourth.", goal: "Approach and gathering are organised on the cross-axes of the court.", apply: { suggest: ["courtyard", "monumental-gateway"] } },
      { strategy: "Three bulbous domes in striped marble over the prayer hall, flanked by two tall minarets.", goal: "The prayer hall dominates the court's skyline.", apply: { suggest: ["onion-dome", "minaret"] } },
    ]),
  p("badshahi-mosque", "Badshahi Mosque", "Q330872", "Lahore, Pakistan", "1671–1673", ["mosque"], ["mughal"], "hot-arid",
    ["courtyard-organisation", "axis", "symmetry"], ["courtyard", "minaret", "onion-dome", "pishtaq", "chhatri"], ["sandstone", "marble"], [
      { strategy: "A vast square court with an octagonal minaret at each outer corner and a pishtaq-fronted prayer hall.", goal: "The corners anchor a very large open court.", apply: { suggest: ["minaret", "pishtaq"] } },
    ]),
  p("gol-gumbaz", "Gol Gumbaz", "Q192295", "Vijayapura, India", "1626–1656", ["mausoleum"], ["indo-islamic"], "hot-arid",
    ["centralised-organisation", "symmetry"], ["hemispherical-dome", "tower", "pendentive", "cornice"], ["stone", "plaster"], [
      { strategy: "A cubic hall carrying one very large dome on intersecting arches, with a seven-storey octagonal tower at each corner.", goal: "Corner towers buttress and frame a single overwhelming dome.", apply: { sides: ALL_SIDES, suggest: ["tower", "hemispherical-dome"] } },
      { strategy: "A deep bracketed cornice runs round all four faces below a parapet.", goal: "A strong horizontal line caps the cube.", apply: { suggest: ["cornice", "chhajja"] } },
    ]),
  p("charminar", "Charminar", "Q1771696", "Hyderabad, India", "1591", ["monument"], ["indo-islamic"], "hot-arid",
    ["centralised-organisation", "symmetry"], ["minaret", "pointed-arch", "balustrade"], ["stone", "plaster"], [
      { strategy: "A square block with a great arch on each face and a minaret rising from each corner.", goal: "An identical face to each of four streets.", apply: { sides: ALL_SIDES, suggest: ["minaret"] } },
    ]),
  p("hawa-mahal", "Hawa Mahal", "Q836531", "Jaipur, India", "1799", ["palace"], ["rajput", "mughal"], "hot-arid",
    ["repetition", "terraced-massing"], ["jaali", "chhatri", "balcony"], ["sandstone"], [
      { strategy: "A tall, shallow screen façade of many projecting windows, each closed by a perforated lattice, stepping up to a pyramidal crest.", goal: "Shade, ventilation and privacy while overlooking the street.", apply: { suggest: ["jaali", "chhatri"] } },
    ]),
  p("bara-imambara", "Bara Imambara", "Q3630998", "Lucknow, India", "1784", ["palace"], ["mughal"], "hot-arid",
    ["courtyard-organisation", "axis"], ["monumental-gateway", "arcade", "chhatri"], ["plaster"], [
      { strategy: "A sequence of gateways and courts leads to a long arcaded hall.", goal: "A processional approach builds anticipation.", apply: { suggest: ["monumental-gateway", "arcade"] } },
    ]),
  p("gateway-of-india", "Gateway of India", "Q864862", "Mumbai, India", "1913–1924", ["monument"], ["indo-saracenic"], "hot-humid",
    ["symmetry", "axis"], ["monumental-gateway", "tower", "jaali"], ["stone"], [
      { strategy: "A triumphal central arch flanked by smaller halls, each corner finished by a turret, with lattice screens in the openings.", goal: "A ceremonial frame facing the water.", apply: { sides: { left: "secondary", right: "secondary", rear: "mirror" }, suggest: ["monumental-gateway", "tower"] } },
    ]),
  p("victoria-memorial-kolkata", "Victoria Memorial", "Q1356352", "Kolkata, India", "1906–1921", ["museum"], ["indo-saracenic", "neoclassical"], "hot-humid",
    ["symmetry", "centralised-organisation", "hierarchy"], ["hemispherical-dome", "chhatri", "portico", "plinth"], ["marble"], [
      { strategy: "A central dome over a symmetrical marble block, with domed corner pavilions and arched porches on the axes.", goal: "Classical symmetry carried in an Indian vocabulary.", apply: { sides: ALL_SIDES, suggest: ["chhatri", "hemispherical-dome"] } },
    ]),
  p("rashtrapati-bhavan", "Rashtrapati Bhavan", "Q677555", "New Delhi, India", "1912–1929", ["palace"], ["neoclassical", "indo-saracenic"], "hot-arid",
    ["symmetry", "axis", "hierarchy"], ["hemispherical-dome", "colonnade", "chhajja", "jaali", "chhatri"], ["sandstone"], [
      { strategy: "A long colonnaded front under a low dome, banded by a deep projecting chhajja, with lattice screens and roof chhatris.", goal: "Shade and a strong horizontal line under a hot sun.", apply: { suggest: ["chhajja", "jaali", "colonnade"] } },
    ]),
  p("csmt", "Chhatrapati Shivaji Maharaj Terminus", "Q235884", "Mumbai, India", "1878–1888", ["civic"], ["indo-saracenic", "gothic"], "hot-humid",
    ["symmetry", "hierarchy"], ["hemispherical-dome", "pointed-arch", "tracery", "pinnacle", "tower"], ["sandstone", "stone"], [
      { strategy: "A Gothic front of pointed arches, turrets and tracery, crowned by a central ribbed dome.", goal: "A civic landmark mixing two traditions.", apply: { suggest: ["pinnacle", "tracery"] } },
    ]),

  // ---------------------------------------------------------------- Persian, Ottoman, Byzantine, Moorish
  p("shah-mosque-isfahan", "Shah Mosque", "Q643098", "Isfahan, Iran", "1611–1629", ["mosque"], ["persian"], "hot-arid",
    ["courtyard-organisation", "axis", "symmetry"], ["courtyard", "iwan", "pishtaq", "muqarnas", "dome-drum", "onion-dome", "minaret"], ["tile", "brick"], [
      { strategy: "A four-iwan court: a great iwan at the middle of each side, linked by two-storey arcades.", goal: "Each axis of the court ends in a monumental portal.", apply: { sides: ALL_SIDES, suggest: ["iwan", "arcade"] } },
      { strategy: "Entrance portal and iwans hooded with muqarnas, framed by a rectangular tiled border, paired minarets beside the main iwan.", goal: "The portal frame concentrates ornament at the thresholds.", apply: { suggest: ["pishtaq", "muqarnas", "minaret"] } },
    ]),
  p("sheikh-lotfollah", "Sheikh Lotfollah Mosque", "Q856356", "Isfahan, Iran", "1603–1619", ["mosque"], ["persian"], "hot-arid",
    ["centralised-organisation"], ["dome-drum", "hemispherical-dome", "pishtaq"], ["tile", "brick"], [
      { strategy: "A single low tiled dome on a drum over a square chamber, with no minarets and no court.", goal: "An intimate, single-space composition.", apply: { suggest: ["dome-drum"] } },
    ]),
  p("suleymaniye", "Süleymaniye Mosque", "Q178643", "Istanbul, Türkiye", "1550–1557", ["mosque"], ["ottoman"], "mediterranean",
    ["centralised-organisation", "hierarchy", "symmetry", "courtyard-organisation"], ["hemispherical-dome", "half-dome", "pendentive", "buttress", "minaret", "arcade", "courtyard"], ["stone", "lead"], [
      { strategy: "A central dome carried on pendentives, extended along the main axis by two semidomes, with smaller domes stepping down at the edges.", goal: "A cascading pyramid of domes reads as one dominant space.", apply: { suggest: ["half-dome", "pendentive"] } },
      { strategy: "Lead-covered domes; buttress towers along the flanks rise into small turrets.", goal: "Lateral thrust is expressed as part of the silhouette.", apply: { sides: { left: "continue", right: "continue", rear: "secondary" }, suggest: ["buttress"] } },
      { strategy: "An arcaded forecourt of small domed bays in front, with slender pencil minarets at its corners.", goal: "The court prepares the entry on axis; minarets mark the precinct.", apply: { suggest: ["courtyard", "arcade", "minaret"] } },
    ]),
  p("sultan-ahmed", "Sultan Ahmed Mosque", "Q80541", "Istanbul, Türkiye", "1609–1616", ["mosque"], ["ottoman"], "mediterranean",
    ["centralised-organisation", "symmetry", "hierarchy"], ["hemispherical-dome", "half-dome", "minaret", "courtyard", "arcade"], ["stone", "lead"], [
      { strategy: "A central dome on four semidomes, one on each side, with smaller domes at the corners.", goal: "A fully symmetrical cascade in four directions.", apply: { sides: ALL_SIDES, suggest: ["half-dome"] } },
      { strategy: "Six minarets with several balconies each around the prayer hall and its forecourt.", goal: "A distinctive skyline of vertical markers.", apply: { suggest: ["minaret"] } },
    ]),
  p("selimiye", "Selimiye Mosque", "Q184534", "Edirne, Türkiye", "1568–1575", ["mosque"], ["ottoman"], "temperate",
    ["centralised-organisation", "symmetry"], ["hemispherical-dome", "minaret", "buttress", "courtyard"], ["stone", "lead"], [
      { strategy: "One great dome on eight piers, with four very tall fluted minarets at the corners of the prayer hall.", goal: "A single unified interior and an emphatic vertical frame.", apply: { suggest: ["minaret"] } },
    ]),
  p("hagia-sophia", "Hagia Sophia", "Q12506", "Istanbul, Türkiye", "532–537", ["church", "mosque"], ["byzantine"], "mediterranean",
    ["centralised-organisation", "axis"], ["hemispherical-dome", "pendentive", "half-dome", "buttress"], ["brick", "stone", "plaster"], [
      { strategy: "A ribbed dome with a ring of windows at its base, on pendentives, between two great semidomes.", goal: "A vast centralised space on a longitudinal axis.", apply: { suggest: ["pendentive", "half-dome"] } },
      { strategy: "Massive external buttresses against the flanks.", goal: "Resists the dome's thrust.", apply: { suggest: ["buttress"] } },
    ]),
  p("kairouan-mosque", "Great Mosque of Kairouan", "Q1255269", "Kairouan, Tunisia", "670, rebuilt 9th century", ["mosque"], ["islamic", "moorish"], "hot-arid",
    ["courtyard-organisation", "axis"], ["courtyard", "hypostyle-hall", "arcade", "horseshoe-arch", "tower", "buttress"], ["stone"], [
      { strategy: "A walled court with arcades, a hypostyle prayer hall of many columns and a square, stepped minaret on the axis.", goal: "A fortress-like enclosure around a shaded hall.", apply: { suggest: ["hypostyle-hall", "horseshoe-arch"] } },
    ]),
  p("ibn-tulun", "Mosque of Ibn Tulun", "Q915413", "Cairo, Egypt", "876–879", ["mosque"], ["islamic"], "hot-arid",
    ["courtyard-organisation"], ["courtyard", "arcade", "pointed-arch", "crenellation"], ["brick", "plaster"], [
      { strategy: "A large square court ringed by pointed-arch arcades on brick piers, the walls topped by openwork cresting.", goal: "Uniform repetition around a vast open court.", apply: { sides: ALL_SIDES, suggest: ["arcade", "crenellation"] } },
    ]),
  p("alhambra", "Alhambra", "Q47476", "Granada, Spain", "13th–14th centuries", ["palace"], ["moorish"], "mediterranean",
    ["courtyard-organisation", "axis"], ["courtyard", "arcade", "muqarnas", "multifoil-arch"], ["plaster", "tile"], [
      { strategy: "Rooms grouped round courts with long pools, edged by arcades of slender columns and stilted arches.", goal: "Cool, shaded, introverted spaces centred on water.", apply: { suggest: ["courtyard", "arcade"] } },
      { strategy: "Carved stucco and muqarnas vaults concentrated inside, plain outer walls.", goal: "Richness is kept for the interior.", apply: { sides: { left: "plain", right: "plain", rear: "plain" } } },
    ]),

  // ---------------------------------------------------------------- Classical and Neoclassical
  p("parthenon", "Parthenon", "Q10288", "Athens, Greece", "447–432 BCE", ["temple"], ["classical-greek"], "mediterranean",
    ["symmetry", "rhythm", "proportion"], ["plinth", "colonnade", "doric", "entablature", "pediment", "frieze"], ["marble"], [
      { strategy: "A peripteral Doric colonnade on a three-stepped base, eight columns on the ends and seventeen along each side.", goal: "One continuous colonnade gives every side the same order.", apply: { sides: ALL_SIDES, suggest: ["colonnade", "plinth"] } },
      { strategy: "An entablature of architrave, triglyph frieze and cornice, with a pediment over each end.", goal: "The order ends in a horizontal crown and gabled ends.", apply: { suggest: ["entablature", "pediment"] } },
    ]),
  p("maison-carree", "Maison Carrée", "Q677659", "Nîmes, France", "c. 16 BCE", ["temple"], ["classical-roman"], "mediterranean",
    ["axis", "symmetry", "hierarchy"], ["podium", "portico", "corinthian", "entablature", "pediment", "pilaster"], ["stone"], [
      { strategy: "A deep Corinthian portico on a high podium, reached by a front stair; the cella walls continue the order as engaged half-columns.", goal: "Frontality: one approach, while the sides keep the rhythm.", apply: { sides: { left: "continue", right: "continue", rear: "continue" }, suggest: ["portico", "pilaster"] } },
    ]),
  p("pantheon-rome", "Pantheon", "Q99309", "Rome, Italy", "c. 113–125", ["temple"], ["classical-roman"], "mediterranean",
    ["centralised-organisation", "axis"], ["portico", "corinthian", "pediment", "rotunda", "hemispherical-dome"], ["granite", "concrete", "marble"], [
      { strategy: "A columned portico with a pediment in front of a drum-like rotunda roofed by a coffered dome with an oculus.", goal: "A rectilinear entrance to a centralised domed volume.", apply: { sides: { left: "plain", right: "plain", rear: "plain" }, suggest: ["portico", "rotunda"] } },
    ]),
  p("pantheon-paris", "Panthéon", "Q188856", "Paris, France", "1758–1790", ["church", "monument"], ["neoclassical"], "temperate",
    ["symmetry", "centralised-organisation", "hierarchy"], ["portico", "corinthian", "pediment", "dome-drum", "colonnade", "hemispherical-dome"], ["stone"], [
      { strategy: "A Greek-cross plan with a Corinthian portico, and a dome over the crossing on a drum ringed by a colonnade.", goal: "Classical portico below, a centralised crown above.", apply: { suggest: ["dome-drum", "colonnade"] } },
    ]),
  p("us-capitol", "United States Capitol", "Q54109", "Washington, D.C., United States", "1793–1863", ["civic"], ["neoclassical"], "temperate",
    ["symmetry", "hierarchy", "axis"], ["hemispherical-dome", "dome-drum", "colonnade", "portico", "pediment"], ["stone", "metal"], [
      { strategy: "A central dome on a peristyle drum over a block with matching wings, each with a pedimented portico.", goal: "Strict bilateral symmetry about a dominant centre.", apply: { sides: { left: "secondary", right: "secondary", rear: "mirror" }, suggest: ["portico"] } },
    ]),
  p("altes-museum", "Altes Museum", "Q156722", "Berlin, Germany", "1823–1830", ["museum"], ["neoclassical"], "temperate",
    ["symmetry", "rhythm"], ["colonnade", "ionic", "plinth", "rotunda", "entablature"], ["limestone", "plaster"], [
      { strategy: "A long Ionic colonnade across the whole front, raised on a podium with a central stair; plain flanks.", goal: "A single unbroken civic front facing a square.", apply: { sides: { left: "secondary", right: "secondary", rear: "secondary" }, suggest: ["colonnade", "plinth"] } },
    ]),
  p("lincoln-memorial", "Lincoln Memorial", "Q213559", "Washington, D.C., United States", "1914–1922", ["monument"], ["neoclassical", "classical-greek"], "temperate",
    ["symmetry", "repetition"], ["colonnade", "doric", "plinth", "entablature"], ["marble"], [
      { strategy: "A Doric peristyle all round on a stepped base, with a flat attic instead of a pediment and the entrance on the long side.", goal: "A temple form turned to face its approach.", apply: { sides: ALL_SIDES, suggest: ["colonnade"] } },
    ]),
  p("monticello", "Monticello", "Q199618", "Virginia, United States", "1768–1809", ["house"], ["neoclassical"], "temperate",
    ["symmetry", "centralised-organisation"], ["portico", "dome-drum", "hemispherical-dome", "pediment"], ["brick", "timber"], [
      { strategy: "A brick house with a pedimented portico and a low octagonal dome over the centre.", goal: "Palladian symmetry at domestic scale.", apply: { suggest: ["portico"] } },
    ]),

  // ---------------------------------------------------------------- Gothic
  p("notre-dame-paris", "Notre-Dame de Paris", "Q2981", "Paris, France", "1163–1345", ["church"], ["gothic"], "temperate",
    ["symmetry", "axis", "hierarchy", "rhythm"], ["tower", "pointed-arch", "tracery", "flying-buttress", "pinnacle", "spire", "ribbed-vault"], ["stone"], [
      { strategy: "A west front of three deep portals, a rose window and two square towers.", goal: "The entrance front is the composition's summary.", apply: { suggest: ["tower", "tracery"] } },
      { strategy: "Nave bays repeated along both flanks, each with a tall window between buttresses, flying buttresses round the apse.", goal: "Structure carried outside so the walls can open into glass.", apply: { sides: { left: "continue", right: "continue", rear: "secondary" }, suggest: ["flying-buttress", "pinnacle"] } },
    ]),
  p("cologne-cathedral", "Cologne Cathedral", "Q4176", "Cologne, Germany", "1248–1880", ["church"], ["gothic"], "temperate",
    ["symmetry", "hierarchy", "rhythm"], ["spire", "pinnacle", "flying-buttress", "tracery", "pointed-arch"], ["stone"], [
      { strategy: "Twin openwork spires over the west front; every buttress ends in a crocketed pinnacle.", goal: "Overwhelming verticality.", apply: { suggest: ["spire", "pinnacle"] } },
    ]),
  p("salisbury-cathedral", "Salisbury Cathedral", "Q390150", "Salisbury, United Kingdom", "1220–1258", ["church"], ["gothic"], "temperate",
    ["axis", "hierarchy"], ["spire", "lancet-arch", "buttress"], ["stone"], [
      { strategy: "Long cross-shaped plan of uniform lancet windows, crowned by one tall spire over the crossing.", goal: "A single vertical accent over a low, horizontal body.", apply: { sides: { left: "continue", right: "continue", rear: "secondary" }, suggest: ["spire", "lancet-arch"] } },
    ]),
  p("reims-cathedral", "Reims Cathedral", "Q206823", "Reims, France", "1211–1345", ["church"], ["gothic"], "temperate",
    ["symmetry", "hierarchy"], ["tracery", "pinnacle", "flying-buttress", "pointed-arch"], ["stone"], [
      { strategy: "Portals with gabled hoods, bar tracery in the windows and figure-filled pinnacles on every buttress.", goal: "The façade becomes a screen of sculpture and glass.", apply: { suggest: ["tracery", "pinnacle"] } },
    ]),
  p("milan-cathedral", "Milan Cathedral", "Q18068", "Milan, Italy", "1386–1965", ["church"], ["gothic"], "temperate",
    ["rhythm", "repetition"], ["pinnacle", "flying-buttress", "tracery", "spire"], ["marble"], [
      { strategy: "A forest of slender marble pinnacles along every roof edge and buttress.", goal: "A lace-like silhouette.", apply: { suggest: ["pinnacle"] } },
    ]),

  // ---------------------------------------------------------------- Art Deco and modern towers
  p("chrysler-building", "Chrysler Building", "Q11274", "New York, United States", "1928–1930", ["office-tower"], ["art-deco"], "temperate",
    ["terraced-massing", "hierarchy", "symmetry"], ["setback", "spire", "pilaster"], ["stone", "metal", "bronze"], [
      { strategy: "A tower stepping back in stages, crowned by a terraced crown of radiating arches and a needle spire.", goal: "The top is the building's emblem.", apply: { sides: ALL_SIDES, suggest: ["setback", "spire"] } },
    ]),
  p("empire-state-building", "Empire State Building", "Q9188", "New York, United States", "1930–1931", ["office-tower"], ["art-deco"], "temperate",
    ["terraced-massing", "symmetry", "rhythm"], ["setback", "podium", "pilaster", "spire"], ["limestone", "metal"], [
      { strategy: "A five-storey base, then setbacks to a slender shaft of continuous vertical piers between recessed window strips.", goal: "Height is emphasised and the street wall kept.", apply: { sides: ALL_SIDES, suggest: ["setback", "pilaster"] } },
    ]),
  p("rockefeller-center", "Rockefeller Center", "Q11277", "New York, United States", "1930–1939", ["office-tower"], ["art-deco"], "temperate",
    ["terraced-massing", "rhythm"], ["setback", "pilaster"], ["limestone"], [
      { strategy: "A thin slab with setbacks on its narrow ends, faced in limestone piers with recessed spandrels.", goal: "A slender vertical slab rather than a bulky block.", apply: { suggest: ["setback"] } },
    ]),
  p("seagram-building", "Seagram Building", "Q737484", "New York, United States", "1954–1958", ["office-tower"], ["international-style", "modernism"], "temperate",
    ["rhythm", "repetition", "symmetry"], ["curtain-wall", "mullion", "podium"], ["bronze", "glass", "granite"], [
      { strategy: "A plain prism set back behind a plaza, its curtain wall ruled by applied bronze I-section mullions.", goal: "Order and proportion from a repeated module.", apply: { sides: ALL_SIDES, suggest: ["curtain-wall", "mullion"] } },
    ]),

  // ---------------------------------------------------------------- Brutalist and late modern
  p("barbican-estate", "Barbican Estate", "Q2319878", "London, United Kingdom", "1965–1982", ["apartment-block", "cultural-centre"], ["brutalism"], "temperate",
    ["terraced-massing", "repetition"], ["exposed-concrete", "balcony", "podium"], ["concrete"], [
      { strategy: "Bush-hammered concrete blocks on a raised podium, each floor a continuous balcony with a solid upstand.", goal: "Deep shadow lines and private outdoor space on every floor.", apply: { sides: ALL_SIDES, suggest: ["balcony", "exposed-concrete"] } },
    ]),
  p("habitat-67", "Habitat 67", "Q1032248", "Montreal, Canada", "1967", ["apartment-block"], ["brutalism"], "cold",
    ["modular-organisation", "clustered-organisation", "additive-transformation"], ["cantilever", "exposed-concrete"], ["concrete"], [
      { strategy: "Prefabricated concrete boxes stacked in offset, so each roof is the garden of the unit above.", goal: "Houses with gardens at urban density.", apply: { suggest: ["cantilever"] } },
    ], true),
  p("salk-institute", "Salk Institute for Biological Studies building", "Q128635401", "La Jolla, United States", "1959–1965", ["school"], ["brutalism"], "mediterranean",
    ["symmetry", "axis", "courtyard-organisation"], ["courtyard", "exposed-concrete"], ["concrete", "timber"], [
      { strategy: "Two mirrored laboratory blocks either side of a bare travertine court with a water channel on its axis; study towers with angled teak panels face the court.", goal: "A frame on the horizon and views for every study.", apply: { sides: { left: "secondary", right: "secondary", rear: "mirror" }, suggest: ["courtyard"] } },
    ], true),
  p("unite-marseille", "Unité d'Habitation de Marseille", "Q2587975", "Marseille, France", "1947–1952", ["apartment-block"], ["brutalism", "modernism"], "mediterranean",
    ["modular-organisation", "repetition"], ["brise-soleil", "balcony", "exposed-concrete"], ["concrete"], [
      { strategy: "A slab raised on massive pilotis, every façade a grid of deep loggias acting as brise-soleil, with a roof terrace.", goal: "Sun control and private outdoor rooms in a repeated module.", apply: { sides: { left: "secondary", right: "secondary", rear: "mirror" }, suggest: ["brise-soleil", "balcony"] } },
    ]),
  p("iim-ahmedabad", "Indian Institute of Management Ahmedabad building", "Q128800442", "Ahmedabad, India", "1962–1974", ["school"], ["brutalism", "climate-responsive"], "hot-arid",
    ["courtyard-organisation", "solid-and-void"], ["courtyard", "exposed-concrete"], ["brick", "concrete"], [
      { strategy: "Massive brick walls pierced by large circular and arched voids, deep shaded porches and courts between blocks.", goal: "Shade and cross-ventilation in a hot, dry climate.", apply: { suggest: ["courtyard"] } },
    ]),
  p("geisel-library", "Geisel Library", "Q962291", "San Diego, United States", "1970", ["school"], ["brutalism", "futuristic"], "mediterranean",
    ["terraced-massing", "contrast"], ["cantilever", "exposed-concrete", "curtain-wall"], ["concrete", "glass"], [
      { strategy: "Stepped, widening glass floors cantilevered on angled concrete piers above a narrow base.", goal: "A light upper mass floating over the campus.", apply: { sides: ALL_SIDES, suggest: ["cantilever"] } },
    ], true),

  // ---------------------------------------------------------------- Modern, organic and freeform
  p("villa-savoye", "Villa Savoye", "Q940746", "Poissy, France", "1928–1931", ["house"], ["modernism"], "temperate",
    ["grid-organisation", "solid-and-void"], ["curtain-wall"], ["render", "concrete"], [
      { strategy: "A white box raised on thin columns, with a continuous horizontal window band on every side and a roof garden.", goal: "A free façade independent of the structure.", apply: { sides: ALL_SIDES } },
    ], true),
  p("fallingwater", "Fallingwater", "Q463179", "Pennsylvania, United States", "1936–1939", ["house"], ["organic"], "temperate",
    ["asymmetry", "offset-volumes", "contrast"], ["cantilever", "balcony"], ["concrete", "stone", "glass"], [
      { strategy: "Horizontal concrete terraces cantilevered in different directions from a vertical stone core.", goal: "The house extends into the landscape it sits over.", apply: { suggest: ["cantilever", "balcony"] } },
    ], true),
  p("sydney-opera-house", "Sydney Opera House", "Q45178", "Sydney, Australia", "1959–1973", ["cultural-centre"], ["organic", "futuristic"], "mediterranean",
    ["repetition", "contrast"], ["shell-structure", "podium"], ["concrete", "tile"], [
      { strategy: "Tiled shell vaults cut from a common sphere, set on a massive stepped podium.", goal: "A sculptural roof visible from all sides of the harbour.", apply: { suggest: ["shell-structure", "podium"] } },
    ], true),
  p("lotus-temple", "Lotus Temple", "Q940843", "New Delhi, India", "1986", ["temple"], ["organic", "contemporary"], "hot-arid",
    ["radial-organisation", "symmetry"], ["shell-structure"], ["marble", "concrete"], [
      { strategy: "Three rings of marble-clad concrete petals in nine-fold symmetry, with pools around the base.", goal: "A radial form with no single front.", apply: { sides: ALL_SIDES, suggest: ["shell-structure"] } },
    ], true),
  p("notre-dame-du-haut", "Notre Dame du Haut", "Q638250", "Ronchamp, France", "1950–1955", ["church"], ["organic", "modernism"], "temperate",
    ["asymmetry", "contrast"], ["shell-structure", "curved-wall"], ["concrete", "render"], [
      { strategy: "Thick, curved white walls pierced by small deep-splayed windows, under an upturned dark concrete roof.", goal: "Every side is different and reads as sculpture.", apply: { sides: { left: "plain", right: "secondary", rear: "secondary" } } },
    ], true),
  p("walt-disney-concert-hall", "Walt Disney Concert Hall", "Q474326", "Los Angeles, United States", "1999–2003", ["cultural-centre"], ["deconstructivism"], "mediterranean",
    ["asymmetry", "intersecting-forms"], ["parametric-envelope"], ["metal"], [
      { strategy: "Curving stainless-steel panels wrap a hall box like sails.", goal: "A continuous sculptural skin over a functional core.", apply: { suggest: ["parametric-envelope"] } },
    ], true),
  p("heydar-aliyev-center", "Heydar Aliyev Cultural Center", "Q43928", "Baku, Azerbaijan", "2007–2012", ["cultural-centre"], ["parametricism"], "temperate",
    ["spatial-continuity", "double-curved-surface"], ["parametric-envelope", "shell-structure"], ["concrete", "glass"], [
      { strategy: "One continuous white surface folds from the ground plaza into walls and roof, with glazing set into its folds.", goal: "No break between landscape and building.", apply: { suggest: ["shell-structure"] } },
    ]),
  p("turning-torso", "Turning Torso", "Q206435", "Malmö, Sweden", "2001–2005", ["apartment-block"], ["deconstructivism", "contemporary"], "temperate",
    ["twisted-form", "modular-organisation"], ["exoskeleton"], ["metal", "glass"], [
      { strategy: "Nine five-storey cubes, each rotated about a central core so the whole turns 90°, braced by an external steel spine.", goal: "A twist built from repeated floors.", apply: { suggest: ["exoskeleton"] } },
    ]),
  p("cayan-tower", "Cayan Tower", "Q391648", "Dubai, United Arab Emirates", "2006–2013", ["apartment-block"], ["contemporary"], "hot-arid",
    ["twisted-form"], ["brise-soleil", "curtain-wall"], ["glass", "metal"], [
      { strategy: "Each floor rotates slightly on the one below, 90° over the height, with perforated screens shading the glazing.", goal: "A helical form that also shades itself.", apply: { suggest: ["brise-soleil"] } },
    ]),
  p("shanghai-tower", "Shanghai Tower", "Q18547", "Shanghai, China", "2008–2015", ["office-tower"], ["contemporary", "sustainable"], "hot-humid",
    ["twisted-form", "tapered-form"], ["double-skin-facade", "curtain-wall"], ["glass", "metal"], [
      { strategy: "A tapering, twisting outer glass skin wrapped round a cylindrical inner tower, with atria between.", goal: "Reduced wind load and a buffer zone for climate control.", apply: { suggest: ["double-skin-facade"] } },
    ]),
  p("30-st-mary-axe", "30 St Mary Axe", "Q191161", "London, United Kingdom", "2001–2004", ["office-tower"], ["high-tech"], "temperate",
    ["tapered-form", "radial-organisation"], ["diagrid", "curtain-wall"], ["glass", "metal"], [
      { strategy: "A rounded, tapering tower carried by a perimeter diagrid, glazed in spiralling bands.", goal: "Efficient structure and less wind at street level.", apply: { sides: ALL_SIDES, suggest: ["diagrid"] } },
    ]),
  p("lloyds-building", "Lloyd's building", "Q1814818", "London, United Kingdom", "1978–1986", ["office-tower"], ["high-tech"], "temperate",
    ["contrast"], ["exoskeleton", "atrium"], ["metal", "glass", "concrete"], [
      { strategy: "Stairs, lifts and services hung outside on the corners in steel towers, round a central atrium.", goal: "Flexible open floors and an expressive exterior.", apply: { suggest: ["exoskeleton", "atrium"] } },
    ]),
  p("konark-sun-temple", "Konark Sun Temple", "Q752091", "Konark, India", "c. 1250", ["temple"], ["vernacular"], "hot-humid",
    ["axis", "terraced-massing"], ["plinth", "pedestal"], ["stone"], [
      { strategy: "A temple raised on a high carved plinth, its pyramidal hall roof rising in stepped tiers.", goal: "A stepped silhouette read as a chariot of the sun.", apply: { suggest: ["plinth"] } },
    ]),
  // ---------------------------------------------------------------- Large-span transit, civic, and cultural precedents
  p("stansted-terminal", "Stansted Airport Terminal", "Q1522670", "Essex, United Kingdom", "1991", ["airport-terminal"], ["high-tech"], "temperate",
    ["grid-organisation", "modular-system"], ["branching-canopy", "curtain-wall", "concourse", "daylighting"], ["metal", "glass"], [
      { strategy: "A single clear-span concourse hall under a grid of branching tree columns carrying shallow roof domes with central skylights, all services kept in the undercroft.", goal: "Unobstructed passenger wayfinding and even natural daylight.", apply: { sides: ALL_SIDES, suggest: ["branching-canopy", "curtain-wall"] } },
    ]),
  p("liege-guillemins", "Liège-Guillemins Railway Station", "Q643292", "Liège, Belgium", "2009", ["railway-station"], ["futuristic", "contemporary"], "temperate",
    ["linear-organisation", "spatial-continuity"], ["truss", "shell-structure", "concourse", "daylighting"], ["metal", "glass", "concrete"], [
      { strategy: "A monumental arched canopy of repetitive steel-and-glass ribs spanning seamlessly over platforms and underpass concourse without conventional façade walls.", goal: "Unifies platforms with the city through daylight and structural rhythm.", apply: { suggest: ["truss", "concourse"] } },
    ]),
  p("munich-olympic-stadium", "Olympiastadion Munich", "Q131610", "Munich, Germany", "1972", ["football-stadium"], ["high-tech"], "temperate",
    ["asymmetry", "spatial-continuity"], ["seating-bowl", "cable-net", "landscaped-plaza"], ["concrete", "metal", "glass"], [
      { strategy: "An asymmetric seating bowl nestled into landscaped earth berms, sheltered on the main stand by a sweeping suspended cable-net canopy anchored by tall masts.", goal: "Integrates monumental stadium capacity into parkland while shading the primary stand.", apply: { suggest: ["seating-bowl", "cable-net"] } },
    ]),
  p("barcelona-pavilion", "Barcelona Pavilion", "Q514122", "Barcelona, Spain", "1929", ["exhibition-pavilion"], ["modernism", "international-style"], "mediterranean",
    ["asymmetry", "spatial-continuity", "contrast"], ["plinth", "cantilever", "curtain-wall", "landscaped-plaza"], ["marble", "glass", "metal"], [
      { strategy: "A raised travertine plinth with free-standing stone planes, cruciform steel columns, reflecting pools, and a thin overhanging flat roof slab.", goal: "Flowing, unenclosed space articulated by pure material planes.", apply: { sides: { left: "plain", right: "plain", rear: "plain" }, suggest: ["plinth", "cantilever"] } },
    ]),
  p("centre-pompidou", "Centre Pompidou", "Q178081", "Paris, France", "1977", ["cultural-centre"], ["high-tech", "brutalism"], "temperate",
    ["linear-organisation"], ["exoskeleton", "truss", "curtain-wall", "vertical-core", "atrium"], ["metal", "glass"], [
      { strategy: "An externalised structural steel truss exoskeleton and colour-coded service cores freeing large column-free interior cultural floorplates.", goal: "Maximises interior flexibility by moving structure and circulation outside the envelope.", apply: { suggest: ["exoskeleton", "truss"] } },
    ]),
  p("paimio-sanatorium", "Paimio Sanatorium", "Q1465193", "Paimio, Finland", "1933", ["hospital"], ["modernism"], "cold",
    ["clustered-organisation"], ["setback", "balcony", "vertical-core", "solar-orientation", "daylighting"], ["render", "concrete", "glass"], [
      { strategy: "Narrow splayed wings oriented to sun and views, separating the patient ward wing from treatment, dining, and vertical circulation cores.", goal: "Maximises daylight, fresh air, and quiet clinical zoning.", apply: { suggest: ["vertical-core", "balcony"] } },
    ]),
];

const BY_ID = new Map(PRECEDENTS.map((item) => [item.id, item]));
export const precedent = (id: string) => BY_ID.get(id);

export type PrecedentQuery = {
  styles?: string[]; typology?: string[]; elements?: string[]; principles?: string[]; climate?: Climate; materials?: string[];
};
export type PrecedentMatch = { precedent: Precedent; score: number; reasons: string[] };

/**
 * Precedents ranked by structured overlap with a design: style (3 each), typology (2), climate (1.5), organisation
 * principle (1), element (1), material (0.5). Ties keep library order. Plain arithmetic, so the same design always
 * retrieves the same precedents, and each result says why it was chosen.
 */
export function retrievePrecedents(query: PrecedentQuery, limit = 3): PrecedentMatch[] {
  const overlap = (a: string[] = [], b: string[] = []) => a.filter((x) => b.includes(x));
  const matches = PRECEDENTS.map((item) => {
    const reasons: string[] = [];
    let score = 0;
    const add = (weight: number, what: string, found: string[]) => {
      if (!found.length) return;
      score += weight * found.length;
      reasons.push(`${what}: ${found.join(", ")}`);
    };
    add(3, "style", overlap(query.styles, item.styles));
    add(2, "type", overlap(query.typology, item.typology));
    if (query.climate && query.climate === item.climate) add(1.5, "climate", [item.climate]);
    add(1, "organisation", overlap(query.principles, item.organisation));
    add(1, "elements", overlap(query.elements, item.elements));
    add(0.5, "materials", overlap(query.materials, item.materials));
    return { precedent: item, score, reasons };
  });
  // A precedent must share a style, a type or at least two elements to be relevant at all.
  return matches.filter(({ score, reasons }) => score >= 2 && reasons.length)
    .sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Precedents for free text: the styles, building types and elements it names, plus any styles already known. */
export function precedentsForText(text: string, styles: string[] = [], limit = 2): PrecedentMatch[] {
  const named = findConcepts(text).map(({ concept }) => concept);
  return retrievePrecedents({
    styles: [...new Set([...styles, ...named.filter(({ category }) => category === "style").map(({ id }) => id)])],
    typology: named.filter(({ category }) => category === "typology").map(({ id }) => id),
    principles: named.filter(({ category }) => category === "principle" || category === "form").map(({ id }) => id),
    elements: named.filter(({ category }) => !["style", "typology", "principle", "form"].includes(category)).map(({ id }) => id),
  }, limit);
}

/** The side treatments the best-ranked precedents agree on, for sides a design brief leaves open. */
export function precedentSides(matches: PrecedentMatch[]): Apply["sides"] {
  const out: NonNullable<Apply["sides"]> = {};
  for (const side of ["left", "right", "rear"] as const) {
    for (const { precedent: item } of matches) {
      const chosen = item.strategies.find(({ apply }) => apply?.sides?.[side])?.apply?.sides?.[side];
      if (chosen) { out[side] = chosen; break; }
    }
  }
  return out;
}

/** Elements the precedents pair with this design that it does not yet have: offered, never added. */
export function precedentSuggestions(matches: PrecedentMatch[], present: string[]): { concept: string; from: string[] }[] {
  const out = new Map<string, string[]>();
  for (const { precedent: item } of matches) for (const { apply } of item.strategies) for (const id of apply?.suggest ?? []) {
    if (present.includes(id)) continue;
    out.set(id, [...new Set([...(out.get(id) ?? []), item.name])]);
  }
  return [...out].map(([concept, from]) => ({ concept, from }));
}

/** A compact digest for a Gemini request: the precedents' strategies, a few hundred characters each. */
export function describePrecedents(matches: PrecedentMatch[], maxChars = 1400): string {
  const lines: string[] = [];
  let used = 0;
  for (const { precedent: item, reasons } of matches) {
    const line = `PRECEDENT ${item.name} (${item.place}, ${item.built}; wikidata ${item.wikidata}; matched ${reasons.join("; ")}): `
      + item.strategies.map(({ strategy, goal }) => `${strategy} → ${goal}`).join(" | ");
    if (used + line.length > maxChars) break;
    lines.push(line);
    used += line.length + 1;
  }
  return lines.join("\n");
}
