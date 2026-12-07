import type { ConstructionPlan } from "@/lib/vision/construction-schema";
import { developedStudy } from "./developed-studies";

/** Exact exterior quality gate requested for the offline Studio checkpoint. */
export const EXTERIOR_ACCEPTANCE_STUDIES = [
  { id: "school-tropical", name: "Climate-responsive tropical school", sourceId: "O-tropical" },
  { id: "public-library", name: "Contemporary public library", sourceId: "P-plan-elevation-furnished" },
  { id: "museum-brutalist", name: "Brutalist museum", sourceId: "N-brutalist" },
  { id: "palace-mughal", name: "Mughal-inspired palace", sourceId: "historical-palace" },
  { id: "mosque-contemporary", name: "Contemporary mosque", sourceId: "F-courtyard" },
  { id: "cultural-centre-organic", name: "Organic cultural centre", sourceId: "organic-cultural-centre" },
  { id: "skyscraper-diagrid", name: "Diagrid skyscraper", sourceId: "R-contemporary-tower" },
  { id: "stadium-football", name: "Developed football stadium", sourceId: "football-stadium" },
  { id: "terminal-airport", name: "Modern airport terminal", sourceId: "airport-terminal" },
  { id: "hospital-contemporary", name: "Contemporary hospital", sourceId: "multistorey-hospital" },
  { id: "residence-courtyard", name: "Luxury courtyard residence", sourceId: "A-residence-furnished" },
  { id: "development-mixed-use", name: "Mixed-use urban development", sourceId: "mixed-use-complex" },
] as const;

export type ExteriorAcceptanceId = (typeof EXTERIOR_ACCEPTANCE_STUDIES)[number]["id"];

const courtyard: [number, number][] = [[3.4, 1.8], [5.9, 1.8], [5.9, 4.8], [3.4, 4.8]];
const courtyardRoof = [
  [[0, 0], [12, 0], [12, 1.8], [0, 1.8]],
  [[0, 4.8], [12, 4.8], [12, 9], [0, 9]],
  [[0, 1.8], [3.4, 1.8], [3.4, 4.8], [0, 4.8]],
  [[5.9, 1.8], [12, 1.8], [12, 4.8], [5.9, 4.8]],
] as const;

