import type { ConstructionPlan } from "../../../src/lib/vision/construction-schema";
import type { Analysis } from "../../../src/lib/vision/schemas";

type Fixture = {
  id: string;
  inputs: { name: string; drawing: string }[];
  plan: ConstructionPlan;
  truth: { dimensions: [number, number]; walls: number; openings: number; forms: string[]; curved?: boolean };
};
type Edge = ConstructionPlan["levels"][number]["perimeter"][number];
const edge = (at: Edge["at"], params?: Omit<Partial<Edge>, "at">): Edge => ({ at, thickness: 0.2, ...params });
const door = (offset: number) => ({ kind: "door" as const, offset, width: 1.2, height: 2.2, sill: 0, visibleIn: [0] });
const window = (offset: number, source = 0) => ({ kind: "window" as const, offset, width: 1.6, height: 1.45, sill: 0.85, visibleIn: [source] });
const rect = (width: number, depth: number) => [edge([0, 0]), edge([width, 0]), edge([width, depth]), edge([0, depth])];
const front = { source: 0, role: "geometry" as const, side: "front" as const, note: "Front silhouette and entry arrangement." };
const palette = { floor: "#b5a69a", walls: "#e7ddd0", ceiling: "#ede5da", roof: "#3f4c4e" };
const unknown = ["The input does not establish exact wall thickness or unseen interior layout."];
const ground = (perimeter: Edge[], height = 3.2) => ({ name: "Ground floor", height, slabThickness: 0.23, perimeter });
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 420">
  <rect width="640" height="420" fill="#eef0ef"/><path d="M40 346H600" stroke="#636b6b" stroke-width="2"/>${body}</svg>`;

/** Independent hand-authored silhouette drawings plus stubbed model plans. They exercise delivery, not recognition accuracy. */
export const architecturalFixtures: Fixture[] = [
  {
    id: "conventional",
    inputs: [{ name: "cottage-front.png", drawing: svg(
      '<path d="M115 205L320 60l205 145" fill="#495755" stroke="#263637" stroke-width="6"/><path d="M130 199h380v147H130z" fill="#d8c6a9"/><path d="M285 238h63v108h-63" fill="#49352a"/><path d="M165 249h78v59h-78zm234 0h78v59h-78z" fill="#72959e"/>',
    ) }],
    plan: {
      title: "Courtyard cottage", references: [front], materials: palette, assumptions: unknown,
      levels: [ground([
        edge([0, 0], { visibleIn: [0], openings: [window(0.9), door(3.4), window(5.5)] }),
        ...rect(8, 6).slice(1),
      ])],
      roof: { kind: "gable", pitchDeg: 28, slopeAxis: "x", visibleIn: [0] },
    },
    truth: { dimensions: [8, 6], walls: 4, openings: 3, forms: [] },
  },
  {
    id: "curved",
    inputs: [
      { name: "gallery-front.png", drawing: svg('<path d="M114 346V159Q320 102 527 159v187" fill="#91b0b3"/><path d="M114 159Q320 102 527 159M194 140v206m80-219v219m93-219v219m89-206v206" stroke="#33464b" stroke-width="5" fill="none"/><path d="M284 346V240h73v106" fill="#eeeae1"/>') },
      { name: "gallery-rear.png", drawing: svg('<path d="M118 157h407v189H118z" fill="#ddcab1"/><path d="M251 217h135v72H251z" fill="#6b8f99"/><path d="M112 157h420" stroke="#364748" stroke-width="8"/>') },
    ],
    plan: {
      title: "Curved street gallery", references: [front, { source: 1, role: "geometry", side: "rear", note: "Rear wall and window." }],
      materials: palette, assumptions: unknown, roof: { kind: "flat", pitchDeg: 0, visibleIn: [0, 1] },
      levels: [ground([
        edge([0, 0], { glazed: true, curveOffset: 2.2, visibleIn: [0], openings: [door(4.8)] }), edge([12, 0]),
        edge([12, 7], { visibleIn: [1], openings: [window(4.25, 1)] }), edge([0, 7]),
      ], 4)],
    },
    truth: { dimensions: [12, 7], walls: 4, openings: 2, forms: [], curved: true },
  },
  {
    id: "organic",
    inputs: [{ name: "orangerie-front.png", drawing: svg('<path d="M128 240C167 8 474 12 515 240" fill="#ded9ba" stroke="#6b7256" stroke-width="6"/><path d="M138 240Q321 194 506 240v106H138z" fill="#93aaa8"/><path d="M200 227v119m60-131v131m60-134v134m60-131v131m60-119v119" stroke="#496264" stroke-width="4"/>') }],
    plan: {
      title: "Garden orangerie", references: [front], materials: { ...palette, roof: "#c5ad77" }, assumptions: unknown,
      levels: [ground([
        edge([0, 0], { curveOffset: 1.7, glazed: true, visibleIn: [0], openings: [door(4.5)] }),
        edge([10, 0], { curveOffset: 1.4, glazed: true }), edge([10, 7], { curveOffset: 1.7, glazed: true }),
        edge([0, 7], { curveOffset: 1.4, glazed: true }),
      ])],
      roof: { kind: "none", pitchDeg: 0 },
      forms: [{ label: "Orangerie dome", kind: "revolve", role: "roof", center: [5, 3.5],
        profile: [[6.45, 0], [6.2, 0.8], [5.3, 1.7], [3.6, 2.7], [1.8, 3.15], [0, 3.3]], angle: 360, visibleIn: [0] }],
    },
    truth: { dimensions: [10, 7], walls: 4, openings: 1, forms: ["Orangerie dome"], curved: true },
  },
  {
    id: "freeform",
    inputs: [{ name: "library-front.png", drawing: svg('<path d="M96 215Q192 83 329 123T552 72L542 140Q385 231 301 159T96 245Z" fill="#c06f45" stroke="#793f2b" stroke-width="3"/><path d="M121 237l164-51 245-13v173H121z" fill="#d7c0a0"/><path d="M145 260h70v52h-70zm148-12h71v98h-71zm123-18h84v82h-84z" fill="#668d96"/>') }],
    plan: {
      title: "Folded neighbourhood library", references: [front], materials: { ...palette, roof: "#ac6644" }, assumptions: unknown,
      levels: [ground([
        edge([0, 0], { visibleIn: [0], curveOffset: 0.65, openings: [window(0.8), door(4.3), window(7.4)] }),
        edge([11, 0]), edge([11, 6]), edge([7, 8]), edge([0, 7]),
      ], 4.2)],
      roof: { kind: "none", pitchDeg: 0 },
      forms: [
        { kind: "loft", role: "roof", label: "Folded copper roof", visibleIn: [0],
          finish: { material: "copper", color: "#7a6759" }, profiles: [
          { elevation: 0, outline: [[0, -0.7], [11, -0.4], [11.2, 6], [7, 8], [-0.2, 7]] },
          { elevation: 1, outline: [[-0.8, -1], [11.6, -0.2], [11.5, 6.3], [6.2, 8.4], [0.2, 6.9]] },
          { elevation: 2.2, outline: [[1.4, 0.3], [11.2, 0.5], [10.3, 5.4], [6.5, 7.2], [1.5, 6]] },
        ] },
        { kind: "sweep", role: "canopy", label: "Entry ribbon", level: 0, offset: 2.6, visibleIn: [0],
          finish: { material: "metal", color: "#5e5a55" },
          curve: "bezier", points: [[0, 0], [2.5, -1.8], [7, -1.6], [11, 0]], width: 1.1, endWidth: 1.6, height: 0.18 },
      ],
    },
    truth: { dimensions: [11, 8], walls: 5, openings: 3, forms: ["Folded copper roof", "Entry ribbon"], curved: true },
  },
  {
    id: "multistorey",
    inputs: [
      { name: "civic-centre-front.png", drawing: svg('<path d="M85 346V208h167V149h292v197z" fill="#c8b5a0"/><path d="M249 148Q394 31 549 121v29z" fill="#526c6b"/><path d="M264 190h267v78H264zM102 238h133v67H102z" fill="#7e999e"/><path d="M130 347v-54h54v54m202 0v-72h60v72" fill="#685c4e"/>') },
      { name: "civic-centre-rear.png", drawing: svg('<path d="M89 346V155h297v44h161v147z" fill="#b3a79b"/><path d="M90 155Q209 49 385 107v48z" fill="#526c6b"/><path d="M106 182h255v59H106m306 18h102v48H412" fill="#98b3b7"/>') },
    ],
    plan: {
      title: "Hillside civic centre", references: [front, { source: 1, role: "geometry", side: "rear", note: "Rear of the taller wing and low return." }],
      materials: palette, assumptions: unknown,
      levels: [
        { ...ground([
          edge([0, 0], { openings: [{ ...door(2), assembly: "solid", entrySteps: { rise: 0.3, run: 0.8 } }, { ...window(5), recess: 0.05 }], finish: { material: "stone" }, visibleIn: [0] }),
          edge([18, 0], { openings: [window(1.5, 1)], visibleIn: [1] }),
          edge([18, 5]), edge([11, 5]), edge([11, 12], { visibleIn: [1] }), edge([0, 12]),
        ], 3.8), partitions: [
          { a: [7, 0], b: [7, 5], thickness: 0.14, openings: [{ kind: "passage", offset: 1.5, width: 1.8, height: 2.4, sill: 0 }] },
          { a: [0, 8], b: [11, 8], thickness: 0.15, openings: [{ kind: "passage", offset: 5, width: 2.2, height: 2.4, sill: 0 }] },
        ] },
        { name: "Public gallery", height: 3.4, slabThickness: 0.24, perimeter: [
          edge([0.8, 0.8], { glazed: true, curveOffset: 0.75, visibleIn: [0] }),
          edge([10.5, 0.8]), edge([10.5, 11.4], { visibleIn: [1], openings: [window(4, 1)] }), edge([0.8, 11.4]),
        ], voids: [[[1.6, 4], [5, 4], [5, 7.1], [1.6, 7.1]]] },
      ],
      roof: { kind: "none", pitchDeg: 0 },
      stairs: [{ name: "Dogleg public stair", from: 0, path: [[1.95, 2.6], [2.1, 6.1], [4.15, 6.1], [4.15, 4.8]], width: 1 }],
      columns: [{ level: 0, at: [9, 3], radius: 0.22 }, { level: 0, at: [9, 6], radius: 0.22 }],
      pergolas: [{ name: "Courtyard shade", level: 0, path: [[12, 6], [16, 6]], width: 1.6, height: 2.5, visibleIn: [1] }],
      forms: [
        { kind: "loft", role: "roof", label: "Canted gallery roof", visibleIn: [0, 1], finish: { material: "concrete", color: "#516764" }, profiles: [
          { elevation: 0, outline: [[0.6, -0.1], [10.7, -0.1], [10.7, 11.6], [0.6, 11.6]] },
          { elevation: 0.45, outline: [[0.35, -0.35], [11, -0.2], [10.9, 11.75], [0.45, 11.75]] },
          { elevation: 1.8, outline: [[2, 0.6], [9.6, 1.55], [10.2, 10.2], [1.8, 9.1]] },
        ] },
        { kind: "sweep", role: "balcony", label: "Gallery balcony", level: 1, curve: "bezier", points: [[1, 0.72], [3.5, -0.2], [7.4, -0.2], [10.4, 0.72]], width: 1.3, height: 0.22, visibleIn: [0] },
        { kind: "sweep", role: "rail", label: "Balcony guard posts", level: 1, offset: 0.22, curve: "bezier", points: [[1, 0.22], [3.5, -0.7], [7.4, -0.7], [10.4, 0.22]], width: 0.06, height: 1.03, repeat: 0.9, visibleIn: [0] },
        { kind: "sweep", role: "rail", label: "Balcony handrail", level: 1, offset: 1.2, curve: "bezier", points: [[1, 0.22], [3.5, -0.7], [7.4, -0.7], [10.4, 0.22]], width: 0.08, height: 0.06, visibleIn: [0] },
        { kind: "loft", role: "roof", label: "Low wing terrace roof", level: 0, offset: 3.8, profiles: [
          { elevation: 0, outline: [[10.4, 0], [18.15, 0], [18.15, 5.15], [10.4, 5.15]] },
          { elevation: 0.2, outline: [[10.4, 0], [18.15, 0], [18.15, 5.15], [10.4, 5.15]] },
        ] },
        { kind: "sweep", role: "rail", label: "Low wing parapet", level: 0, offset: 4, curve: "polyline",
          points: [[10.7, 0.1], [18, 0.1], [18, 5], [11, 5]], width: 0.18, height: 0.85, visibleIn: [1],
          finish: { material: "stone" } },
      ],
    },
    truth: { dimensions: [18, 12], walls: 12, openings: 6,
      forms: ["Canted gallery roof", "Gallery balcony", "Balcony guard posts", "Balcony handrail", "Low wing terrace roof", "Low wing parapet"], curved: true },
  },
];

export function fixtureAnalysis(fixture: Fixture): Analysis {
  return {
    imageKind: "render", drawingType: "Architectural reference", recommendedMode: "custom",
    designIntent: `Build the complete ${fixture.plan.title.toLowerCase()}.`, requestedChanges: [], elements: [], relationships: [],
    scale: { present: false, note: "" }, visibleDimensions: [], uncertainDimensions: [], missingInformation: [],
    conflicts: [], questions: [], preparation: [], visualisationRequirements: [], limitations: [], ignoredInstructions: [],
    sources: fixture.plan.references.map(({ source, side, note }) => ({
      imageIndex: source, view: "elevation", side, level: "", sameDrawingAs: null, sameBuildingAs: source === 0 ? null : 0, evidence: note,
    })),
    construction: fixture.plan,
  };
}
