import { WallNode, extractRooms } from "@pascal-app/core";
import { arcPoints, bulgeThrough, LayoutIssue, LayoutReading, PlanLayout } from "./layout-schema";

export * from "./layout-schema";

/**
 * Layout-first reading of one plan reference. The model reports what a plan is made of (wall lines, closed
 * curved walls, written labels with the point each label names, openings and stairs) and this module turns
 * it into an architectural topology deterministically:
 *
 *   wall lines → joined wall graph (shared junctions, T-joints, closed near-miss gaps, near-axis lines made exact)
 *              → rooms as the faces Pascal's own room extraction finds between the walls (holes kept, so a round
 *                room inside a circulation ring stays two spaces)
 *              → each label given to the room its arrow or position points into; unnamed rooms stay unnamed
 *
 * Rooms are never taken from where the text is written, and two rooms are never merged because they share a
 * label. Every problem it cannot settle (an unnamed room, two room names in one room, a label pointing outside
 * every room, an open wall end) is returned as an issue for the student, never repaired by inventing geometry.
 * Coordinates are normalised image coordinates (x right, y down, 0 to 1) in and out.
 */

type P = [number, number];

const ROOM_WORD = /\b(room|class|toilet|wc|bath|kitchen|bed|office|hall|lobby|library|studio|store|lab|staff|dining|living|lounge|foyer|corridor|circulation|court|atrium|gallery|workshop|canteen|reception|study|wing|block)\b/i;

// ---- plan units ------------------------------------------------------------------------------------
// The wall graph is joined in "plan units": x scaled by the image aspect so distances are isotropic, and the
// whole drawing scaled to about 100 units across, so Pascal's room extraction (which works in metres with
// millimetre-scale tolerances) sees walls the size of a real building. Nothing here is a measurement.
const SPAN = 100;

function frame(aspect: number) {
  const k = SPAN / Math.max(aspect, 1);
  return {
    toPlan: ([x, y]: P): P => [x * aspect * k, y * k],
    toImage: ([x, y]: P): P => [x / (aspect * k), y / k],
    unit: k,
  };
}

const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]];
const dot = (a: P, b: P) => a[0] * b[0] + a[1] * b[1];
const cross = (a: P, b: P) => a[0] * b[1] - a[1] * b[0];

function projectOnSegment(p: P, a: P, b: P) {
  const d = sub(b, a), len2 = dot(d, d);
  const t = len2 ? Math.max(0, Math.min(1, dot(sub(p, a), d) / len2)) : 0;
  const q: P = [a[0] + d[0] * t, a[1] + d[1] * t];
  return { t, q, d: dist(p, q) };
}

/** A closed oval wall as eight arcs through points on the ellipse, so curved rooms keep their curvature. */
function ovalArcs(oval: { center: P; rx: number; ry: number }): { a: P; b: P; through: P }[] {
  const at = (t: number): P => [oval.center[0] + oval.rx * Math.cos(t), oval.center[1] + oval.ry * Math.sin(t)];
  return Array.from({ length: 8 }, (_, i) => {
    const t0 = (i / 8) * Math.PI * 2, t1 = ((i + 1) / 8) * Math.PI * 2;
    return { a: at(t0), b: at(t1), through: at((t0 + t1) / 2) };
  });
}

type Edge = { a: number; b: number; through: P | null; outer: boolean };

/**
 * Joins wall lines into a graph: ends that nearly meet become one junction, an end that stops at another wall
 * becomes a T-joint on it, an end that stops just short of a wall is extended to it, near-horizontal and
 * near-vertical lines become exact where the drawing's axes are, and repeated lines are drawn once.
 */
