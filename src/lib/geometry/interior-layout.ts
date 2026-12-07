import type { Geometry } from "@/lib/vision/schemas";
import type { SpatialProgram } from "@/lib/vision/spatial-program";
import { componentExtent, type ComponentSpec } from "./component-schema";
import type { Form } from "./form-schema";
import { roomOverlap } from "./room-boundary";
import { pointInPolygon, polygonArea, segLength, segmentInsideRing } from "./validate";
import { wallPath } from "./wall-path";
import { isFurnitureForm } from "./form-schema";

type Point = Geometry["floor"][number];
type Component = Extract<Form, { kind: "component" }>;
type Furniture = Extract<ComponentSpec, { type: "furniture" }>;
type Item = readonly [Furniture["shape"], string, number, number, number, number];

const learning: Item = ["desk-chair", "Learning desk", 1.2, 0.58, 0.72, 12];
const reading: Item = ["table-group", "Reading table", 1.65, 0.82, 0.75, 5];
const stacks: Item = ["bookshelf", "Open-access shelving", 1.55, 0.43, 1.45, 8];
const lounge: Item = ["lounge-chair", "Lounge chair", 0.89, 1.05, 1.03, 3];
const bench: Item = ["bench", "Visitor bench", 1.65, 0.44, 0.46, 4];

function fitsInside(zone: Point[], ring: Point[], holes: Point[][] = []) {
  return zone.every((a, i) => segmentInsideRing(a, zone[(i + 1) % zone.length], ring, 0.00001, holes)) &&
    !holes.some((hole) => hole.length && pointInPolygon(hole[0], zone));
}

function occupied(zone: Point[], obstacle: Point[]) {
  try { return roomOverlap(zone, obstacle) > 0.0001; }
  catch { return true; } // An ambiguous intersection is reserved as occupied.
}

function roomItems(label: string): Item[] {
  if (/corridor|circulation|stair|storage|plant room|service shaft/.test(label)) return [];
  if (/classroom|learning studio|teaching/.test(label)) return [
    ["workstation", "Teaching station", 1.45, 0.65, 0.75, 1], learning,
  ];
  if (/stacks|book collection/.test(label)) return [stacks, reading];
  if (/reading|library|media centre/.test(label)) return [reading, stacks];
  if (/court gallery|visitor hall/.test(label)) return [bench];
  if (/gallery|exhibition|museum/.test(label)) return [["exhibition-plinth", "Display case", 1.25, 0.62, 1.15, 6], bench];
  if (/bedroom|guest room/.test(label)) return [["bed", "Bed", 1.55, 2.05, 0.95, 1]];
  if (/bathroom|washroom|toilet|\bwc\b/.test(label)) return [
    ["wc", "Water closet", 0.41, 0.69, 0.81, 1], ["washbasin", "Washbasin", 0.56, 0.45, 0.86, 1],
  ];
  if (/kitchen/.test(label)) return [["kitchen-run", "Sink, hob and cabinetry", 2.4, 0.62, 0.91, 1], ["table-group", "Dining table", 1.6, 0.8, 0.75, 1]];
  if (/living|lounge/.test(label)) return [["table-group", "Dining table", 1.45, 0.76, 0.75, 1], lounge];
  if (/study|office/.test(label)) return [["desk-chair", "Work desk", 1.4, 0.65, 0.75, 2], stacks];
  if (/reception|foyer/.test(label)) return [["reception-counter", "Reception desk", 1.8, 0.72, 1.05, 1], bench];
  return [];
}

function rectangle([x, y]: Point, w: number, d: number, angle: number): Point[] {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]
    .map(([u, v]) => [x + c * u - s * v, y + s * u + c * v]);
}

function span(a: Point, b: Point, depth: number) {
  return rectangle([(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5],
    segLength(a, b) + 0.02, depth, Math.atan2(b[1] - a[1], b[0] - a[0]));
}

function bounds(outline: Point[]) {
  const x = outline.map((point) => point[0]), y = outline.map((point) => point[1]);
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)] as const;
}

