import type { ConstructionPlan } from "@/lib/vision/construction-schema";
import { furnishedLibrary, furnishedResidence } from "./furnished";

type Level = ConstructionPlan["levels"][number];
type Point = Level["perimeter"][number]["at"];
const outline = (x0: number, y0: number, x1: number, y1: number): Point[] =>
  [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const door = (offset: number, width = 1.15, height = 2.15) =>
  ({ kind: "door" as const, offset, width, height, sill: 0 });
const window = (offset: number, width = 2.4, height = 1.7) =>
  ({ kind: "window" as const, offset, width, height, sill: 0.9 });
const partition = (a: Point, b: Point, offset?: number, width?: number) =>
  ({ a, b, thickness: 0.18, ...(offset !== undefined ? { openings: [door(offset, width)] } : {}) });

/** Authored programme and boundaries for the existing five offline studies. Placement is resolved by Studio. */
export function developedStudy(id: string, plan: ConstructionPlan): ConstructionPlan {
  if (id === furnishedResidence.id) {
    const [ground, upper] = plan.levels;
    return { ...plan, levels: [
      { ...ground, perimeter: ground.perimeter.map((edge, i) => i === 0
        ? { ...edge, openings: edge.openings?.map((cut) => cut.kind === "door" ? { ...cut, offset: 4.7 } : cut) }
        : i === 2 ? { ...edge, openings: edge.openings?.map((cut) => cut.kind === "door" ? { ...cut, offset: 4.05, width: 1.2 } : cut) } : edge),
        partitions: [...(ground.partitions ?? []).map((wall, i) => i === 0 ? { ...wall, a: [6, 0] as Point, openings: [door(1.6)] } : wall),
        partition([0, 5.5], [0.15, 5.5]), partition([6, 5], [6, 9], 2.45, 1.1),
        partition([6, 5.5], [12, 5.5], 2.2, 1.3)],
      rooms: [
        { label: "Living room", spaceId: "living", outline: outline(6, 0, 12, 5.5) },
        { label: "Kitchen", spaceId: "kitchen", outline: outline(6, 5.5, 12, 9) },
      ] },
      { ...upper, partitions: [partition([6, 0], [6, 5.9]), partition([0, 5.9], [12, 5.9], 7.8, 1.1),
        partition([3.4, 0], [3.4, 3.25]), partition([0, 3.25], [3.4, 3.25], 1.9, 1.0)],
        rooms: [{ label: "Primary bedroom", spaceId: "primary-bed", outline: outline(6, 0, 12, 5.9) },
          { label: "Bathroom", spaceId: "bathroom", outline: outline(0, 0, 3.4, 3.25) }] },
    ], components: plan.components?.filter(({ label }) => label !== "Dining table and chairs" && label !== "Guest bed") };
  }
  if (id === "O-tropical") {
    const levels = plan.levels.map((level, index): Level => ({
      ...level,
      perimeter: level.perimeter.map((edge, i) => {
        if (i === 0 && index === 1) return { ...edge, openings: [2, 6, 10, 16, 25, 32, 36, 40].map((at) => window(at)) };
        if (i === 2) return { ...edge, openings: [2, 6, 10, 16, 25, 32, 36, 40].map((at) => window(at)) };
        return edge;
      }),
      partitions: [partition([-8, 0], [-8, 9], 1.75, 1.3), partition([8, 0], [8, 9], 1.75, 1.3)],
      rooms: [
        { label: "West classroom", spaceId: `west-${index}`, outline: outline(-22, 0, -8, 9) },
        { label: "East classroom", spaceId: `east-${index}`, outline: outline(8, 0, 22, 9) },
      ],
      ...(index ? { voids: [outline(-2.8, 3.65, 3.7, 5.35)] } : {}),
    }));
    return { ...plan, levels, roof: { ...plan.roof, finish: { material: "metal", color: "#686d69" } },
      siteAreas: [
        { spaceId: "school-approach", label: "Main approach and covered threshold", outline: outline(-3.2, -9.2, 3.2, 0), finish: { material: "limestone" } },
        { spaceId: "outdoor-court-west", label: "Shaded teaching lawn", outline: outline(-19, -8.4, -4.2, -3.55), finish: { material: "grass" } },
        { spaceId: "outdoor-court-east", label: "Shaded outdoor play lawn", outline: outline(4.2, -8.4, 19, -3.55), finish: { material: "grass" } },
      ],
      stairs: [...(plan.stairs ?? []), { name: "Commons stair", from: 0, path: [[-2.45, 4.5], [3.55, 4.5]], width: 1.4 }],
      components: [...(plan.components ?? []), ...[-15.4, 15.4].map((x) => ({
        label: "Lawn shade tree", type: "landscape" as const, shape: "tree" as const, level: 0, at: [x, -6.75] as Point,
        radius: 1.6, height: 4.2, width: 3.2,
      })), ...[0, 1].flatMap((level) => [-8.12, 8.12].map((x) => ({
        label: "Wall-mounted teaching board", type: "fixture" as const, shape: "screen" as const, at: [x, 5.15] as Point,
        level, offset: 1.05, width: 2.55, depth: 0.07, height: 1.12, rotation: 90,
        finish: { material: "render" as const, color: "#edece3" },
      }))), ...[-15, 15].flatMap((x) => [
        { label: "Classroom pendant", type: "fixture" as const, shape: "pendant-light" as const, at: [x - 2.5, 4.4] as Point,
          level: 0, offset: 2.88, width: 0.42, depth: 0.42, height: 0.47 },
        { label: "Classroom pendant", type: "fixture" as const, shape: "pendant-light" as const, at: [x + 2.5, 4.4] as Point,
          level: 0, offset: 2.88, width: 0.42, depth: 0.42, height: 0.47 },
      ])] };
  }
  if (id === furnishedLibrary.id) {
    const [ground] = plan.levels;
    return { ...plan,
      ...(plan.design ? { design: {
        ...plan.design,
        intent: "An L-shaped public library sets daylit reading rooms beside a quieter brick stacks wing; a recessed glazed entry is sheltered by a slim metal canopy facing the limestone forecourt.",
        materialStrategy: "Brick masonry, timber-framed reading windows and a slim metal entry canopy.",
        principles: [...new Set([...plan.design.principles, "hierarchy"])],
      } } : {}),
      siteAreas: [
      { spaceId: "library-forecourt", label: "Library entrance court", outline: outline(7.5, -4.6, 13, 0), finish: { material: "limestone" } },
      { spaceId: "reading-garden", label: "Street reading garden", outline: outline(14.2, -4.6, 24.8, -0.8), finish: { material: "grass" } },
    ], levels: [{
      ...ground,
      perimeter: ground.perimeter.map((edge, i) => i === 0 ? { ...edge, openings: edge.openings?.map((cut) => cut.kind === "door" ? { ...cut, offset: 8.75 } : cut) }
        : i === 2 ? { ...edge, openings: [window(2), window(7), window(11)] }
        : i === 4 ? { ...edge, openings: [window(2), window(7)] } : edge),
      partitions: [partition([12, 0], [12, 10], 3.55, 2.35)],
      rooms: [
        { label: "Reading room", spaceId: "reading", outline: outline(12, 0, 26, 10) },
        { label: "Open stacks and quiet reading", spaceId: "stacks", outline: [[0, 0], [12, 0], [12, 24], [0, 24]] },
      ],
    }], components: (plan.components ?? []).filter(({ type }) => type !== "furniture").concat(
      [15, 19, 23].map((x) => ({ label: "Reading room acoustic fins", type: "fixture", shape: "acoustic-baffle",
        at: [x, 5], level: 0, offset: 6.48, width: 2.8, depth: 6.0, height: 0.52, finish: { material: "timber" } })),
      [15.5, 20, 24.5].map((x) => ({ label: "Reading pendant", type: "fixture", shape: "pendant-light",
        at: [x, 5], level: 0, offset: 3.3, width: 0.58, depth: 0.58, height: 3.7 })),
      [{ label: "Library entry canopy", type: "canopy", level: 0, at: [10.15, -1.45] as Point,
        width: 4.8, depth: 3.5, height: 3.6, thickness: 0.24, slopeDeg: -2, columns: true, count: 2,
        finish: { material: "metal" } }],
    ) };
  }
  if (id === "organic-cultural-centre") {
    const [ground] = plan.levels;
    return { ...plan, levels: [{ ...ground,
      perimeter: ground.perimeter.map((edge, i) => i === 0 ? { ...edge, openings: [{ ...door(11.8, 4.4, 3.3), assembly: "glazed" }] } : edge),
      partitions: [partition([-14, -4], [14, -4], 10.8, 6.4)],
      rooms: [{ label: "Arrival foyer", spaceId: "arrival", outline: outline(-14, -10, 14, -4) },
        { label: "Main exhibition gallery", spaceId: "exhibition", outline: outline(-14, -4, 14, 10) }],
    }], forms: plan.forms?.map((form) => {
      if (form.label === "Stepped Cultural Plaza") return { ...form, offset: -0.3 };
      if (form.label === "Continuous Undulating Roof Shell" && form.profiles) {
        return { ...form, openEnds: true, profiles: form.profiles.map((profile) => ({ ...profile, elevation: 4.58 + profile.elevation * 0.67 })) };
      }
      return form;
    }),
    columns: [[-15, -9], [15, -9], [-15, 8], [15, 8]].map(([x, y]) => ({ at: [x, y], level: 0, radius: 0.24 })) };
  }
  if (id === "multistorey-hospital") {
    const levels = plan.levels.map((level, index): Level => ({
      ...level,
      perimeter: level.perimeter.map((edge, side) => {
        const next = level.perimeter[(side + 1) % level.perimeter.length].at;
        const length = Math.hypot(next[0] - edge.at[0], next[1] - edge.at[1]);
        const bays = Math.floor(length / 4);
        const openings = Array.from({ length: bays }, (_, bay) => window((bay + 0.5) * length / bays - 1.04, 2.08, index ? 1.55 : 1.85));
        if (index === 0 && side === 0) openings.splice(3, 2);
        return { ...edge, finish: { material: index ? "gfrc" : "limestone" },
          openings: index === 0 && side === 0 ? [...openings, { ...door(14.9, 4.2, 3.1), assembly: "glazed" }] : openings };
      }),
    }));
    return { ...plan, levels,
      design: { intent: "A limestone diagnostics base shelters a visible public arrival. Set-back ward volumes repeat shaded patient bays above a court, leaving the ambulance wing a distinct approach.",
        confirmed: [], missing: [], styles: ["contemporary"], principles: ["datum", "hierarchy", "repetition"],
        roofStrategy: "Terraced flat roofs at ward setbacks.", materialStrategy: "Limestone plinth, pale GFRC ward bays, and metal canopy framing.",
        facade: { cornice: "parapet", fins: 0.38, reveal: 0.19 } },
      siteAreas: [
        { label: "Main public arrival court", spaceId: "public-forecourt", outline: outline(10, -9.5, 24, 0), finish: { material: "limestone" } },
        { label: "Ward outlook garden", spaceId: "ward-outlook", outline: outline(26.5, -7.8, 33.2, -0.5), finish: { material: "grass" } },
      ],
      columns: [...(plan.columns ?? []), { at: [11.4, -3.2], level: 0, radius: 0.17 }, { at: [22.6, -3.2], level: 0, radius: 0.17 }],
      components: [...(plan.components ?? []),
        { label: "Garden shade trees", type: "landscape", shape: "tree", level: 0, at: [29.8, -4.3], rotation: 90, count: 2, radius: 1.45, width: 2.9, height: 4.6 }],
      forms: [...(plan.forms ?? []), { label: "Public arrival canopy", role: "canopy", kind: "extrude", level: 0, offset: 4.25, height: 0.24,
        outline: outline(10.7, -4, 23.3, 0.12), finish: { material: "metal" } }] };
  }
  if (id === "interlocking-shell-museum") {
    const [ground] = plan.levels;
    return { ...plan, levels: [{ ...ground, perimeter: ground.perimeter.map((edge, side) => side === 0
      ? { ...edge, openings: [{ ...door(12.2, 3.6, 3.3), assembly: "glazed" }] } : edge) }],
      siteAreas: [{ spaceId: "museum-entry", label: "Gallery entrance apron", outline: outline(-4.2, -14.6, 4.2, -10),
        finish: { material: "concrete" } }],
      forms: plan.forms?.map((form) => /Vault Shell/.test(form.label) ? { ...form, role: "roof" } : form) };
  }
  if (id === "historical-palace") {
    const [ground, upper] = plan.levels;
    const finish = { material: "sandstone" as const };
    return { ...plan, levels: [{ ...ground,
      perimeter: ground.perimeter.map((edge, i) => ({ ...edge, finish,
        openings: i % 2 === 0 ? [window(4, 1.5, 2.3), window(10, 1.5, 2.3), door(16.65, 2.7, 3.4), window(24.5, 1.5, 2.3), window(30.5, 1.5, 2.3)]
          : [window(6, 1.5, 2.3), window(14, 1.5, 2.3), window(23, 1.5, 2.3)] })),
      partitions: [
        { a: [-8, 6], b: [8, 6], thickness: 0.4, finish, openings: [2.2, 6.75, 11.3].map((at) => ({ ...door(at, 2.5, 3.5), kind: "passage" })) },
        { ...partition([-8, 6], [-8, 16], 3.6, 2.1), finish },
        { ...partition([8, 6], [8, 16], 3.6, 2.1), finish },
      ],
      rooms: [{ label: "Court gallery", spaceId: "court-gallery", outline: outline(-8, 6, 8, 16) }],
    }, upper],
    forms: plan.forms?.map((form) => form.label === "Sandstone Terrace Plinth" ? { ...form, offset: -0.45 }
      : form.label === "Courtyard Reflecting Pool" ? { ...form, offset: 0.01 } : form) };
  }
  return plan;
}

export const courthouseStudy = {
  id: "district-courthouse",
  name: "District courthouse",
  sources: 0,
  plan: {
    title: "District courthouse and public forecourt",
    references: [],
    strategy: { typology: "District courthouse", composition: "axial-symmetric", primary: "Public court wing", assemblies: [
      { name: "Public court wing", role: "primary-mass", method: "perimeter-walls" },
      { name: "Entry portico", parent: "Public court wing", role: "circulation", method: "component" },
    ] },
    design: { intent: "An axial public approach passes from a low civic forecourt through a sheltered portico. The raised court volume distinguishes civic rooms from offices and the secure rear threshold.",
      styles: ["contemporary"], principles: ["hierarchy", "axis", "datum"], confirmed: [], missing: [],
      roofStrategy: "Flat roof over the base with raised clerestory bays over courtrooms.",
      materialStrategy: "Limestone public base, metal screens and warm masonry." },
    levels: [
      { name: "Public concourse and offices", height: 4.5, slabThickness: 0.32, perimeter: outline(-17, 0, 17, 19).map((at, i) => ({
        at, thickness: 0.36, finish: { material: "limestone" },
        openings: i === 0 ? [window(2.1), window(7.2), { ...door(15, 4, 3.6), assembly: "glazed" }, window(24.4), window(29.5)]
          : i === 2 ? [window(3.2), door(8, 1.8), window(12), window(23.8), window(29.6)] : [window(2.9), window(8.4), window(13.7)],
      })), partitions: [partition([-17, 7], [17, 7], 15.35, 3.3)],
        rooms: [{ label: "Public arrival foyer", spaceId: "public-arrival", outline: outline(-17, 0, 17, 7) }] },
      { name: "Courtrooms", height: 5.4, slabThickness: 0.32, perimeter: outline(-12, 3.8, 12, 16.2).map((at, i) => ({
        at, thickness: 0.32, finish: { material: "brick" },
        openings: (i % 2 === 0 ? [1.4, 6.5, 11.6, 16.7, 20.3] : [1.8, 5.1, 8.7]).map((x) => ({ ...window(x, 1.75, 1.65), sill: 2.5 })),
      })), voids: [outline(-1.1, 10.5, 5.1, 12.45)] },
    ],
    stairs: [{ name: "Court floor stairs", from: 0, width: 1.45, path: [[-0.9, 11.5], [4.95, 11.5]] }],
    roof: { kind: "flat", pitchDeg: 0, finish: { material: "concrete", color: "#8d8b81" } },
    materials: { floor: "#c4b393", walls: "#e5dcc5", ceiling: "#f2ebe2", roof: "#8d8b81" },
    siteAreas: [{ label: "Public forecourt", spaceId: "forecourt", outline: outline(-8, -11, 8, 0) }],
    components: [
      { label: "Civic portico", assembly: "Entry portico", type: "colonnade", shape: "plain", level: 0, at: [0, -2.4], length: 12.6, height: 3.65, radius: 0.24, count: 4, entablature: 0.28, finish: { material: "limestone" } },
      { label: "Forecourt shade trees", type: "landscape", shape: "tree", level: 0, at: [-10.5, -6], rotation: 90, width: 3.0, radius: 1.5, height: 4.2, count: 2 },
      { label: "Forecourt shade trees east", type: "landscape", shape: "tree", level: 0, at: [10.5, -6], rotation: 90, width: 3.0, radius: 1.5, height: 4.2, count: 2 },
    ],
    forms: [{ label: "Portico roof", assembly: "Entry portico", kind: "extrude", role: "canopy", level: 0, offset: 3.93, height: 0.23,
      outline: outline(-6.9, -3.22, 6.9, 0.1), finish: { material: "concrete" } }],
    assumptions: ["Concept site levels are taken as level. Legal site boundary and street levels are unspecified."],
  } satisfies ConstructionPlan,
};