export function joinWalls(lines: { a: P; b: P; through: P | null; outer: boolean }[], tolerance: number) {
  const nodes: P[] = [];
  const nodeAt = (p: P) => {
    let best = -1, bestD = tolerance;
    nodes.forEach((n, i) => { const d = dist(n, p); if (d <= bestD) { bestD = d; best = i; } });
    if (best >= 0) return best;
    nodes.push([p[0], p[1]]);
    return nodes.length - 1;
  };
  let edges: Edge[] = [];
  for (const line of lines) {
    if (dist(line.a, line.b) < tolerance * 0.5) continue;
    const a = nodeAt(line.a), b = nodeAt(line.b);
    if (a !== b) edges.push({ a, b, through: line.through, outer: line.outer });
  }
  // Move every junction to the mean of the ends it gathered is implicit (first end wins); refine by averaging.
  const sums = nodes.map(() => [0, 0, 0]);
  for (const line of lines) for (const p of [line.a, line.b]) {
    const i = nodes.findIndex((n) => dist(n, p) <= tolerance);
    if (i >= 0) { sums[i][0] += p[0]; sums[i][1] += p[1]; sums[i][2]++; }
  }
  sums.forEach(([x, y, n], i) => { if (n) nodes[i] = [x / n, y / n]; });

  // Near-axis straight walls: exact in x or y, shared by every junction on the same line.
  const straight = edges.filter((e) => !e.through);
  const axisOf = (e: Edge) => {
    const [dx, dy] = sub(nodes[e.b], nodes[e.a]);
    const angle = Math.abs(Math.atan2(dy, dx)) % Math.PI;
    if (Math.abs(dy) <= tolerance && Math.min(angle, Math.PI - angle) < (5 * Math.PI) / 180) return "h";
    if (Math.abs(dx) <= tolerance && Math.abs(angle - Math.PI / 2) < (5 * Math.PI) / 180) return "v";
    return null;
  };
  for (const axis of ["h", "v"] as const) {
    const k = axis === "h" ? 1 : 0;
    // Connected groups of junctions joined by walls of this axis share one coordinate (their mean).
    const parent = nodes.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (const e of straight) if (axisOf(e) === axis) parent[find(e.a)] = find(e.b);
    const groups = new Map<number, number[]>();
    nodes.forEach((_, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), i]));
    for (const members of groups.values()) {
      if (members.length < 2) continue;
      const mean = members.reduce((s, i) => s + nodes[i][k], 0) / members.length;
      if (members.some((i) => Math.abs(nodes[i][k] - mean) > tolerance)) continue;
      for (const i of members) nodes[i][k] = mean;
    }
  }

  // T-joints and short gaps: an end that lies on, or stops just short of, another wall joins it there.
  const degree = () => { const d = nodes.map(() => 0); for (const e of edges) { d[e.a]++; d[e.b]++; } return d; };
  let deg = degree();
  for (let i = 0; i < nodes.length; i++) {
    if (deg[i] !== 1) continue;
    const own = edges.find((e) => e.a === i || e.b === i)!;
    const other = own.a === i ? own.b : own.a;
    const dir = sub(nodes[i], nodes[other]);
    const len = Math.hypot(dir[0], dir[1]) || 1;
    let best: { e: Edge; q: P; d: number } | null = null;
    for (const e of edges) {
      if (e === own || e.through || e.a === i || e.b === i) continue;
      const hit = projectOnSegment(nodes[i], nodes[e.a], nodes[e.b]);
      // Allow up to 2.5 tolerances along the wall's own direction (an end drawn short of the wall it meets).
      const ahead = dot(sub(hit.q, nodes[i]), [dir[0] / len, dir[1] / len]);
      const reach = hit.d <= tolerance || (hit.d <= tolerance * 2.5 && ahead > 0 && Math.abs(hit.d - ahead) < tolerance);
      if (reach && hit.t > 0.02 && hit.t < 0.98 && (!best || hit.d < best.d)) best = { e, q: hit.q, d: hit.d };
    }
    if (!best) continue;
    nodes[i] = best.q;
    edges = edges.flatMap((e) => (e === best!.e ? [{ ...e, b: i }, { ...e, a: i }] : [e]));
    deg = degree();
  }

  // Split straight wall crossings and collinear overlaps at their shared vertices.
  const epsilon = 1e-7;
  const cuts = edges.map((edge) => new Map([[edge.a, 0], [edge.b, 1]]));
  const straightEdges = edges.flatMap((edge, index) => edge.through ? [] : [{ edge, index }]);
  for (const [i, left] of straightEdges.entries()) {
    const a = nodes[left.edge.a], direction = sub(nodes[left.edge.b], a);
    for (let j = i + 1; j < straightEdges.length; j++) {
      const right = straightEdges[j];
      const b = nodes[right.edge.a], other = sub(nodes[right.edge.b], b);
      const denominator = cross(direction, other);
      if (Math.abs(denominator) < epsilon) {
        for (const [host, guest] of [[left, right], [right, left]]) {
          for (const node of [guest.edge.a, guest.edge.b]) {
            const { t, d } = projectOnSegment(nodes[node], nodes[host.edge.a], nodes[host.edge.b]);
            if (d < epsilon && t > epsilon && t < 1 - epsilon) cuts[host.index].set(node, t);
          }
        }
        continue;
      }
      const delta = sub(b, a);
      const t = cross(delta, other) / denominator, u = cross(delta, direction) / denominator;
      if (t < -epsilon || t > 1 + epsilon || u < -epsilon || u > 1 + epsilon) continue;
      const insideLeft = t > epsilon && t < 1 - epsilon, insideRight = u > epsilon && u < 1 - epsilon;
      if (!insideLeft && !insideRight) continue;
      const point: P = [a[0] + direction[0] * t, a[1] + direction[1] * t];
      let node = nodes.findIndex((p) => dist(p, point) < epsilon);
      if (node < 0) node = nodes.push(point) - 1;
      if (insideLeft) cuts[left.index].set(node, t);
      if (insideRight) cuts[right.index].set(node, u);
    }
  }
  edges = edges.flatMap((edge, i) => {
    const vertices = [...cuts[i]].sort((a, b) => a[1] - b[1]).map(([node]) => node);
    return vertices.slice(1).map((b, j) => ({ ...edge, a: vertices[j], b }));
  });
  if (edges.length > 800) throw new Error("Plan exceeds the supported number of wall segments.");

  // The same wall drawn twice (or traced twice) is one wall.
  const seen = new Set<string>();
  edges.sort((a, b) => Number(b.outer) - Number(a.outer));
  edges = edges.filter((e) => {
    const curve = e.through && bulgeThrough(nodes[e.a], nodes[e.b], e.through) * (e.a > e.b ? -1 : 1);
    const key = `${Math.min(e.a, e.b)}-${Math.max(e.a, e.b)}-${(curve || 0).toFixed(5)}`;
    if (seen.has(key) || e.a === e.b) return false;
    seen.add(key);
    return true;
  });
  return { nodes, edges };
}

