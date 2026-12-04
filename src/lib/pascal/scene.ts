import { AnyNode, WallNode, SlabNode, LevelNode, BuildingNode, SiteNode } from "@pascal-app/core";
import type { Geometry } from "@/lib/vision/schemas";
import { convertGeometry } from "@/lib/geometry/units";

// Adapter from Studio's canonical Geometry (the one contract shared with the Three.js fallback) to
// Pascal's scene graph. Pascal owns walls, slabs, levels, site and building. Everything Pascal has no
// node for (curved stairs, pergolas, columns, door and window openings) is reported in `unsupported`
// and must come from the shared Three.js path, never be dropped or boxed.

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
    return LevelNode.parse({
      id, name: l.name, level: index, children: [], height: l.height, baseElevation: l.base,
      parentId: null,
    });
  });

  const building = BuildingNode.parse({ id: "building_main", parentId: null, children: levelNodes.map((n) => n.id) });
  const site = SiteNode.parse({ id: "site_main", parentId: null, children: [building.id] });
  nodes[site.id] = site;
  nodes[building.id] = { ...building, parentId: site.id } as AnyNode;
  for (const level of levelNodes) {
    nodes[level.id] = { ...level, parentId: building.id } as AnyNode;
  }

  const childrenOf = new Map<string, string[]>();
  const add = (level: string, id: string) => childrenOf.set(level, [...(childrenOf.get(level) ?? []), id]);

  for (const wall of g.walls) {
    const level = levelId(wall.base ?? 0);
    const id = `wall_${safe(wall.id)}`;
    const node = WallNode.parse({
      id, parentId: level, start: wall.a, end: wall.b, thickness: wall.thickness, height: wall.height,
      frontSide: "unknown", backSide: "unknown",
    });
    nodes[id] = node as AnyNode;
    add(level, id);
  }

  for (const slab of g.slabs ?? []) {
    const level = levelId(slab.base);
    const id = `slab_${safe(slab.spaceId)}`;
    // Pascal slabs are flat polygons; the walking surface sits at elevation above the level plane.
    const node = SlabNode.parse({
      id, parentId: level, polygon: slab.outline, holes: [], elevation: slab.base,
    });
    nodes[id] = node as AnyNode;
    add(level, id);
  }

  for (const stair of g.stairs ?? []) {
    unsupported.push({ id: stair.id, kind: "stair", reason: stair.path.length > 2 ? "Drawn stair path: Pascal stairs are parametric (straight, curved, spiral)." : "Stair path." });
  }
  for (const column of g.columns ?? []) unsupported.push({ id: column.id, kind: "column", reason: "Column in Studio geometry only." });
  for (const pergola of g.pergolas ?? []) unsupported.push({ id: pergola.id, kind: "pergola", reason: "Pergola is a custom extension." });
  for (const opening of g.openings) unsupported.push({ id: opening.id, kind: opening.kind, reason: "Openings are kept on walls in Studio geometry; Pascal door and window nodes are not generated yet." });
  // Canonical fields this preview does not draw are reported here, never dropped silently.
  for (const facade of g.facades ?? []) unsupported.push({ id: `facade-${facade.side}`, kind: "facade", reason: "Façade description is kept in the model; the Pascal preview does not draw façades yet." });
  for (const item of g.elementMaterials ?? []) unsupported.push({ id: item.elementId, kind: "material", reason: `Material "${item.material}" is saved; the Pascal preview uses building materials.` });
  for (const item of g.uncertainty ?? []) {
    if (item.level !== "low") unsupported.push({ id: item.elementId, kind: "uncertainty", reason: `Uncertain (${item.level}): ${item.reason}` });
  }

  for (const [level, ids] of childrenOf) {
    const parent = nodes[level];
    if (parent) nodes[level] = { ...parent, children: ids } as AnyNode;
  }
  return { nodes, rootNodeIds: [site.id], unsupported };
}
