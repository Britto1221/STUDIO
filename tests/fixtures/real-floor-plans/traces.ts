// Manual, approximate evaluation traces in source pixels. These are mock provider
// responses for exercising the existing pipeline, never production drawing rules.
type Point = [number, number];
type Trace = { label: string; kind: "room" | "door" | "window" | "stair"; points: Point[] };
type Case = {
  id: string; file: string; width: number; height: number; traces: Trace[];
  calibration?: { room: string; axis: "long" | "short"; metres: number };
  externalThickness?: number; level?: string;
};
const rect = (label: string, x0: number, y0: number, x1: number, y1: number): Trace =>
  ({ label, kind: "room", points: [[x0,y0],[x1,y0],[x1,y1],[x0,y1]] });
const line = (label: string, kind: "door" | "window" | "stair", a: Point, b: Point): Trace =>
  ({ label, kind, points: [a,b] });

export const floorPlanCases: Case[] = [
  {
    id: "a", file: "synthetic-residential-12x8.png", width: 1536, height: 1024,
    calibration: { room: "West bedroom", axis: "long", metres: 4 },
    externalThickness: 0.3,
    traces: [
      rect("West bedroom",168,190,380,375), rect("East bedroom",489,190,694,375),
      rect("Living room",168,375,380,568), rect("Kitchen",489,375,694,568),
      rect("Bathroom",380,190,489,317), rect("Entrance",380,317,489,568),
      line("Bedroom door west","door",[380,326],[380,370]),
      line("Bedroom door east","door",[489,326],[489,370]),
      line("Living door","door",[380,377],[380,423]),
      line("Kitchen door","door",[489,377],[489,423]),
      line("Bathroom door","door",[385,317],[426,317]),
      line("Entrance door","door",[400,568],[463,568]),
      line("West bedroom window","window",[228,190],[325,190]),
      line("East bedroom window","window",[540,190],[637,190]),
      line("Living window","window",[230,568],[325,568]),
      line("Kitchen window","window",[540,568],[637,568]),
      line("West side window","window",[168,246],[168,325]),
      line("East side window","window",[694,246],[694,325]),
    ],
  },
  {
    id: "b", file: "complex-house.jpg", width: 842, height: 569,
    traces: [
      { label:"Eat-in kitchen", kind:"room", points:[[36,130],[95,130],[95,88],[147,28],[241,28],[281,88],[281,162],[295,162],[295,309],[36,309]] },
      { label:"Formal living and dining", kind:"room", points:[[295,162],[533,162],[533,128],[774,128],[774,367],[295,367]] },
      rect("Family",533,367,774,547), rect("Pantry",36,309,176,346),
      { label:"Laundry storage", kind:"room", points:[[36,346],[176,346],[176,445],[155,445],[155,547],[36,547]] },
      rect("Half bath",155,445,295,547),
      { label:"Entrance", kind:"room", points:[[176,309],[295,309],[295,367],[533,367],[533,547],[295,547],[295,445],[176,445]] },
      line("Pantry door","door",[151,309],[175,309]), line("Bath door","door",[199,445],[247,445]),
      line("Family door","door",[573,367],[607,367]), line("Entrance door","door",[375,547],[450,547]),
      line("Kitchen window","window",[36,177],[36,241]), line("Formal window","window",[565,128],[608,128]),
      line("Family window","window",[774,440],[774,482]),
      line("Stair","stair",[433,385],[530,467]),
    ],
  },
  {
    id: "c", file: "tower-house.jpg", width: 1415, height: 1493,
    // The printed scale bar is approximately 231 px per 10 ft. Library is 431 px wide.
    calibration: { room:"Library", axis:"short", metres:431 * 3.048 / 231 },
    traces: [
      rect("Library",127,89,558,730), rect("Dining room",127,730,558,1200),
      rect("Drawing room",558,89,1155,571), rect("Hall",558,571,925,968),
      { label:"Staircase", kind:"stair", points:[[690,1085],[790,1220]] },
      line("Library window","window",[182,89],[320,89]),
      line("Dining window","window",[214,1200],[470,1200]),
      line("Drawing room window","window",[781,89],[939,89]),
      line("Hall door","door",[558,729],[558,816]),
    ],
  },
  {
    id: "d", file: "ramsey-house.png", width: 640, height: 522, level: "First floor",
    // Approximate 20 ft bar spans 105 pixels. Only the drawing's first-floor
    // plan is traced; the second-floor plan on the same sheet is excluded.
    calibration: { room:"Living room", axis:"short", metres:78 * 6.096 / 105 },
    traces: [
      rect("Living room",285,295,363,411), rect("Hall",363,295,416,411),
      rect("Dining room",416,295,491,411), rect("Kitchen",460,202,573,295),
      line("Living door","door",[363,373],[363,387]), line("Dining door","door",[416,373],[416,387]),
      line("Hall entrance","door",[383,411],[398,411]), line("Kitchen door","door",[466,295],[480,295]),
      line("Living window","window",[322,295],[338,295]), line("Dining window","window",[447,411],[464,411]),
      line("Kitchen window","window",[544,295],[559,295]),
      line("Hall stair","stair",[369,365],[369,320]),
    ],
  },
];

export function tracedAnalysis(plan: Case) {
  return {
    imageKind: "floor_plan", drawingType: "Plan", recommendedMode: "render_floor_plan",
    designIntent: "Reconstruct the visible plan. Trace only the portions represented in the manual evaluation trace.",
    requestedChanges: [], relationships: [], scale: { present: Boolean(plan.calibration), note: "See source and trace notes." },
    visibleDimensions: [], uncertainDimensions: [], missingInformation: [], conflicts: [], questions: [],
    preparation: [], visualisationRequirements: [], limitations: [], ignoredInstructions: [],
    sources: [{ imageIndex:0, view:"plan", level:plan.level ?? "Ground floor", sameDrawingAs:null, sameBuildingAs:null, evidence:"Source plan" }],
    elements: plan.traces.map((trace, i) => ({
      id: `trace-${i}`, type:trace.kind, label:trace.label, level:plan.level ?? "Ground floor", imageIndex:0,
      region:null, attributes:[], dimension:null, evidence:"Manually traced evaluation input",
      confidence:"medium", suggestedIntent:"preserve", provenance:"observed",
      shape:{ kind:trace.kind === "room" ? "polygon" : "polyline",
        points:trace.points.map(([x,y]) => [x / plan.width, y / plan.height]),
        center:null, radiusX:null, radiusY:null },
    })),
  };
}
