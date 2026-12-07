import { describe, expect, it } from "vitest";
import { findConcepts } from "@/lib/architecture/knowledge";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { compileConstruction } from "@/lib/vision/construction";
import type { Geometry } from "@/lib/vision/schemas";

const rectangle = (halfX: number, halfZ: number): [number, number][] => [
  [-halfX, -halfZ], [halfX, -halfZ], [halfX, halfZ], [-halfX, halfZ],
];

const level = (
  height = 8,
  halfX = 8,
  halfZ = 6,
  edgeOverrides: Record<number, Record<string, unknown>> = {},
) => ({
  name: "Ground", height, slabThickness: 0.25,
  perimeter: rectangle(halfX, halfZ).map((at, index) => ({ at, thickness: 0.3, ...edgeOverrides[index] })),
});

const makePlan = (title: string, edits: Record<string, unknown> = {}) => ConstructionPlan.parse({
  title, references: [], levels: [level()], roof: { kind: "flat", pitchDeg: 0 },
  materials: { floor: "#d8d2c6", walls: "#e6e1d6", ceiling: "#f4f1ea", roof: "#555b61" }, assumptions: [],
  ...edits,
});

const hasComponent = (model: Geometry, type: string, shape?: string) => (model.forms ?? []).some((form) =>
  form.kind === "component" && form.component.type === type &&
  (!shape || ("shape" in form.component && form.component.shape === shape)));

type VocabularyStudy = {
  query: string;
  conceptId: string;
  plan: ReturnType<typeof makePlan>;
  verify: (model: Geometry) => boolean;
};

