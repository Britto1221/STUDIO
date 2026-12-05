import { describe, expect, it } from "vitest";
import { getWallMidpointHandlePoint } from "@pascal-app/core";
import { arcPoints, bulgeThrough, planLayout, type LayoutReading } from "@/lib/vision/layout";
import { layoutSvg, wallLine } from "@/lib/vision/layout-svg";

// Invented plans, square images (aspect 1) unless said otherwise. Nothing here is taken from a real drawing.
type P = [number, number];
const wall = (a: P, b: P, outer = false, through: P | null = null) => ({ a, b, through, outer });
const reading = (r: Partial<LayoutReading>): LayoutReading => ({ walls: [], ovals: [], labels: [], openings: [], stairs: [], ...r });
const box = (x0: number, y0: number, x1: number, y1: number) => [
  wall([x0, y0], [x1, y0], true), wall([x1, y0], [x1, y1], true), wall([x1, y1], [x0, y1], true), wall([x0, y1], [x0, y0], true),
];
const label = (text: string, at: P, target: P = at, arrow = false) => ({ text, at, target, arrow });
/** Re-reads a layout as its own reading, as a correction round does with no changes. */
const again = (layout: ReturnType<typeof planLayout>): LayoutReading => reading({
  walls: layout.walls.map((w) => ({ a: w.a, b: w.b, through: w.bulge ? wallLine(w, layout.aspect, 2)[1] : null, outer: w.outer })),
  labels: layout.labels,
});

describe("curved walls use Pascal's sign convention", () => {
  it("puts the arc through the point it was read through, where Pascal draws it", () => {
    const a: P = [0, 0], b: P = [10, 0], through: P = [5, 3];
    const bulge = bulgeThrough(a, b, through);
    const mid = arcPoints(a, b, bulge, 2)[1];
    expect(mid[0]).toBeCloseTo(5, 6);
    expect(mid[1]).toBeCloseTo(3, 6);
    const pascal = getWallMidpointHandlePoint({ start: a, end: b, curveOffset: bulge } as never) as unknown as { x: number; y: number } | P;
    const [px, py] = Array.isArray(pascal) ? pascal : [pascal.x, pascal.y];
    expect(px).toBeCloseTo(5, 6);
    expect(py).toBeCloseTo(3, 6);
  });
  it("gives a straight wall no bulge", () => expect(bulgeThrough([0, 0], [10, 0], [5, 0])).toBe(0));
});

describe("walls are joined into one connected graph", () => {
  it("splits crossed partitions at their intersection and deduplicates partial overlaps", () => {
    const layout = planLayout(reading({ walls: [...box(0.1, 0.1, 0.9, 0.9),
      wall([0.5, 0.1], [0.5, 0.9]), wall([0.1, 0.5], [0.9, 0.5]), wall([0.28, 0.5], [0.75, 0.5]),
    ] }), 0, 1);
    expect(layout.rooms).toHaveLength(4);
    expect(layout.walls.filter((w) => [w.a, w.b].some(([x, y]) => x === 0.5 && y === 0.5))).toHaveLength(4);
    expect(layout.issues.some((issue) => issue.kind === "open_end")).toBe(false);
  });
  it("splits a wall where a partition meets it and closes a short gap", () => {
    // A partition drawn from the top wall stopping just short of the bottom wall.
    const layout = planLayout(reading({ walls: [...box(0.1, 0.1, 0.9, 0.9), wall([0.5, 0.1], [0.5, 0.885])] }), 0, 1);
    expect(layout.rooms).toHaveLength(2);
    expect(layout.issues.filter((i) => i.kind === "open_end")).toHaveLength(0);
    expect(layout.rooms[0].share).toBeCloseTo(0.5, 1);
  });
  it("draws a wall traced twice once, and makes nearly straight walls exact", () => {
    const layout = planLayout(reading({ walls: [...box(0.1, 0.1, 0.9, 0.9), wall([0.1, 0.1], [0.9, 0.102], true), wall([0.902, 0.1], [0.9, 0.9], true)] }), 0, 1);
    expect(layout.walls).toHaveLength(4);
    expect(layout.rooms).toHaveLength(1);
    for (const w of layout.walls) expect(w.a[0] === w.b[0] || w.a[1] === w.b[1]).toBe(true);
  });
  it("reports an open wall end instead of closing it", () => {
    const layout = planLayout(reading({ walls: [wall([0.1, 0.1], [0.9, 0.1]), wall([0.9, 0.1], [0.9, 0.9]), wall([0.9, 0.9], [0.1, 0.9])] }), 0, 1);
    expect(layout.rooms).toHaveLength(0);
    expect(layout.issues.map((i) => i.kind)).toEqual(expect.arrayContaining(["open_end", "no_rooms"]));
  });
});