function ringArea(ring: P[]) {
  let s = 0;
  for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; s += p[0] * q[1] - q[0] * p[1]; }
  return Math.abs(s / 2);
}

function inside(p: P, ring: P[]) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** The layout of one plan reference: joined walls, the rooms between them, labels given to rooms, and issues. */
export function planLayout(reading: LayoutReading, imageIndex: number, aspect: number): PlanLayout {
  const f = frame(aspect);
  const toPlan = f.toPlan, toImage = f.toImage;
  const lines = [
    ...reading.walls.map((w) => ({ a: toPlan(w.a), b: toPlan(w.b), through: w.through ? toPlan(w.through) : null, outer: w.outer })),
    ...reading.ovals.flatMap((o) => ovalArcs({ center: toPlan(o.center), rx: o.rx * aspect * f.unit, ry: o.ry * f.unit }).map((arc) => ({ ...arc, outer: false }))),
  ];
  // Joining tolerance: 1.2% of the drawing's span, the size of a hand-drawn overshoot or gap at this scale.
  const tolerance = SPAN * 0.012;
  // Joining again what was just joined can still change it (a T-joint split leaves two junctions within the
  // tolerance, a moved junction makes a new near-axis line), so it is repeated until nothing moves. A layout read
  // back in (after a correction) then comes out the same as it went in.
  let { nodes, edges } = joinWalls(lines, tolerance);
  for (let round = 0; round < 6; round++) {
    const next = joinWalls(edges.map((e) => ({ a: nodes[e.a], b: nodes[e.b], through: e.through, outer: e.outer })), tolerance);
    const same = next.edges.length === edges.length && next.edges.every((e, i) =>
      dist(next.nodes[e.a], nodes[edges[i].a]) < 1e-6 && dist(next.nodes[e.b], nodes[edges[i].b]) < 1e-6);
    ({ nodes, edges } = next);
    if (same) break;
  }

  const walls = edges.map((e, i) => {
    const a = nodes[e.a], b = nodes[e.b];
    const bulge = e.through ? bulgeThrough(a, b, e.through) : 0;
    return { id: `lw${i}`, a, b, bulge, outer: e.outer };
  });
  // Fixed ids: Pascal orders walls by id when it joins them, so random ids would make the rooms vary run to run.
  const pascalWalls = walls.map((w, i) => WallNode.parse({ id: `wall_${String(i).padStart(4, "0")}`, start: w.a, end: w.b, thickness: 0.2, height: 3, ...(w.bulge ? { curveOffset: w.bulge } : {}), metadata: { studioId: w.id } }));
  const idOf = new Map<string, string>(pascalWalls.map((p, i) => [p.id, walls[i].id]));
  const faces = walls.length ? extractRooms(pascalWalls, { includeHoles: true }) : [];

  const total = faces.reduce((s, face) => s + ringArea(face.referencePolygon as P[]), 0) || 1;
  const rooms = faces
    .map((face, i) => ({
      id: `room-${i + 1}`,
      plan: face.referencePolygon as P[],
      holes: (face.holes ?? []) as P[][],
      wallIds: [...new Set([...face.spans.map((span) => span.boundaryId), ...face.boundaryFaces.map((boundary) => boundary.wallId)])]
        .flatMap((id) => idOf.get(id) ?? []),
      area: ringArea(face.referencePolygon as P[]) - (face.holes ?? []).reduce((s, h) => s + ringArea(h as P[]), 0),
    }))
    .filter((room) => room.area > 0)
    .sort((a, b) => b.area - a.area);

  // A point belongs to the smallest room that contains it outside that room's holes.
  const roomAt = (p: P) => rooms.filter((r) => inside(p, r.plan) && !r.holes.some((h) => inside(p, h))).sort((a, b) => a.area - b.area)[0];
  /**
   * The room a label names. Its target first; an arrow drawn to a wall stops on the wall line, so the search
   * then continues a little further in the arrow's direction, into the room it enters. Text written inside a
   * room names that room. Last, the room whose wall passes within the joining tolerance of the target.
   */
  const labelRoom = (at: P, target: P, arrow: boolean) => {
    const direct = roomAt(target);
    if (direct) return direct;
    const dir = sub(target, at), len = Math.hypot(dir[0], dir[1]);
    if (len > 1e-6) {
      // Up to 15% of the drawing beyond the target, along the line from the text: a leader stopping short of the
      // plan (common in sketches, and in a model's reading of one) still names the first space it would enter.
      for (let step = 1; step <= Math.ceil((SPAN * 0.15) / (tolerance * 0.5)); step++) {
        const reach = (tolerance * 0.5 * step) / len;
        const hit = roomAt([target[0] + dir[0] * reach, target[1] + dir[1] * reach]);
        if (hit) return hit;
      }
    }
    if (!arrow) { const own = roomAt(at); if (own) return own; }
    const near = rooms.map((r) => ({ r, d: Math.min(...r.plan.map((p, i) => projectOnSegment(target, p, r.plan[(i + 1) % r.plan.length]).d)) }))
      .filter((x) => x.d <= tolerance).sort((a, b) => a.d - b.d)[0];
    return near?.r;
  };
  const issues: LayoutIssue[] = [];
  const named = new Map<string, string[]>();
  for (const label of reading.labels) {
    if (!ROOM_WORD.test(label.text) && !/[a-z]{3}/i.test(label.text)) continue;
    const room = labelRoom(toPlan(label.at), toPlan(label.target), label.arrow);
    if (!room) {
      issues.push({ kind: "label_outside", detail: `“${label.text}” points to a place no wall encloses.`, at: label.target, roomId: null });
      continue;
    }
    named.set(room.id, [...(named.get(room.id) ?? []), label.text.trim()]);
  }
  const outRooms = rooms.map((room) => {
    const labels = named.get(room.id) ?? [];
    const roomNames = labels.filter((text) => !/stair|step|door|window/i.test(text));
    if (!labels.length) issues.push({ kind: "unnamed_room", detail: "No label names this enclosed space.", at: toImage(centreOf(room.plan)), roomId: room.id });
    else if (new Set(roomNames.map((t) => t.toLowerCase())).size > 1 || roomNames.length > 1) {
      issues.push({ kind: "several_names", detail: `Named ${roomNames.map((t) => `“${t}”`).join(" and ")}: a partition between them may be missing.`, at: toImage(centreOf(room.plan)), roomId: room.id });
    }
    return {
      id: room.id, label: roomNames[0] ?? labels[0] ?? null, labels: labels.slice(0, 12),
      outline: room.plan.map(toImage), holes: room.holes.map((h) => h.map(toImage)), wallIds: room.wallIds,
      share: +(room.area / total).toFixed(4),
    };
  });
  if (!rooms.length) issues.push({ kind: "no_rooms", detail: "The walls read from this drawing enclose no room.", at: null, roomId: null });

  // Open wall ends: a wall end that meets nothing. Reported, never closed by guessing.
  const deg = nodes.map(() => 0);
  for (const e of edges) { deg[e.a]++; deg[e.b]++; }
  nodes.forEach((n, i) => { if (deg[i] === 1) issues.push({ kind: "open_end", detail: "A wall ends without meeting another wall.", at: toImage(n), roomId: null }); });

  const openings = reading.openings.map((o) => {
    const p = toPlan(o.at);
    const near = walls.map((w) => {
      const points = arcPoints(w.a, w.b, w.bulge);
      const d = Math.min(...points.slice(1).map((b, i) => projectOnSegment(p, points[i], b).d));
      return { w, d };
    }).sort((a, b) => a.d - b.d)[0];
    return { ...o, wallId: near && near.d <= tolerance * 2 ? near.w.id : null };
  });
  const roomLabels = new Map(outRooms.map((room) => [room.id, room.label]));
  const stairs = reading.stairs.map((s) => {
    const at = centreOf(s.points);
    const roomId = roomAt(toPlan(at))?.id ?? null;
    const label = roomId ? roomLabels.get(roomId) : null;
    const needsReview = Boolean(label && /classroom|toilet|bathroom|kitchen|bedroom|office|staff room/i.test(label) && !/stair|step|ramp/i.test(label));
    if (needsReview) issues.push({ kind: "stair_ambiguous", detail: `A trace interpreted as a stair lies inside “${label}”. Check it against furniture and other drawn marks.`.slice(0, 300), at, roomId });
    return { ...s, roomId, ...(needsReview ? { needsReview } : {}) };
  });
  return PlanLayout.parse({
    imageIndex, aspect,
    walls: walls.map((w) => ({ id: w.id, a: toImage(w.a), b: toImage(w.b), bulge: w.bulge / f.unit, outer: w.outer })),
    rooms: outRooms, openings, stairs, labels: reading.labels, issues: issues.slice(0, 120),
    ...(reading.columns?.length ? { columns: reading.columns } : {}),
    ...(reading.excludedZones?.length ? { excludedZones: reading.excludedZones } : {}),
    ...(reading.subPlans?.length ? { subPlans: reading.subPlans } : {}),
  });
}

