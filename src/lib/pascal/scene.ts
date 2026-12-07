import { AnyNode, ColumnNode, DoorNode, WallNode, WindowNode, SlabNode, LevelNode, BuildingNode, SiteNode } from "@pascal-app/core";
import type { Geometry } from "@/lib/vision/schemas";
import { convertGeometry } from "@/lib/geometry/units";
import { wallPath } from "@/lib/geometry/wall-path";

// Adapter from Studio's canonical Geometry (the one contract shared with the Three.js fallback) to
// Pascal's scene graph. Pascal draws walls (glazed ones as curtain walls), slabs, doors, windows, columns,
// levels, site and building, with each wall's material. Everything Pascal has no node for (drawn stairs and
// pergolas) is reported in `unsupported` and comes from the shared Three.js path, never dropped or boxed.

type Preset = "brick" | "concrete" | "glass" | "plaster" | "wood" | "custom";
const PRESETS: Record<string, Preset> = { brick: "brick", concrete: "concrete", glass: "glass", plaster: "plaster", render: "plaster", timber: "wood" };

/** A canonical material name and colour as Pascal material: its own preset where one exists, else the colour. */
export function pascalMaterial(name: string, color: string) {
  const preset = PRESETS[name] ?? "custom";
  return preset === "custom"
    ? { preset, properties: { color, roughness: 0.8, metalness: 0, opacity: 1, transparent: false, side: "front" as const } }
    : { preset };
}

export type PascalScene = {
  nodes: Record<string, AnyNode>;
  rootNodeIds: string[];
  unsupported: { id: string; kind: string; reason: string }[];
};

const safe = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 60) || "x";
const LEVEL_PREFIX = "level";