/** Prepare accepted fixture variants from existing compiler benchmarks; Studio has no per-typology generator. */
export function exteriorAcceptancePlan(id: ExteriorAcceptanceId, source: ConstructionPlan): ConstructionPlan {
  const entry = EXTERIOR_ACCEPTANCE_STUDIES.find((item) => item.id === id);
  if (!entry) throw new Error(`Unknown exterior acceptance study ${id}`);
  const developed = developedStudy(entry.sourceId, source);

  if (id === "museum-brutalist") {
    const [ground, upper] = developed.levels;
    const front = ground.perimeter[0];
    return {
      ...developed,
      title: entry.name,
      strategy: { ...(developed.strategy ?? { composition: "freeform" as const, primary: "Museum gallery block", assemblies: [
        { name: "Museum gallery block", role: "primary-mass" as const, method: "perimeter-walls" as const },
      ] }), typology: "Brutalist museum and public galleries" },
      design: { ...developed.design!, intent: "A heavy, board-marked gallery block cantilevers over a recessed public entry. Deep concrete fins shade the glazed threshold; quiet, daylit galleries are arranged around the retained core.",
        styles: ["brutalism"], principles: ["solid-and-void", "hierarchy", "contrast"],
        materialStrategy: "Board-marked exposed concrete, recessed low-iron glass and honed dark stone at the threshold." },
      levels: [
        { ...ground, perimeter: ground.perimeter.map((edge, index) => index === 0 ? { ...front, openings: [
          { kind: "door", offset: 14, width: 4, height: 3.4, sill: 0, assembly: "glazed" },
        ] } : edge),
          partitions: [
            { a: [-2, 3], b: [-2, 16], thickness: 0.22, openings: [{ kind: "door", offset: 4.6, width: 1.5, height: 2.2, sill: 0 }] },
            { a: [2, 3], b: [2, 16], thickness: 0.22, openings: [{ kind: "door", offset: 8.4, width: 1.5, height: 2.2, sill: 0 }] },
            { a: [-16, 6], b: [16, 6], thickness: 0.22, openings: [{ kind: "door", offset: 12.2, width: 1.8, height: 2.2, sill: 0 }] },
          ],
          rooms: [
            { label: "Entrance vestibule", spaceId: "entry-gallery", outline: [[-16, 2], [16, 2], [16, 6], [-16, 6]] },
            { label: "Sculpture room", spaceId: "west-gallery", outline: [[-16, 6], [-2, 6], [-2, 16], [-16, 16]] },
            { label: "Art court", spaceId: "central-gallery", outline: [[-2, 6], [2, 6], [2, 16], [-2, 16]] },
            { label: "Painting room", spaceId: "east-gallery", outline: [[2, 6], [16, 6], [16, 16], [2, 16]] },
          ],
        },
        { ...upper, voids: [[[0.7, 9.4], [3.1, 9.4], [3.1, 11.4], [0.7, 11.4]]],
          partitions: [...(upper.partitions ?? []), { a: [3.1, -1], b: [3.1, 19], thickness: 0.22 }], rooms: [
            { label: "Upper collection hall", spaceId: "upper-gallery", outline: [[3.1, -1], [22, -1], [22, 19], [3.1, 19]] },
          ] },
      ],
      siteAreas: [{ spaceId: "museum-forecourt", label: "Museum entry forecourt", outline: [[-10, -9], [10, -9], [10, 2], [-10, 2]], finish: { material: "stone" } }],
      stairs: [{ name: "Museum public stair", from: 0, path: [[0.8, 10.4], [2, 10.4]], width: 1.2 }],
      columns: [...(developed.columns ?? []), { at: [-10, 3], level: 0, radius: 0.38 }, { at: [10, 3], level: 0, radius: 0.38 }],
      components: [...(developed.components ?? []),
        ...[[-9, 8], [-9, 12], [9, 10]].map(([x, y], index) => ({
          type: "furniture" as const, shape: "exhibition-plinth" as const, label: `Museum display plinth ${index + 1}`,
          level: 0, at: [x, y] as [number, number], width: 1.25, depth: 0.62, height: 1.15,
        })),
        ...[[9, 7], [17, 7]].map(([x, y], index) => ({
          type: "furniture" as const, shape: "exhibition-plinth" as const, label: `Upper display plinth ${index + 1}`,
          level: 1, at: [x, y] as [number, number], width: 1.25, depth: 0.62, height: 1.15,
        })),
      ],
    };
  }

  if (id === "skyscraper-diagrid") {
    const strategy: NonNullable<ConstructionPlan["strategy"]> = developed.strategy ?? {
      typology: "Diagrid office tower", composition: "stacked", primary: "Tower",
      assemblies: [{ name: "Tower", role: "primary-mass", method: "perimeter-walls" }],
    };
    const components: NonNullable<ConstructionPlan["components"]> = [...(developed.components ?? [])];
    const stairLanding: [number, number][] = [[4.15, 3.25], [5.85, 3.25], [5.85, 5.15], [4.15, 5.15]];
    const officeOutline: [number, number][] = [[-5.2, -5.8], [7.5, -5.8], [7.5, 3], [-5.2, 3]];
    const officePartitions = [
      { a: [-5.2, -5.8] as [number, number], b: [7.5, -5.8] as [number, number], thickness: 0.12 },
      { a: [7.5, -5.8] as [number, number], b: [7.5, 3] as [number, number], thickness: 0.12 },
      { a: [7.5, 3] as [number, number], b: [-5.2, 3] as [number, number], thickness: 0.12,
        openings: [{ kind: "door" as const, offset: 5.3, width: 1.5, height: 2.2, sill: 0 }] },
      { a: [-5.2, 3] as [number, number], b: [-5.2, -5.8] as [number, number], thickness: 0.12 },
    ];
    const levels = developed.levels.map((level, index) => ({
      ...level,
      ...(index > 0 ? { voids: [...(level.voids ?? []), stairLanding] } : {}),
      ...(index >= 2 && index <= 6 ? {
        partitions: [...(level.partitions ?? []), ...officePartitions],
        rooms: [{ label: `Open-plan office ${index - 1}`, spaceId: `office-floor-${index}`, outline: officeOutline }],
      } : {}),
      ...(index === 0 ? { perimeter: level.perimeter.map((edge, edgeIndex) => edgeIndex === 0 ? {
        ...edge, openings: [{ kind: "door" as const, offset: 15.9, width: 4.2, height: 3.3, sill: 0, assembly: "glazed" as const }],
      } : edge) } : {}),
    }));
    for (const [levelIndex, level] of developed.levels.entries()) {
      if (levelIndex < 2) continue;
      for (let edgeIndex = 0; edgeIndex < level.perimeter.length; edgeIndex++) {
        const a = level.perimeter[edgeIndex].at;
        const b = level.perimeter[(edgeIndex + 1) % level.perimeter.length].at;
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const length = Math.hypot(dx, dz);
        if (length < 2) continue;
        const normal: [number, number] = [dz / length, -dx / length];
        components.push({
          type: "truss", shape: "diagrid", label: `Perimeter diagrid L${levelIndex + 1} E${edgeIndex + 1}`,
          assembly: "Tower perimeter diagrid", level: levelIndex,
          at: [(a[0] + b[0]) / 2 + normal[0] * 0.32, (a[1] + b[1]) / 2 + normal[1] * 0.32],
          rotation: Math.atan2(-dz, dx) * 180 / Math.PI,
          length: length * 0.92, span: length * 0.92, height: level.height, depth: 0.12, count: Math.max(2, Math.min(8, Math.floor(length / 3.2))),
          finish: { material: "metal", color: "#7c878a" },
        } as NonNullable<ConstructionPlan["components"]>[number]);
      }
    }
    return {
      ...developed,
      title: entry.name,
      strategy: { ...strategy, assemblies: [
        ...(strategy.assemblies ?? []),
        { name: "Tower perimeter diagrid", parent: strategy.primary, role: "repetitive-detail", method: "repetition" },
      ] },
      levels,
      stairs: Array.from({ length: levels.length - 1 }, (_, from) => ({
        name: `Tower protected stair ${from + 1}`, from, path: [[-5, 4.2], [5, 4.2]], width: 1.2,
      })),
      forms: [...(developed.forms ?? []), {
        label: "Lift and services core", role: "core", kind: "extrude", level: 0,
        height: levels.reduce((height, level) => height + level.height, 0),
        outline: [[-9, -2], [-6, -2], [-6, 2], [-9, 2]], finish: { material: "concrete", color: "#8d9190" },
      }],
      design: { ...developed.design!, intent: "A turning glazed office tower over a civic stone podium. An exposed steel diagrid carries the perimeter bays and registers the tower's changing orientation; a compact central core organizes the repeated floor plates.",
        styles: ["high-tech", "contemporary"], principles: ["hierarchy", "rhythm", "structural-expression"],
        materialStrategy: "A grounded limestone podium, clear low-iron glazing and a continuous painted-steel diagrid." },
      components,
    };
  }

  if (id === "residence-courtyard") {
    const [ground, upper] = developed.levels;
    const houseFinish = { material: "limestone" as const };
    return {
      ...developed,
      title: entry.name,
      design: { ...(developed.design ?? { intent: "Courtyard house", confirmed: [], missing: [], styles: [], principles: [], roofStrategy: "Open-to-sky court", materialStrategy: "Stone and glass." }),
        intent: "A two-storey stone courtyard house organized around an open planted court. Living and dining spaces open to the garden; bedrooms remain upstairs behind a shaded loggia.",
        styles: ["contemporary"], principles: ["courtyard-organisation", "threshold", "solid-and-void"],
        roofStrategy: "A flat, planted roof returns around the open-to-sky court.", materialStrategy: "Limestone, warm timber screens, shaded glazing and planted court." },
      levels: [
        { ...ground, voids: [...(ground.voids ?? []), courtyard],
          partitions: [...(ground.partitions ?? []),
            { a: [3.4, 1.8], b: [5.9, 1.8], thickness: 0.18, openings: [{ kind: "door", offset: 0.65, width: 1.2, height: 2.1, sill: 0 }] },
            { a: [5.9, 1.8], b: [5.9, 4.8], thickness: 0.18 },
            { a: [5.9, 4.8], b: [3.4, 4.8], thickness: 0.18 },
            { a: [3.4, 4.8], b: [3.4, 1.8], thickness: 0.18 },
          ],
        },
        { ...upper, voids: [...(upper.voids ?? []), courtyard] },
      ],
      roof: { kind: "none", pitchDeg: 0, finish: houseFinish },
      forms: [...(developed.forms ?? []), ...courtyardRoof.map((outline, index) => ({
        label: `Courtyard roof wing ${index + 1}`, kind: "extrude" as const, role: "roof" as const, level: 1, offset: upper.height - 0.18,
        outline: outline.map((point) => [...point] as [number, number]), height: 0.18, finish: houseFinish,
      }))],
      siteAreas: [...(developed.siteAreas ?? []),
        { spaceId: "open-courtyard", label: "Open planted courtyard", level: 0, outline: courtyard, finish: { material: "grass" } },
        { spaceId: "arrival-court", label: "Stone arrival court", outline: [[2, -6], [10, -6], [10, 0], [2, 0]], finish: houseFinish },
      ],
      components: [...(developed.components ?? []),
        { label: "Courtyard olive", type: "landscape", shape: "tree", level: 0, at: [4.05, 3.3], width: 1.3, depth: 1.3, radius: 0.62, height: 3.4, finish: { material: "grass" } },
        { label: "Courtyard water basin", type: "landscape", shape: "water-basin", level: 0, at: [5.25, 3.25], width: 0.6, depth: 1.5, height: 0.24, finish: { material: "stone" } },
      ],
    };
  }

  if (id === "palace-mughal") {
    const [ground, upper] = developed.levels;
    return {
      ...developed,
      title: entry.name,
      levels: [ground, { ...upper, voids: [...(upper.voids ?? []), [[11.1, 8.8], [13.2, 8.8], [13.2, 11.1], [11.1, 11.1]]] }],
      components: (developed.components ?? []).map((component) => component.label === "Durbar dome drum"
        ? { ...component, offset: 3.8 } : component),
      concepts: (developed.concepts ?? []).map((concept) => concept.concept === "chhatri"
        ? { ...concept, offset: 3.8 } : concept),
      stairs: [{ name: "Belvedere stair", from: 0, path: [[8.4, 10], [12.4, 10]], width: 1.15 }],
      design: { ...developed.design!, facade: { cornice: "parapet", reveal: 0.16, plinth: 0.45 } },
    };
  }

  if (id === "stadium-football") {
    const [concourse, upper] = developed.levels;
    const landingVoids: [number, number][][] = [
      [[38.6, -1.6], [41.4, -1.6], [41.4, 1.6], [38.6, 1.6]],
      [[-41.4, -1.6], [-38.6, -1.6], [-38.6, 1.6], [-41.4, 1.6]],
      [[-1.6, 28.6], [1.6, 28.6], [1.6, 31.4], [-1.6, 31.4]],
      [[-1.6, -31.4], [1.6, -31.4], [1.6, -28.6], [-1.6, -28.6]],
    ];
    const paths: [number, number][][] = [
      [[40, -12], [40, 0]], [[-40, 12], [-40, 0]], [[-12, 30], [0, 30]], [[12, -30], [0, -30]],
    ];
    return {
      ...developed,
      title: entry.name,
      levels: [concourse, { ...upper, voids: [...(upper.voids ?? []), ...landingVoids] }],
      stairs: [...(developed.stairs ?? []), ...paths.map((path, index) => ({
        name: `Concourse radial stair ${index + 1}`, from: 0, path, width: 2.2,
      }))],
    };
  }

  if (id === "hospital-contemporary") {
    const [ground, surgery, recovery] = developed.levels;
    const wardPartitions = (level: typeof surgery, west: number, east: number, south: number, north: number): ConstructionPlan["levels"][number] => ({
      ...level,
      partitions: [...(level.partitions ?? []),
        { a: [west, south] as [number, number], b: [east, south] as [number, number], thickness: 0.18,
          openings: [{ kind: "door" as const, offset: (east - west - 1.4) / 2, width: 1.4, height: 2.1, sill: 0 }] },
        { a: [east, south] as [number, number], b: [east, north] as [number, number], thickness: 0.18 },
        { a: [east, north] as [number, number], b: [west, north] as [number, number], thickness: 0.18,
          openings: [{ kind: "door" as const, offset: (east - west - 1.4) / 2, width: 1.4, height: 2.1, sill: 0 }] },
        { a: [west, north] as [number, number], b: [west, south] as [number, number], thickness: 0.18 },
      ],
      rooms: [...(level.rooms ?? []), {
        label: "Three-bed inpatient ward", spaceId: `ward-${String(north).replace(".", "-")}`,
        outline: [[west, south], [east, south], [east, north], [west, north]],
      }],
    });
    const emergencyPartitions = [
      { a: [12, 0] as [number, number], b: [12, 24] as [number, number], thickness: 0.2,
        openings: [{ kind: "door" as const, offset: 4.2, width: 1.5, height: 2.1, sill: 0 }] },
      { a: [23, 0] as [number, number], b: [23, 24] as [number, number], thickness: 0.2,
        openings: [{ kind: "door" as const, offset: 4.2, width: 1.5, height: 2.1, sill: 0 }] },
      { a: [0, 10] as [number, number], b: [12, 10] as [number, number], thickness: 0.18,
        openings: [{ kind: "door" as const, offset: 5.25, width: 1.5, height: 2.1, sill: 0 }] },
      { a: [12, 10] as [number, number], b: [23, 10] as [number, number], thickness: 0.18,
        openings: [{ kind: "door" as const, offset: 4.75, width: 1.5, height: 2.1, sill: 0 }] },
      { a: [23, 10] as [number, number], b: [34, 10] as [number, number], thickness: 0.18,
        openings: [{ kind: "door" as const, offset: 4.75, width: 1.5, height: 2.1, sill: 0 }] },
    ];
    const plan: ConstructionPlan = {
      ...developed,
      title: entry.name,
      levels: [
        { ...ground,
          perimeter: ground.perimeter.map((edge, index) => index === 0 ? { ...edge, openings: [
            { kind: "door" as const, offset: 15.2, width: 3.6, height: 3.2, sill: 0, assembly: "glazed" as const,
              entrySteps: { rise: 0.3, run: 1.2 } },
          ] } : edge),
          partitions: [...(ground.partitions ?? []), ...emergencyPartitions,
            { a: [2, 12] as [number, number], b: [11, 12] as [number, number], thickness: 0.16,
              openings: [{ kind: "door" as const, offset: 3.75, width: 1.5, height: 2.1, sill: 0 }] },
            { a: [11, 12] as [number, number], b: [11, 22] as [number, number], thickness: 0.16 },
            { a: [11, 22] as [number, number], b: [2, 22] as [number, number], thickness: 0.16 },
            { a: [2, 22] as [number, number], b: [2, 12] as [number, number], thickness: 0.16 },
          ],
          rooms: [{ label: "Imaging and diagnostics", spaceId: "diagnostics", outline: [[2, 12], [11, 12], [11, 22], [2, 22]] }],
        }, wardPartitions(surgery, 10, 24, 2.5, 6.8), wardPartitions(recovery, 11, 23, 4.5, 7.8),
      ],
      components: [
        ...(developed.components ?? []),
        { label: "Triage reception counter", type: "furniture", shape: "reception-counter", level: 0, at: [17.5, 2.4], width: 3.4, depth: 0.8, height: 1.05, finish: { material: "timber" } },
        { label: "Emergency waiting seats", type: "furniture", shape: "lounge-chair", level: 0, at: [17.5, 6.4], width: 0.9, depth: 0.9, height: 0.82, count: 4, finish: { material: "tensile-fabric" } },
        { label: "Diagnostic examination bed", type: "furniture", shape: "bed", level: 0, at: [5.5, 17], width: 1.1, depth: 2.2, height: 0.65, finish: { material: "metal" } },
        { label: "South ward beds L2", type: "furniture", shape: "bed", level: 1, at: [17, 4.6], width: 1.0, depth: 2.1, height: 0.65, count: 3, finish: { material: "metal" } },
        { label: "South ward beds L3", type: "furniture", shape: "bed", level: 2, at: [17, 6], width: 1.0, depth: 2.1, height: 0.65, count: 3, finish: { material: "metal" } },
        { label: "Outpatient accessible washroom", type: "fixture", shape: "sanitary-pod", level: 0, at: [5, 21], width: 2.2, depth: 2.2, height: 2.4, finish: { material: "ceramic-tile" } },
      ],
    };
    return plan;
  }

  if (id === "development-mixed-use") {
    const [retail, podium] = developed.levels;
    const forms: NonNullable<ConstructionPlan["forms"]> = [
      ...(developed.forms ?? []),
      { label: "Retail arrival forecourt", kind: "extrude", role: "landscape", level: 0, offset: -0.1,
        outline: [[-10, -23], [10, -23], [10, -14], [-10, -14]], height: 0.1, finish: { material: "stone" } },
      ...Array.from({ length: 7 }, (_, floor) => ({
        label: `Residential tower west spandrel band ${floor + 1}`, kind: "extrude" as const, role: "custom" as const,
        level: 1, offset: 4.2 + (floor + 1) * 4, outline: [[-16.15, -9.15], [-3.85, -9.15], [-3.85, 9.15], [-16.15, 9.15]] as [number, number][],
        height: 0.14, finish: { material: "metal" as const, color: "#7b7770" },
      })),
      ...Array.from({ length: 8 }, (_, floor) => ({
        label: `Office tower east spandrel band ${floor + 1}`, kind: "extrude" as const, role: "custom" as const,
        level: 1, offset: 4.2 + (floor + 1) * 4, outline: [[3.85, -9.15], [16.15, -9.15], [16.15, 9.15], [3.85, 9.15]] as [number, number][],
        height: 0.14, finish: { material: "metal" as const, color: "#65747b" },
      })),
    ];
    const components: NonNullable<ConstructionPlan["components"]> = [
      ...(developed.components ?? []),
      { label: "Residential south solar louver", type: "louver", level: 1, offset: 4.2, at: [-10, -9.2], width: 11.5, height: 28, depth: 0.38, count: 18, shape: "horizontal", finish: { material: "metal", color: "#9a8e7c" } },
      { label: "Office south solar louver", type: "louver", level: 1, offset: 4.2, at: [10, -9.2], width: 11.5, height: 32, depth: 0.42, count: 18, shape: "horizontal", finish: { material: "metal", color: "#697d84" } },
      ...[0, 1, 2].map((index) => ({ label: `Residential balcony ${index + 1}`, type: "balcony" as const, level: 1,
        offset: 8.34 + index * 8, at: [-10, -9.65] as [number, number], width: 9.2, depth: 1.5, height: 1.05, thickness: 0.18,
        shape: "glass" as const, finish: { material: "metal" as const, color: "#444c4e" } })),
      { label: "Retail arrival canopy", type: "canopy", level: 0, at: [0, -14.15], width: 8.5, depth: 2.6, height: 3.45, thickness: 0.2, columns: true, count: 2, finish: { material: "metal", color: "#596b72" } },
      { label: "Podium roof garden trees", type: "landscape", level: 1, offset: 0.2, at: [0, 0], width: 1.8, depth: 1.8, radius: 1.3, height: 4.2, count: 2, finish: { material: "grass" } },
      { label: "Retail concourse seating", type: "furniture", level: 0, at: [0, 5], width: 1.8, depth: 0.9, height: 0.75, count: 2, shape: "bench", finish: { material: "timber" } },
      { label: "Retail information kiosk", type: "fixture", level: 0, at: [0, -4], width: 2.4, depth: 1.2, height: 1.3, shape: "kiosk", finish: { material: "metal" } },
    ];
    const plan: ConstructionPlan = {
      ...developed,
      title: entry.name,
      levels: [
        { ...retail,
          perimeter: retail.perimeter.map((edge, index) => index === 0 ? {
            ...edge, openings: [{ kind: "door" as const, offset: 18.4, width: 3.2, height: 3.3, sill: 0,
              assembly: "glazed" as const, entrySteps: { rise: 0.3, run: 1.2 } }],
          } : edge),
          rooms: [{ label: "Public retail concourse", spaceId: "retail-concourse", outline: [[-20, -14], [20, -14], [20, 14], [-20, 14]] }],
        },
        { ...podium, voids: [...(podium.voids ?? []), [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]]] },
      ],
      stairs: [{ name: "Podium public stair", from: 0, path: [[0, -7], [0, 0]], width: 1.6 }],
      forms,
      components,
    };
    return plan;
  }

  if (id === "mosque-contemporary") {
    const finishFor = (type: string): { material: "metal" | "limestone" | "sandstone"; color?: string } => type === "dome" ? { material: "metal", color: "#657d80" }
      : type === "gateway" || type === "arcade" || type === "colonnade" || type === "drum" ? { material: "limestone" }
      : { material: "sandstone" };
    const forms: NonNullable<ConstructionPlan["forms"]> = [
      ...(developed.forms ?? []),
      { label: "Mosque arrival forecourt", kind: "extrude", role: "landscape", level: 0, offset: -0.08,
        outline: [[2, 12], [38, 12], [38, 29], [2, 29]], height: 0.08, finish: { material: "limestone", color: "#d8d2c7" } },
      ...Array.from({ length: 8 }, (_, row) => ({
        label: `Prayer carpet row ${row + 1}`, kind: "extrude" as const, role: "fixture" as const, level: 0, offset: 0.015,
        outline: [[7, 31.2 + row * 1.75], [33, 31.2 + row * 1.75], [33, 32.15 + row * 1.75], [7, 32.15 + row * 1.75]] as [number, number][],
        height: 0.018, finish: { material: "tensile-fabric" as const, color: "#817c6e" },
      })),
    ];
    const components: NonNullable<ConstructionPlan["components"]> = [
      ...(developed.components ?? []).map((component) => ({ ...component, finish: finishFor(component.type) })),
      { label: "Forecourt shade tree west", type: "landscape", level: 0, at: [4, 18], width: 2.4, depth: 2.4, radius: 1.4, height: 5.2, finish: { material: "grass" } },
      { label: "Forecourt shade tree east", type: "landscape", level: 0, at: [36, 18], width: 2.4, depth: 2.4, radius: 1.4, height: 5.2, finish: { material: "grass" } },
      { label: "Prayer courtyard entry plinth", type: "plinth", level: 0, offset: -0.45, at: [20, 30], width: 18, depth: 2.4, count: 3, stepHeight: 0.15, inset: 0.16, shape: "rectangle", finish: { material: "limestone" } },
    ];
    const plan: ConstructionPlan = {
      ...developed,
      title: entry.name,
      design: { ...(developed.design ?? { intent: "A contemporary mosque organized around a sheltered courtyard, prayer hall and light-reflecting dome.",
        confirmed: [], missing: [], styles: [], principles: [], roofStrategy: "Courtyard arcades and a prayer hall dome.", materialStrategy: "Limestone, light concrete and shaded glazing." }),
        intent: "A contemporary mosque organized around a sheltered courtyard, prayer hall and light-reflecting dome.",
        styles: ["contemporary"], principles: ["courtyard-organisation", "axis", "shelter", "daylight"],
        materialStrategy: "Pale limestone arcades, light-toned walls, shaded glazing and a subdued metal dome.",
        facade: { cornice: "parapet", reveal: 0.18, plinth: 0.45 } },
      materials: { ...developed.materials, floor: "#d8d3c9", walls: "#e2ded5", ceiling: "#f3f0e9", roof: "#d3cec4" },
      forms,
      components,
    };
    return plan;
  }

  return { ...developed, title: entry.name };
}