function centreOf(points: P[]): P {
  return [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length];
}

/** The reading a layout stands for: its joined walls (a curve through its own midpoint), labels, openings and stairs. */
export function readingOf(layout: PlanLayout): LayoutReading {
  const toPlan = ([x, y]: P): P => [x * layout.aspect, y];
  return {
    walls: layout.walls.map((w) => {
      const mid = w.bulge ? arcPoints(toPlan(w.a), toPlan(w.b), w.bulge, 2)[1] : null;
      return {
        a: w.a,
        b: w.b,
        through: mid ? [mid[0] / layout.aspect, mid[1]] : null,
        outer: w.outer,
        ...(w.role ? { role: w.role } : {}),
        ...(w.thicknessPx !== undefined ? { thicknessPx: w.thicknessPx } : {}),
        ...(w.confidence ? { confidence: w.confidence } : {}),
        ...(w.provenance ? { provenance: w.provenance } : {}),
      };
    }),
    ovals: [],
    labels: layout.labels,
    openings: layout.openings.map(({ kind, at, ends }) => ({ kind, at, ...(ends ? { ends } : {}) })),
    stairs: layout.stairs.map(({ curved, points, entranceSteps }) => ({ curved, points, entranceSteps })),
    ...(layout.columns?.length ? { columns: layout.columns } : {}),
    ...(layout.excludedZones?.length ? { excludedZones: layout.excludedZones } : {}),
    ...(layout.subPlans?.length ? { subPlans: layout.subPlans } : {}),
  };
}