const studies: VocabularyStudy[] = [
  {
    query: "Brutalist cultural building with a cantilever and a deep concrete overhang", conceptId: "cantilever",
    plan: makePlan("Cantilevered mass study", { levels: [level(8, 8, 6), { ...level(6, 10, 6), name: "Upper", height: 6 }] }),
    verify: (model) => (model.slabs?.[1]?.outline ?? []).some(([x]) => Math.abs(x) > 8.1),
  },
  {
    query: "Parametric façade with fins that vary in depth", conceptId: "parametric-envelope",
    plan: makePlan("Parametric fin study", { forms: [{
      label: "Variable façade fins", kind: "sweep", role: "screen", curve: "polyline", points: [[-8, -6], [8, -6]],
      width: 0.18, endWidth: 0.55, height: 6, endHeight: 5, repeat: 1.4,
    }] }),
    verify: (model) => model.forms?.some((form) => form.kind === "sweep" && form.role === "screen" && form.endWidth! > form.width) ?? false,
  },
  {
    query: "Diagrid skyscraper with an external diagonal frame", conceptId: "diagrid",
    plan: makePlan("Diagrid panel study", { levels: [level(18, 8, 6)], concepts: [
      { concept: "diagrid", label: "Exterior diagrid panel", at: [0, -6.4], size: 9, offset: 0 },
    ] }),
    verify: (model) => hasComponent(model, "truss", "diagrid"),
  },
  {
    query: "Double-skin façade with an outer screen and cavity", conceptId: "double-skin-facade",
    plan: makePlan("Double-skin envelope study", {
      levels: [level(8, 8, 6, { 0: { glazed: true } })],
      components: [{ type: "screen", label: "Outer skin", at: [0, -6.45], width: 14, height: 6, depth: 0.12, shape: "grid", cell: 0.9 }],
    }),
    verify: (model) => model.walls.some((wall) => wall.glazed) && hasComponent(model, "screen"),
  },
  {
    query: "Terracotta jaali screen on a shaded façade", conceptId: "jaali",
    plan: makePlan("Terracotta jaali study", { concepts: [
      { concept: "jaali", label: "Terracotta jaali panel", at: [0, -6.25], size: 4, finish: { material: "terracotta" } },
    ] }),
    verify: (model) => hasComponent(model, "screen") && model.elementMaterials?.some(({ material }) => material === "terracotta") === true,
  },
  {
    query: "Tropical modern building with a deep roof overhang", conceptId: "overhang",
    plan: makePlan("Tropical eaves study", { concepts: [
      { concept: "overhang", label: "Deep shaded eaves", at: [0, -6], offset: 8, size: 8 },
    ] }),
    verify: (model) => model.forms?.some((form) => form.kind === "component" && form.component.type === "canopy" && form.component.depth >= 1.5) ?? false,
  },
  {
    query: "Folded plate roof with a faceted section", conceptId: "folded-surface",
    plan: makePlan("Folded plate roof study", { roof: { kind: "none", pitchDeg: 0 }, forms: [{
      label: "Folded roof plate", kind: "sweep", role: "roof", curve: "polyline", points: [[-8, 0], [8, 0]],
      width: 12, height: 2, offset: 8, section: [[-0.5, 0], [-0.25, 0.9], [0, 0.2], [0.25, 1], [0.5, 0]],
    }] }),
    verify: (model) => model.forms?.some((form) => form.kind === "sweep" && form.role === "roof" && (form.section?.length ?? 0) >= 5) ?? false,
  },
  {
    query: "Organic shell roof for a flowing museum", conceptId: "freeform-shell",
    plan: makePlan("Organic shell study", { forms: [{
      label: "Continuous shell roof", kind: "loft", role: "shell", offset: 8, thickness: 0.18, smooth: true, openEnds: true,
      profiles: [
        { elevation: 0, outline: [[-6, 0], [-4, -4], [0, -5], [4, -4], [6, 0], [4, 4], [0, 5], [-4, 4]] },
        { elevation: 3, outline: [[-4, 0], [-2.8, -2.8], [0, -3.5], [2.8, -2.8], [4, 0], [2.8, 2.8], [0, 3.5], [-2.8, 2.8]] },
      ],
    }] }),
    verify: (model) => model.forms?.some((form) => form.kind === "loft" && form.role === "shell" && form.thickness === 0.18) ?? false,
  },
  {
    query: "Gothic hall with a ribbed vault", conceptId: "ribbed-vault",
    plan: makePlan("Ribbed vault study", { concepts: [
      { concept: "ribbed-vault", label: "Gothic ribbed vault", at: [0, 0], size: 8, offset: 8 },
    ] }),
    verify: (model) => model.forms?.some((form) => form.kind === "component" && form.component.type === "vault" && form.component.shape === "ribbed") ?? false,
  },
  {
    query: "Gothic flying buttress carrying a high vault", conceptId: "flying-buttress",
    plan: makePlan("Flying buttress study", { concepts: [
      { concept: "flying-buttress", label: "Flying buttress", at: [0, -6.5] },
    ] }),
    verify: (model) => model.forms?.some((form) => form.kind === "component" && form.component.type === "buttress" && (form.component.flying ?? 0) > 0) ?? false,
  },
  {
    query: "Mughal pishtaq entrance portal", conceptId: "pishtaq",
    plan: makePlan("Pishtaq portal study", { concepts: [
      { concept: "pishtaq", label: "Mughal pishtaq", at: [0, -6.5], size: 8 },
    ] }),
    verify: (model) => model.forms?.some((form) => form.kind === "component" && form.component.type === "gateway" && (form.component.layers ?? 0) >= 2) ?? false,
  },
  {
    query: "Chhatri pavilion above a plinth", conceptId: "chhatri",
    plan: makePlan("Chhatri assembly study", { concepts: [
      { concept: "chhatri", label: "Roof chhatri", at: [0, 0], size: 4 },
    ] }),
    verify: (model) => hasComponent(model, "plinth") && hasComponent(model, "colonnade") && hasComponent(model, "dome"),
  },
  {
    query: "Ottoman-inspired central dome with cascading semidomes", conceptId: "ottoman-dome-assembly",
    plan: makePlan("Ottoman dome assembly study", { concepts: [
      { concept: "ottoman-dome-assembly", label: "Central dome system", at: [0, 0], size: 10, offset: 8 },
    ] }),
    verify: (model) => model.forms?.filter((form) => form.kind === "component" && form.component.type === "dome").length === 5,
  },
  {
    query: "Classical colonnade with a regular bay rhythm", conceptId: "colonnade",
    plan: makePlan("Classical colonnade study", { concepts: [
      { concept: "colonnade", label: "Classical colonnade", at: [0, -6.5] },
    ] }),
    verify: (model) => model.forms?.some((form) => form.kind === "component" && form.component.type === "colonnade" && form.component.length >= 9) ?? false,
  },
  {
    query: "Japanese-inspired layered timber façade with outer louvers", conceptId: "japanese",
    plan: makePlan("Layered timber screen study", { concepts: [
      { concept: "layered-timber-facade", label: "Layered timber bay", at: [0, -6.25], size: 4, finish: { material: "timber" } },
    ] }),
    verify: (model) => hasComponent(model, "screen") && hasComponent(model, "louver"),
  },
  {
    query: "Art Deco building with stepped massing", conceptId: "terraced-massing",
    plan: makePlan("Stepped massing study", { levels: [level(7, 12, 8), { ...level(6, 10, 7), name: "Middle", height: 6 }, { ...level(5, 8, 6), name: "Crown", height: 5 }] }),
    verify: (model) => {
      const crownWalls = model.walls.filter((wall) => wall.levelId === "level-3");
      return (model.levels?.length ?? 0) === 3 && crownWalls.length === 4 && crownWalls.every((wall) =>
        Math.abs(wall.a[0]) <= 8.01 && Math.abs(wall.b[0]) <= 8.01 && Math.abs(wall.a[1]) <= 6.01 && Math.abs(wall.b[1]) <= 6.01);
    },
  },
  {
    query: "Space-frame roof spanning a large hall", conceptId: "space-frame",
    plan: makePlan("Space-frame roof study", { concepts: [
      { concept: "space-frame", label: "Roof space frame", at: [0, 0], offset: 8 },
    ] }),
    verify: (model) => hasComponent(model, "truss", "space-frame"),
  },
  {
    query: "Courtyard architecture with rooms around an open court", conceptId: "courtyard",
    plan: makePlan("Courtyard void study", { levels: [{
      ...level(), voids: [[[-3, -2], [3, -2], [3, 2], [-3, 2]]],
      partitions: [
        { a: [-3, -2], b: [3, -2], thickness: 0.2 }, { a: [3, -2], b: [3, 2], thickness: 0.2 },
        { a: [3, 2], b: [-3, 2], thickness: 0.2 }, { a: [-3, 2], b: [-3, -2], thickness: 0.2 },
      ],
    }] }),
    verify: (model) => (model.slabs?.[0]?.holes?.length ?? 0) === 1 && model.walls.length >= 8,
  },
  {
    query: "Pilotis-supported building with an open ground level", conceptId: "pilotis",
    plan: makePlan("Pilotis support study", {
      levels: [
        level(6, 8, 6, {
          0: { openings: [{ kind: "passage", offset: 0.8, width: 14.4, height: 5.5, sill: 0 }] },
          1: { openings: [{ kind: "passage", offset: 0.8, width: 10.4, height: 5.5, sill: 0 }] },
          2: { openings: [{ kind: "passage", offset: 0.8, width: 14.4, height: 5.5, sill: 0 }] },
          3: { openings: [{ kind: "passage", offset: 0.8, width: 10.4, height: 5.5, sill: 0 }] },
        }),
        { ...level(4, 7, 5), name: "Upper floor", height: 4 },
      ],
      columns: [
        { level: 0, at: [-5, -3], radius: 0.25 }, { level: 0, at: [5, -3], radius: 0.25 },
        { level: 0, at: [-5, 3], radius: 0.25 }, { level: 0, at: [5, 3], radius: 0.25 },
      ],
    }),
    verify: (model) => (model.columns?.length ?? 0) >= 4 && model.openings.filter((opening) => opening.kind === "passage").length >= 4,
  },
  {
    query: "Green roof with planted roof areas", conceptId: "green-roof",
    plan: makePlan("Green roof study", {
      roof: { kind: "flat", pitchDeg: 0, finish: { material: "grass" } },
      components: [
        { type: "landscape", label: "North roof planter", shape: "planter", at: [-4, -2], offset: 8, width: 2, depth: 1.5, height: 0.45 },
        { type: "landscape", label: "South roof planter", shape: "planter", at: [4, 2], offset: 8, width: 2, depth: 1.5, height: 0.45 },
      ],
    }),
    verify: (model) => model.roof.material === "grass" && hasComponent(model, "landscape"),
  },
  {
    query: "Tropical house with a shaded verandah", conceptId: "verandah",
    plan: makePlan("Shaded verandah assembly study", { concepts: [
      { concept: "verandah", label: "Shaded verandah", at: [0, -6.5], size: 6 },
    ] }),
    verify: (model) => hasComponent(model, "plinth") && hasComponent(model, "colonnade") && hasComponent(model, "canopy"),
  },
  {
    query: "Shelter the public entrance with a projecting entry canopy", conceptId: "entrance-canopy",
    plan: makePlan("Entry canopy placement study", {
      levels: [level(8, 8, 6, { 0: { openings: [{ kind: "door", offset: 6.5, width: 3, height: 3, sill: 0 }] } })],
      siteAreas: [{ spaceId: "forecourt", label: "Entry forecourt", outline: [[-3, -10], [3, -10], [3, -6], [-3, -6]], finish: { material: "stone" } }],
      concepts: [{ concept: "entrance-canopy", label: "Main entrance canopy", at: [0, -7.525], size: 5.5, finish: { material: "metal" } }],
    }),
    verify: (model) => {
      const canopy = model.forms?.find((form) => form.kind === "component" && form.component.type === "canopy");
      const door = model.openings.find((opening) => opening.kind === "door");
      const wall = door && model.walls.find((item) => item.id === door.wallId);
      const forecourt = model.slabs?.find((slab) => slab.spaceId === "forecourt");
      if (!canopy || canopy.kind !== "component" || canopy.component.type !== "canopy" || !door || !wall || !forecourt) return false;

      const spec = canopy.component;
      const wallLength = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
      const doorT = (door.offset + door.width / 2) / wallLength;
      const doorCenter: [number, number] = [wall.a[0] + (wall.b[0] - wall.a[0]) * doorT, wall.a[1] + (wall.b[1] - wall.a[1]) * doorT];
      const supportRadius = Math.max(0.09, Math.min(0.28, spec.height * 0.045));
      const xBounds = [Math.min(...forecourt.outline.map(([x]) => x)), Math.max(...forecourt.outline.map(([x]) => x))];
      const zBounds = [Math.min(...forecourt.outline.map(([, z]) => z)), Math.max(...forecourt.outline.map(([, z]) => z))];
      const bounds = [canopy.center[0] - spec.width / 2, canopy.center[0] + spec.width / 2,
        canopy.center[1] - spec.depth / 2, canopy.center[1] + spec.depth / 2];

      return spec.width >= 5 && spec.depth >= 2.5 && spec.height >= 3.5 && Boolean(spec.columns) && spec.count === 2 &&
        Math.abs(canopy.center[0] - doorCenter[0]) < 0.05 && Math.abs(canopy.center[1] + spec.depth / 2 - wall.a[1]) <= wall.thickness / 2 + 0.02 &&
        spec.width * 0.4 - supportRadius > door.width / 2 &&
        bounds[0] >= xBounds[0] && bounds[1] <= xBounds[1] && bounds[2] >= zBounds[0] && bounds[3] <= zBounds[1];
    },
  },
  {
    query: "Clerestory windows high in a public hall", conceptId: "clerestory",
    plan: makePlan("Clerestory openings study", { levels: [level(8, 8, 6, {
      0: { openings: [{ kind: "window", offset: 2, width: 12, height: 1.6, sill: 5.4, assembly: "glazed" }] },
    })] }),
    verify: (model) => model.openings.some((opening) => opening.sill >= 5 && opening.assembly === "glazed"),
  },
  {
    query: "Modernist ribbon window across a façade", conceptId: "ribbon-window",
    plan: makePlan("Ribbon window study", { levels: [level(8, 8, 6, {
      0: { openings: [{ kind: "window", offset: 1.6, width: 12.8, height: 1.5, sill: 2.6, assembly: "glazed" }] },
    })] }),
    verify: (model) => model.openings.some((opening) => opening.width >= 12 && opening.height <= 1.6),
  },
  {
    query: "Curved wall with a curtain-wall glazing system around an entrance", conceptId: "curved-wall",
    plan: makePlan("Curved curtain wall study", { levels: [level(8, 8, 6, { 0: { glazed: true, curveOffset: 4 } })] }),
    verify: (model) => model.walls.some((wall) => wall.glazed && wall.curveOffset === 4),
  },
  {
    query: "Exoskeleton structure outside a glazed tower", conceptId: "exoskeleton",
    plan: makePlan("Exoskeleton panel study", { concepts: [
      { concept: "exoskeleton", label: "External exoskeleton", at: [0, -6.4], size: 9 },
    ] }),
    verify: (model) => hasComponent(model, "truss", "diagrid"),
  },
];