/** Fits proposed, editable forms inside verified room outlines. Input is the compiler's metre model. */
export function composeInteriors(model: Geometry, program?: SpatialProgram): Component[] {
  const forms: Component[] = [];
  const existing = model.forms ?? [];
  const occupiedIds = new Set(existing.map(({ id }) => id));
  for (const room of model.rooms ?? []) {
    if (!room.outline || !room.wallIds?.length) continue;
    const space = program?.spaces.find(({ id }) => id === room.programSpaceId);
    if (space?.category === "circulation" || space?.category === "outdoor") continue;
    const items = roomItems((space?.name ?? room.label).toLowerCase());
    if (!items.length && space?.interiorElements?.length) {
      const elements = space.interiorElements.join(" ").toLowerCase();
      if (/bookcase|bookshelf|shelving|book stack/.test(elements)) items.push(stacks);
      if (/reading table/.test(elements)) items.push(reading);
      if (/student desk|learning desk/.test(elements)) items.push(learning);
      if (/lounge chair|soft seating/.test(elements)) items.push(lounge);
      if (/bench/.test(elements)) items.push(bench);
    }
    if (!items.length) continue;
    const slab = model.slabs?.find(({ id }) => id === room.slabId);
    const level = model.levels?.find(({ id }) => id === room.levelId);
    if (!slab || !level) continue;
    const outline = room.outline;
    const area = Math.abs(polygonArea(outline));
    const walls = model.walls.filter((w) => w.levelId === room.levelId);
    const blocked = walls.flatMap((wall) => {
      const points = wallPath(wall).points();
      return points.slice(1).map((b, i) => span(points[i], b, wall.thickness + 0.02));
    });
    for (const wall of walls) {
      const path = wallPath(wall);
      for (const opening of model.openings.filter((o) => o.wallId === wall.id && o.kind !== "window")) {
        const { point, tangent } = path.frame((opening.offset + opening.width / 2) / path.length);
        blocked.push(rectangle(point, opening.width + 0.5, wall.thickness + 2.5, Math.atan2(tangent.y, tangent.x)));
      }
    }
    for (const stair of model.stairs ?? []) {
      if (stair.top < level.base - 0.01 || stair.base > level.base + 0.01) continue;
      stair.path.slice(1).forEach((b, i) => blocked.push(span(stair.path[i], b, stair.width + 1.1)));
    }
    for (const f of [...existing, ...forms]) {
      if (f.levelId !== room.levelId || f.base > level.base + 0.2) continue;
      if (f.kind === "component" && f.component.type !== "landscape") {
        if (f.component.type === "colonnade" && !f.component.ring) {
          blocked.push(rectangle(f.center, f.component.length + f.component.radius * 2,
            (f.component.depth ?? 0) + f.component.radius * 2.8, f.rotation * Math.PI / 180));
          continue;
        }
        // A truss is a thin planar assembly. Its circumscribed radius is useful for view framing,
        // but using that radius as a square room obstacle can reserve most of a large office.
        if (f.component.type === "truss") {
          blocked.push(rectangle(f.center, f.component.length, f.component.depth ?? 0.2, f.rotation * Math.PI / 180));
          continue;
        }
        const { height, radius } = componentExtent(f.component);
        if (Number.isFinite(radius) && radius > 0 && f.base + height > level.base + 0.025) {
          blocked.push(rectangle(f.center, radius * 2, radius * 2, f.rotation * Math.PI / 180));
        }
      } else if (f.kind === "extrude" && f.role !== "landscape" && f.base + f.height > level.base + 0.025) blocked.push(f.outline);
    }
    for (const column of model.columns ?? []) {
      if (Math.abs(column.base - level.base) < 0.02) blocked.push(rectangle(column.at, column.radius * 2, column.radius * 2, 0));
    }
    if (level.base === 0) for (const item of model.furniture) {
      blocked.push(rectangle([item.x, item.y], item.w, item.d, item.rotation * Math.PI / 180));
    }
    const edge = outline.map((a, i) => [a, outline[(i + 1) % outline.length]] as const)
      .sort(([a, b], [c, d]) => segLength(c, d) - segLength(a, b))[0];
    const angle = Math.atan2(edge[1][1] - edge[0][1], edge[1][0] - edge[0][0]);
    const c = Math.cos(angle), s = Math.sin(angle);
    const u = outline.map(([x, y]) => x * c + y * s);
    const v = outline.map(([x, y]) => -x * s + y * c);
    const [minU, maxU, minV, maxV] = [Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)];
    const step = Math.max(0.4, (maxU - minU) / 48, (maxV - minV) / 48);
    const stations: { at: Point; wall: number; across: number }[] = [];
    for (let x = minU + step / 2; x < maxU; x += step) for (let y = minV + step / 2; y < maxV; y += step) {
      stations.push({ at: [x * c - y * s, x * s + y * c], wall: Math.min(y - minV, maxV - y),
        across: y < (minV + maxV) / 2 ? Math.PI : 0 });
    }
    const aisle = rectangle([(minU + maxU) * c / 2 - (minV + maxV) * s / 2,
      (minU + maxU) * s / 2 + (minV + maxV) * c / 2], maxU - minU, 1.25, angle);
    const obstacles = blocked.map((outline) => ({ outline, bounds: bounds(outline) }));
    const collides = (zone: Point[]) => {
      const [minX, minY, maxX, maxY] = bounds(zone);
      return obstacles.some(({ outline: obstacle, bounds: [x0, y0, x1, y1] }) => {
        if (!(x0 < maxX && x1 > minX && y0 < maxY && y1 > minY)) return false;
        return occupied(zone, obstacle);
      });
    };
    const authored = existing.filter(isFurnitureForm).filter((f) => f.levelId === room.levelId && pointInPolygon(f.center, outline));
    for (const [shape, label, width, depth, height, limit] of items) {
      if (height > level.height - 0.25) continue;
      const chairs = shape === "desk-chair" || shape === "table-group" || shape === "workstation";
      const perimeter = ["bookshelf", "kitchen-run", "bench", "washbasin", "wc"].includes(shape);
      const chairDepth = chairs ? Math.min(0.46, depth * 0.85) * 1.08 * 2 : 0;
      const target = Math.min(limit, Math.max(1, Math.floor(area / (shape === "desk-chair" ? 4 : 10))))
        - authored.filter((f) => f.component.shape === shape).reduce((sum, f) => sum + (f.component.count ?? 1), 0);
      const alternate = perimeter ? stations.map(({ at, wall, across }) => ({ at, wall: wall + 0.3, across: across + Math.PI / 2 })) : [];
      const ordered = [...stations, ...alternate].sort((a, b) => perimeter ? a.wall - b.wall : b.wall - a.wall);
      let count = 0;
      for (const { at, across } of ordered) {
        if (existing.length + forms.length >= 160 || count >= target) break;
        const rotation = angle + (perimeter ? across : 0);
        const footprint = rectangle(at, width * 1.06, depth * 1.08 + chairDepth, rotation);
        const margin = rectangle(at, width * 1.06 + 0.52, depth * 1.08 + chairDepth + 0.52, rotation);
        const front: Point = [at[0] + Math.sin(rotation) * (depth / 2 + 0.63), at[1] - Math.cos(rotation) * (depth / 2 + 0.63)];
        const access = perimeter ? rectangle(front, width, 1.25, rotation) : margin;
        if ([footprint, access].some((zone) =>
          !fitsInside(zone, outline) || !fitsInside(zone, slab.outline, slab.holes) ||
          collides(zone))) continue;
        if (area > 36 && occupied(footprint, aisle)) continue;
        const id = `interior-${room.id}-${shape}-${count + 1}`;
        if (occupiedIds.has(id)) continue;
        occupiedIds.add(id);
        forms.push({ id, label, kind: "component", role: "fixture", base: slab.base, levelId: room.levelId,
          provenance: "proposed", center: at, rotation: ((rotation * 180 / Math.PI + 540) % 360) - 180,
          component: { type: "furniture", shape, width, depth, height } });
        obstacles.push(...[margin, access].map((outline) => ({ outline, bounds: bounds(outline) })));
        count++;
      }
    }
  }
  return forms;
}