/** A point well inside a room (outside its holes), for placing its name. */
export function pointInRoom(room: PlanLayout["rooms"][number]): P {
  const ok = (p: P) => inside(p, room.outline) && !room.holes.some((h) => inside(p, h));
  const c = centreOf(room.outline);
  if (ok(c)) return c;
  const xs = room.outline.map((p) => p[0]), ys = room.outline.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // The grid point farthest from every edge: inside even an L-shaped room or a ring.
  let best: { p: P; d: number } | null = null;
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
    const p: P = [x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * j) / 12];
    if (!ok(p)) continue;
    const d = Math.min(...[room.outline, ...room.holes].flatMap((ring) => ring.map((q, k) => projectOnSegment(p, q, ring[(k + 1) % ring.length]).d)));
    if (!best || d > best.d) best = { p, d };
  }
  return best?.p ?? c;
}

export type LayoutEdit =
  | { op: "remove_wall"; wallId: string }
  | { op: "add_wall"; a: P; b: P }
  | { op: "name_room"; roomId: string; label: string };

/**
 * One correction from the 2D review, applied to the reading and laid out again deterministically, so walls stay
 * joined and the rooms between them are found again. No model call.
 */
export function correctLayout(layout: PlanLayout, edit: LayoutEdit): PlanLayout {
  const reading = readingOf(layout);
  if (edit.op === "remove_wall") {
    const index = layout.walls.findIndex((w) => w.id === edit.wallId);
    if (index >= 0) reading.walls.splice(index, 1);
  } else if (edit.op === "add_wall") {
    reading.walls.push({ a: edit.a, b: edit.b, through: null, outer: false });
  } else {
    const room = layout.rooms.find((r) => r.id === edit.roomId);
    if (!room) return layout;
    const at = pointInRoom(room);
    const inRoom = (p: P) => inside(p, room.outline) && !room.holes.some((h) => inside(p, h));
    // The new name replaces the labels that named this room.
    reading.labels = reading.labels.filter((l) => !(inRoom(l.target) || (room.labels.includes(l.text.trim()) && inRoom(l.at))));
    reading.labels.push({ text: edit.label.slice(0, 120), at, target: at, arrow: false });
  }
  const next = planLayout(LayoutReading.parse(reading), layout.imageIndex, layout.aspect);
  const signature = (room: PlanLayout["rooms"][number]) => [room.outline, ...room.holes]
    .map((ring) => ring.map(([x, y]) => `${x.toFixed(5)},${y.toFixed(5)}`).sort().join(" ")).sort().join("|");
  const former = new Map(layout.rooms.map((room) => [signature(room), room.id]));
  const reserved = new Set(former.values());
  const ids = new Map(next.rooms.map((room) => {
    let id = former.get(signature(room));
    if (!id) {
      let index = 1;
      while (reserved.has(`room-${index}`)) index++;
      id = `room-${index}`;
    }
    reserved.add(id);
    return [room.id, id];
  }));
  return {
    ...next,
    rooms: next.rooms.map((room) => ({ ...room, id: ids.get(room.id)! })),
    stairs: next.stairs.map((stair) => ({ ...stair, roomId: stair.roomId ? ids.get(stair.roomId) ?? null : null })),
    issues: next.issues.map((issue) => ({ ...issue, roomId: issue.roomId ? ids.get(issue.roomId) ?? null : null })),
  };
}