describe("offline architectural vocabulary-to-geometry benchmark", () => {
  it.each(studies)("executes $query as canonical, renderable geometry", (study) => {
    const retrieved = findConcepts(study.query).map(({ concept }) => concept.id);
    expect(retrieved, study.query).toContain(study.conceptId);

    const result = compileConstruction(study.plan, 0);
    expect(result.geometry, study.query + ": " + result.issues.join("\n")).not.toBeNull();
    if (!result.geometry) return;

    expect(study.verify(result.geometry), study.query).toBe(true);
    const scene = buildReferenceScene(result.geometry, { textures: false, detail: 3 });
    expect(scene.object.children.length, study.query + " should create a renderable scene").toBeGreaterThan(0);
  });

  it("executes an unseen high-tech envelope and roof combination", () => {
    const query = "High-tech library with diagrid and exoskeleton on opposite façades plus a space-frame roof";
    const retrieved = findConcepts(query).map(({ concept }) => concept.id);
    expect(retrieved).toEqual(expect.arrayContaining(["diagrid", "exoskeleton", "space-frame"]));

    const plan = makePlan("Composed frame and roof study", { concepts: [
      { concept: "diagrid", label: "East diagrid panel", at: [0, -6.4], size: 8 },
      { concept: "exoskeleton", label: "West exoskeleton panel", at: [0, 6.4], rotation: 180, size: 8 },
      { concept: "space-frame", label: "Library roof lattice", at: [0, 0], offset: 8, size: 12 },
    ] });
    const result = compileConstruction(plan, 0);
    expect(result.geometry, result.issues.join("\n")).not.toBeNull();
    if (!result.geometry) return;

    const trusses = result.geometry.forms?.filter((form) => form.kind === "component" && form.component.type === "truss") ?? [];
    expect(trusses.map((form) => form.kind === "component" && form.component.type === "truss" ? form.component.shape : ""))
      .toEqual(expect.arrayContaining(["diagrid", "space-frame"]));
    expect(trusses.length).toBe(3);
    expect(buildReferenceScene(result.geometry, { textures: false, detail: 3 }).object.children.length).toBeGreaterThan(0);
  });
});
