/** Comparative briefing for the planner. These are design questions, not fixed building generators. */
const PROFILES = [
  { match: /\b(house|residen\w*|villa|bungalow|row house|townhouse)\b/i, envelope: "Use inhabited bays and a sheltered threshold. Align roof and wall spans, and distinguish the public entrance from more private garden openings." },
  { match: /\b(apartment\w*|housing|mixed.use)\b/i, envelope: "Resolve street-level uses and a separate residential entrance. Stack rooms and balconies, read the cores, and distinguish the ground datum from the upper façade rhythm." },
  { match: /\b(school|college|campus|university)\b/i, envelope: "Express teaching bays and a legible common entrance. Tie sheltered circulation, outdoor courts and façade shade to occupied rooms and local weather." },
  { match: /\b(library|reading centre)\b/i, envelope: "Let public arrival and daylit reading spaces shape the frontage. Put controlled openings or deeper bays in quiet stacks and service areas." },
  { match: /\b(museum|gallery|cultural cent\w*|iconic|organic)\b/i, envelope: "Compose approach, threshold and gallery volumes together. Make the load path and shell-to-envelope junction readable, with daylight controlled by the exhibit requirements." },
  { match: /\b(hospital|clinic|medical)\b/i, envelope: "Distinguish public entry and drop-off, emergency access and service fronts. Express repeated patient or consultation bays with daylight and privacy, and coordinate service volumes." },
  { match: /\b(office|skyscraper|tower)\b/i, envelope: "Resolve the lobby and public base, a repeatable occupied bay and a serviced roof or crown. Place façade depth and shading against orientation and primary spans." },
  { match: /\b(mall|cinema|theatre|theater|convention|stadium)\b/i, envelope: "Give large-span volumes a visible structural order. Relate frontage and forecourt to visitor arrivals, queues and exits, and differentiate opaque venue zones from public concourses." },
  { match: /\b(transport|airport|railway|station|terminal)\b/i, envelope: "Show the drop-off and concourse threshold, repetitive long spans, and separate passenger and operational fronts. Use canopies and roof light to clarify movement." },
  { match: /\b(hotel|resort)\b/i, envelope: "Make the public arrival sequence and service access distinct. Repeat guest bays with privacy and views, and orient outdoor rooms and cover to the site." },
  { match: /\b(mosque|religious|church|temple|monument|palace)\b/i, envelope: "Establish procession, courtyard or threshold, dominant volume and subordinate elements. Derive ornament, opening proportions and roof assemblies from the stated tradition." },
  { match: /\b(civic|courthouse|government)\b/i, envelope: "Make the public address and forecourt legible while separating secure routes. Coordinate the entrance hierarchy with the assembly volume and structural bays." },
  { match: /\b(industrial|warehouse|factory|pavilion)\b/i, envelope: "Express the structural span and roof drainage. Locate oversize service openings or public thresholds where the brief calls for them, and resolve the working ground or landscape edge." },
] as const;

export function exteriorGuidance(typology: string) {
  return PROFILES.find(({ match }) => match.test(typology))?.envelope ??
    "Define the public face, entrance, structural bays and roof edges from the use and site. Resolve the ground connection and document assumptions about climate and orientation.";
}