describe("rooms come from the walls, not from the labels", () => {
  const threeRooms = [...box(0.1, 0.1, 0.9, 0.5), wall([0.37, 0.1], [0.37, 0.5]), wall([0.63, 0.1], [0.63, 0.5])];
  it("keeps three rooms that one label names", () => {
    const layout = planLayout(reading({ walls: threeRooms, labels: [label("Classrooms", [0.5, 0.7], [0.5, 0.45], true)] }), 0, 1);
    expect(layout.rooms).toHaveLength(3);
    expect(layout.rooms.filter((r) => r.label === "Classrooms")).toHaveLength(1);
    expect(layout.issues.filter((i) => i.kind === "unnamed_room")).toHaveLength(2);
  });
  it("keeps rooms with the same name apart", () => {
    const layout = planLayout(reading({ walls: threeRooms, labels: [label("Class", [0.2, 0.3]), label("Class", [0.5, 0.3]), label("Class", [0.8, 0.3])] }), 0, 1);
    expect(layout.rooms).toHaveLength(3);
    expect(layout.rooms.every((r) => r.label === "Class")).toBe(true);
    expect(layout.issues).toHaveLength(0);
  });
  it("flags two room names in one room as a missing partition", () => {
    const layout = planLayout(reading({ walls: box(0.1, 0.1, 0.9, 0.9), labels: [label("Office", [0.3, 0.5]), label("Store", [0.7, 0.5])] }), 0, 1);
    expect(layout.issues.map((i) => i.kind)).toContain("several_names");
  });
  it("gives text outside the plan to the room its arrow points into, not a room of its own", () => {
    // The arrow stops on the outer wall, as leaders often do.
    const layout = planLayout(reading({ walls: threeRooms, labels: [label("Library", [0.95, 0.3], [0.9, 0.3], true)] }), 0, 1);
    expect(layout.rooms).toHaveLength(3);
    const library = layout.rooms.find((r) => r.label === "Library")!;
    expect(Math.min(...library.outline.map((p) => p[0]))).toBeGreaterThan(0.6);
  });
  it("keeps a round room inside a curved hall as its own space, with the hall around it", () => {
    const layout = planLayout(reading({
      walls: box(0.1, 0.1, 0.9, 0.9),
      ovals: [{ center: [0.5, 0.5], rx: 0.15, ry: 0.15 }],
      labels: [label("Hall", [0.2, 0.2]), label("Art room", [0.5, 0.5])],
    }), 0, 1);
    expect(layout.rooms).toHaveLength(2);
    const hall = layout.rooms.find((r) => r.label === "Hall")!, art = layout.rooms.find((r) => r.label === "Art room")!;
    expect(hall.holes).toHaveLength(1);
    expect(art.share).toBeLessThan(hall.share);
    expect(layout.walls.filter((w) => w.bulge !== 0)).toHaveLength(8);
  });
  it("keeps aspect: an arc read in a wide image stays a circle in plan units", () => {
    const layout = planLayout(reading({ walls: box(0.1, 0.1, 0.9, 0.9), ovals: [{ center: [0.5, 0.5], rx: 0.1, ry: 0.2 }] }), 0, 2);
    const art = layout.rooms.find((r) => r.holes.length === 0)!;
    const xs = art.outline.map((p) => p[0] * 2), ys = art.outline.map((p) => p[1]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(Math.max(...ys) - Math.min(...ys), 1);
  });
});

describe("a layout is stable", () => {
  const plan = reading({
    walls: [
      ...box(0.05, 0.05, 0.95, 0.7),
      wall([0.35, 0.05], [0.35, 0.69]), wall([0.65, 0.06], [0.65, 0.7]), wall([0.05, 0.4], [0.34, 0.405]),
      wall([0.65, 0.3], [0.95, 0.3]), wall([0.75, 0.3], [0.75, 0.7]), wall([0.36, 0.4], [0.5, 0.55], false, [0.45, 0.45]),
    ],
    ovals: [{ center: [0.5, 0.25], rx: 0.06, ry: 0.06 }],
    labels: [label("Studio", [0.2, 0.2]), label("Store", [0.2, 0.55]), label("Office", [0.8, 0.15]), label("Lab", [1, 0.5], [0.95, 0.5], true)],
  });
  it("comes out the same every time", () => expect(planLayout(plan, 0, 1.4)).toEqual(planLayout(plan, 0, 1.4)));
  it("comes back unchanged when read back in", () => {
    const first = planLayout(plan, 0, 1.4);
    const second = planLayout(again(first), 0, 1.4);
    expect(second.walls.length).toBe(first.walls.length);
    expect(second.rooms.map((r) => [r.label, r.share])).toEqual(first.rooms.map((r) => [r.label, r.share]));
  });
  it("draws as SVG with one path per room and one line per wall", () => {
    const layout = planLayout(plan, 0, 1.4);
    const svg = layoutSvg(layout, { width: 700, height: 500, mode: "plan" });
    expect(svg.match(/data-room=/g)).toHaveLength(layout.rooms.length);
    expect(svg.match(/data-wall=/g)).toHaveLength(layout.walls.length);
  });
});
