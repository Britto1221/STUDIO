import type { Concept } from "../schema";

const bowlGuide = "https://football-technology.fifa.com/innovation/stadium-guidelines/general-process-guidelines/design/stadium-bowl";
const venueGuide = "https://legacy.wbdg.org/space-types/auditorium";
const accessGuide = "https://www.access-board.gov/ada/";

export const ASSEMBLY_CONCEPTS: Concept[] = [
  {
    id: "football-stadium", term: "Football stadium", synonyms: ["football ground", "soccer stadium", "stadium"], category: "typology",
    definition: "A field of play surrounded by spectator accommodation and the facilities that support a match.",
    relations: { contains: ["seating-bowl", "concourse", "vomitory"] },
    geometry: { kind: "composition", how: "Lay out the actual field and clearance first, then stepped seating blocks, under-stand circulation, vertical cores and a roof following the stands." },
    check: "Count generated seats. Check views of the near touchline and separate concept routes for the public and teams.",
    limits: "Crowd safety, accessibility, evacuation and structural checks require specialist review.",
    sources: [bowlGuide, accessGuide],
  },
  {
    id: "seating-bowl", term: "Seating bowl", synonyms: ["spectator bowl", "tiered bowl", "stadium bowl"], category: "element",
    definition: "An arrangement of stands around a field or performance area, composed of tiered blocks and their access routes.",
    relations: { partOf: ["football-stadium"], contains: ["seating-block", "vomitory"] },
    geometry: { kind: "composition", how: "Arrange separate seating components around the viewing area; leave regular stepped access gaps and concourse connections. Give upper tiers an independent base and supporting structure." },
    check: "Check front-row clearance, near-field sightlines, paths from blocks to circulation and positions for wheelchair users and companions.",
    sources: [bowlGuide, accessGuide],
  },
  {
    id: "seating-block", term: "Seating block", synonyms: ["spectator seating block", "tiered seating", "stepped seat rows", "raked seating"], category: "element",
    definition: "A group of rows bounded by aisles or walls, with seat placement and floor levels designed together for viewing and access.",
    relations: { partOf: ["seating-bowl", "cinema-auditorium", "performing-arts-theatre"] },
    geometry: { kind: "component", type: "seating", preset: { width: 8, rows: 10, rowSpacing: 0.9, stepHeight: 0.27, aisleWidth: 0.6 } },
    parameters: ["rows", "rowSpacing", "stepHeight", "seatSpacing", "seatWidth", "aisleWidth", "ring", "sweep"],
    placement: "Keep the row fronts toward the viewing area. In a curved block, the plan anchor is the common viewing focus.",
    check: "Leave a clear path from row ends to the aisles. Inspect representative sightlines at low, middle and high rows.",
    limits: "Preset dimensions are illustrative. The primitive provides treads, chairs and edge clearance. Dedicated platforms, stairs, rails and portals remain separate model elements.",
    sources: [bowlGuide, venueGuide, accessGuide],
  },
  {
    id: "vomitory", term: "Vomitory", synonyms: ["vomitorium", "stadium access tunnel", "passage into the stands", "concourse portal into seating"], category: "element",
    definition: "A passage through or below a grandstand that opens onto spectator seating aisles and links them with the concourse.",
    relations: { partOf: ["seating-bowl"], supports: ["seating-block"] },
    geometry: { kind: "native", element: "opening", how: "Align a through-opening in a stand enclosure, a break in the seating components and a passage from the concourse; add a stair where the levels differ." },
    check: "Trace the route through the opening into the spectator aisle. Keep seating and solid slabs clear of that route.",
    sources: [bowlGuide],
  },
  {
    id: "concourse", term: "Concourse", synonyms: ["spectator circulation hall", "stadium concourse", "public circulation spine"], category: "element",
    definition: "A public distribution space linking entrances, destinations and vertical circulation.",
    geometry: { kind: "composition", how: "Connect occupied floor plates with public routes and passage openings, placing stairs, lifts and facilities where visitors can reach them." },
    check: "Follow the public route through each junction and keep service access distinct where required by the brief.",
    sources: [bowlGuide],
  },
  {
    id: "multiplex-cinema", term: "Multiplex cinema", synonyms: ["movie theatre", "multiscreen cinema", "multiplex"], category: "typology",
    definition: "Several enclosed screening halls sharing a public lobby and amenities, with projection, circulation and service accommodation.",
    relations: { contains: ["cinema-auditorium", "concourse"] },
    geometry: { kind: "composition", how: "Group screening halls of different sizes around a public access spine. Model each room, its screen, stepped seating, entrance vestibule and service access separately." },
    check: "Keep routes from the lobby to each hall continuous. Check for unwanted openings into screening rooms.",
    limits: "Acoustic separation and egress design require review beyond the geometry.",
  },
  {
    id: "cinema-auditorium", term: "Cinema auditorium", synonyms: ["screening room", "screening hall", "film auditorium"], category: "element",
    definition: "An enclosed viewing room organised around a projection or large-format display surface.",
    relations: { partOf: ["multiplex-cinema"], contains: ["seating-block"] },
    geometry: { kind: "composition", how: "Place the screen at the low end of the seating. Use a straight or gently fanned seating block facing it, with row breaks for aisles and projection and acoustic elements." },
    check: "Inspect sightlines to the lower screen edge and the view from side seats.",
    sources: [venueGuide, accessGuide],
  },
  {
    id: "performing-arts-theatre", term: "Performing arts theatre", synonyms: ["stage theatre", "live theatre", "playhouse"], category: "typology",
    definition: "A building for live performance with distinct audience and production areas around the stage.",
    relations: { contains: ["seating-block", "proscenium", "concourse"] },
    geometry: { kind: "composition", how: "Join the foyer to orchestra and balcony seating. Model the live stage, side wings and backstage route as their own volumes. Add stagehouse height where flying scenery is needed." },
    check: "Inspect views of the stage from under the balcony. Trace performer and scenery routes separately from audience paths.",
    sources: [venueGuide, accessGuide],
  },
  {
    id: "proscenium", term: "Proscenium", synonyms: ["proscenium opening", "proscenium arch", "stage opening"], category: "element",
    definition: "The framed opening between the audience chamber and the stagehouse in a proscenium theatre.",
    relations: { partOf: ["performing-arts-theatre"] },
    geometry: { kind: "component", type: "gateway", preset: { width: 14, span: 10, height: 8, springing: 6, depth: 0.6, arch: "flat" } },
    placement: "Centre on the stage line. Match the indicated head shape and leave clear space behind the frame for the performance.",
    sources: [venueGuide],
  },
];