/** Builds a Pascal scene from Studio geometry, metres. Every node is validated by Pascal's own schema. */
export function pascalSceneFromGeometry(input: Geometry): PascalScene {
  const g = convertGeometry(input, "m");
  const nodes: Record<string, AnyNode> = {};
  const unsupported: PascalScene["unsupported"] = [];

  const levels = g.levels?.length ? [...g.levels].sort((a, b) => a.base - b.base) : [{ id: "level-0", name: "Ground floor", base: 0, height: 3.3 }];
  const levelId = (base: number) => {
    const i = levels.findIndex((l) => Math.abs(l.base - base) < 1e-6);
    return `${LEVEL_PREFIX}_${safe(levels[i >= 0 ? i : 0].id)}`;
  };
  const levelNodes = levels.map((l, index) => {
    const id = levelId(l.base);
    const below = levels[index - 1];
    return LevelNode.parse({
      id, name: l.name, level: index, children: [], height: l.height,
      baseElevation: l.base - (below ? below.base + below.height : 0),
      parentId: null,
    });
  });

  const building = BuildingNode.parse({ id: "building_main", parentId: null, children: levelNodes.map((n) => n.id) });
  // Pascal's default site is a 30 m square at the origin; the property line follows the building instead.
  const plan = [...g.walls.flatMap((w) => wallPath(w).points()), ...(g.slabs ?? []).flatMap((s) => s.outline)];
  const margin = 3;
  const [x0, x1] = [Math.min(...plan.map((p) => p[0])) - margin, Math.max(...plan.map((p) => p[0])) + margin];
  const [y0, y1] = [Math.min(...plan.map((p) => p[1])) - margin, Math.max(...plan.map((p) => p[1])) + margin];
  const site = SiteNode.parse({
    id: "site_main", parentId: null, children: [building.id],
    ...(g.siteEvidence?.boundary || plan.length ? { polygon: { type: "polygon", points: g.siteEvidence?.boundary ?? [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] } } : {}),
  });
  nodes[site.id] = site;
  nodes[building.id] = { ...building, parentId: site.id } as AnyNode;
  for (const level of levelNodes) {
    nodes[level.id] = { ...level, parentId: building.id } as AnyNode;
  }

  const childrenOf = new Map<string, string[]>();
  const add = (level: string, id: string) => childrenOf.set(level, [...(childrenOf.get(level) ?? []), id]);

  const materialOf = new Map((g.elementMaterials ?? []).map((item) => [item.elementId, item]));
  for (const wall of g.walls) {
    if (wall.facade) {
      unsupported.push({ id: wall.id, kind: "wall_facade", reason: "Studio draws this wall's customised façade inside the Pascal view." });
      continue;
    }
    const level = levelId(wall.base ?? 0);
    const id = `wall_${safe(wall.id)}`;
    const own = materialOf.get(wall.id);
    const { length, curveOffset } = wallPath(wall);
    // Doors and windows are children of their wall, placed by their centre along it and their centre height.
    const children = g.openings.filter((opening) => opening.wallId === wall.id).map((opening) => {
      const centre = Math.min(Math.max(opening.offset + opening.width / 2, opening.width / 2), length - opening.width / 2);
      const common = {
        parentId: id, wallId: id, width: opening.width, height: opening.height, rotation: [0, 0, 0] as [number, number, number],
        position: [centre, opening.sill + opening.height / 2, 0] as [number, number, number], name: opening.id,
      };
      const openingOnly = opening.kind === "passage" || (opening.kind === "door" && opening.assembly === "open");
      const node = opening.kind !== "window"
        ? DoorNode.parse({ ...common, id: `door_${safe(opening.id)}`, type: "door", ...(openingOnly ? { openingKind: "opening", threshold: false } : {}),
          ...(!openingOnly && opening.assembly === "glazed" ? { segments: [{ type: "glass", heightRatio: 1 }] } : {}) })
        : WindowNode.parse({ ...common, id: `window_${safe(opening.id)}`, type: "window" });
      nodes[node.id] = node as AnyNode;
      return node.id;
    });
    const node = WallNode.parse({
      id, parentId: level, start: wall.a, end: wall.b, thickness: wall.thickness, height: wall.height,
      frontSide: "unknown", backSide: "unknown", children,
      ...(curveOffset ? { curveOffset } : {}),
      ...(wall.glazed ? { wallType: "curtain" } : {}),
      ...(own ? { material: pascalMaterial(own.material, own.color) } : {}),
    });
    nodes[id] = node as AnyNode;
    add(level, id);
  }

  for (const slab of g.slabs ?? []) {
    const host = levels.findLast(({ base }) => base <= slab.base + 1e-6) ?? levels[0];
    const level = levelId(host.base);
    const id = `slab_${safe(slab.id)}`;
    const finish = materialOf.get(slab.id);
    // Pascal slabs are flat polygons; the walking surface sits at elevation above the level plane.
    const node = SlabNode.parse({
      id, parentId: level, polygon: slab.outline, holes: slab.holes ?? [], elevation: slab.base - host.base, thickness: slab.thickness,
      ...(finish ? { material: pascalMaterial(finish.material, finish.color) } : {}),
    });
    nodes[id] = node as AnyNode;
    add(level, id);
  }

  for (const stair of g.stairs ?? []) {
    unsupported.push({ id: stair.id, kind: "stair", reason: stair.path.length > 2 ? "Drawn stair path: Pascal stairs are parametric (straight, curved, spiral). Studio draws it in this view." : "Stair path, drawn by Studio in this view." });
  }
  for (const column of g.columns ?? []) {
    const host = levels.find(({ id }) => id === column.levelId) ?? levels.findLast(({ base }) => base <= column.base + 1e-6) ?? levels[0];
    const level = levelId(host.base);
    const finish = materialOf.get(column.id);
    const node = ColumnNode.parse({
      id: `column_${safe(column.id)}`, parentId: level, name: column.id, position: [column.at[0], column.base - host.base, column.at[1]],
      crossSection: "round", radius: column.radius, height: column.height,
      ...(finish ? { material: pascalMaterial(finish.material, finish.color) } : {}),
    });
    nodes[node.id] = node as AnyNode;
    add(level, node.id);
  }
  for (const pergola of g.pergolas ?? []) unsupported.push({ id: pergola.id, kind: "pergola", reason: "Pergola is a custom extension, drawn by Studio in this view." });
  for (const form of g.forms ?? []) unsupported.push({
    id: form.id,
    kind: form.kind === "component" ? `component_${form.component.type}` : `parametric_${form.kind}`,
    reason: form.kind === "mesh"
      ? "Custom indexed mesh geometry: retains source program provenance (not semantically wall/opening editable); Studio draws it in this view."
      : "Pascal has no matching native node; Studio draws it from its editable parameters inside this view.",
  });
  for (const opening of g.openings) {
    if ((opening.kind === "window" && opening.assembly !== undefined && opening.assembly !== "glazed") || opening.recess || opening.swing) unsupported.push({
      id: opening.id, kind: "opening_finish", reason: "Studio retains this opening's custom window assembly, recess or swing detail.",
    });
  }
  // Canonical fields this preview does not draw are reported here, never dropped silently.
  for (const facade of g.facades ?? []) unsupported.push({ id: `facade-${facade.side}`, kind: "facade", reason: "Façade description is kept in the model; the Pascal preview does not draw façades yet." });
  const nativeFinishes = new Set([...g.walls.filter((wall) => !wall.facade), ...(g.slabs ?? []), ...(g.columns ?? [])].map(({ id }) => id));
  for (const item of g.elementMaterials ?? []) {
    if (!nativeFinishes.has(item.elementId)) unsupported.push({ id: item.elementId, kind: "material", reason: `Material "${item.material}" is retained by Studio outside Pascal's native wall and slab mapping.` });
  }

  for (const [level, ids] of childrenOf) {
    const parent = nodes[level];
    if (parent) nodes[level] = { ...parent, children: ids } as AnyNode;
  }
  return { nodes, rootNodeIds: [site.id], unsupported };
}
