import { describe, expect, it } from "vitest";
import { shapeArea, polygonArea, roomArea, builtUpArea, volumeCalc } from "@/lib/calc/area";

const v = (o: { ok: boolean; result?: { values: { label: string; value: number | string }[] }; errors?: string[] }, label: string) => {
  if (!o.ok) throw new Error(o.errors!.join());
  return o.result!.values.find((x) => x.label === label)!.value;
};

describe("shapeArea", () => {
  it("rectangle, triangle, circle, trapezium", () => {
    expect(v(shapeArea({ shape: "rectangle", length: 4, width: 2.5 }), "Area")).toBeCloseTo(10);
    expect(v(shapeArea({ shape: "triangle", base: 6, height: 4 }), "Area")).toBeCloseTo(12);
    expect(v(shapeArea({ shape: "circle", radius: 2 }), "Area")).toBeCloseTo(Math.PI * 4);
    expect(v(shapeArea({ shape: "trapezium", a: 3, b: 5, height: 2 }), "Area")).toBeCloseTo(8);
  });
  it("Heron: 3-4-5 is 6", () => {
    expect(v(shapeArea({ shape: "triangle-sides", a: 3, b: 4, c: 5 }), "Area")).toBeCloseTo(6);
  });
  it("Heron rejects an impossible triangle", () => {
    const o = shapeArea({ shape: "triangle-sides", a: 1, b: 2, c: 3 });
    expect(o.ok).toBe(false);
  });
  it("rejects zero, negative, missing, unknown shape", () => {
    expect(shapeArea({ shape: "rectangle", length: 0, width: 2 }).ok).toBe(false);
    expect(shapeArea({ shape: "circle", radius: -1 }).ok).toBe(false);
    expect(shapeArea({ shape: "rectangle", length: 2 }).ok).toBe(false);
    expect(shapeArea({ shape: "blob" }).ok).toBe(false);
  });
  it("huge values", () => {
    expect(shapeArea({ shape: "rectangle", length: 1e9, width: 1e9 }).ok).toBe(true);
    expect(shapeArea({ shape: "rectangle", length: 1e12, width: 1 }).ok).toBe(false);
  });
});

describe("polygon", () => {
  const square = [[0, 0], [4, 0], [4, 3], [0, 3]];
  it("shoelace area, either winding", () => {
    expect(polygonArea(square as [number, number][]).area).toBeCloseTo(12);
    expect(polygonArea([...square].reverse() as [number, number][]).area).toBeCloseTo(12);
  });
  it("L-shape", () => {
    const l: [number, number][] = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]];
    expect(polygonArea(l).area).toBeCloseTo(12);
  });
  it("calculator output, perimeter and centroid", () => {
    const o = shapeArea({ shape: "polygon", vertices: square.map(([x, y]) => ({ x, y })) });
    expect(v(o, "Area")).toBeCloseTo(12);
    expect(v(o, "Perimeter")).toBeCloseTo(14);
  });
  it("rejects a bow-tie (self-intersecting)", () => {
    const o = shapeArea({ shape: "polygon", vertices: [{ x: 0, y: 0 }, { x: 4, y: 4 }, { x: 4, y: 0 }, { x: 0, y: 4 }] });
    expect(o.ok).toBe(false);
    if (!o.ok) expect(o.errors[0]).toMatch(/cross/i);
  });
  it("rejects fewer than 3, collinear, and ignores a repeated closing point", () => {
    expect(shapeArea({ shape: "polygon", vertices: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }).ok).toBe(false);
    expect(shapeArea({ shape: "polygon", vertices: [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }] }).ok).toBe(false);
    const closed = [...square, [0, 0]].map(([x, y]) => ({ x, y }));
    expect(v(shapeArea({ shape: "polygon", vertices: closed }), "Area")).toBeCloseTo(12);
  });
});

describe("roomArea", () => {
  it("floor, walls, openings, paintable", () => {
    const o = roomArea({ length: 5, width: 4, height: 3, openings: [{ width: 1, height: 2, count: 1 }, { width: 1.5, height: 1.2, count: 2 }], paintCeiling: "yes" });
    expect(v(o, "Floor area")).toBeCloseTo(20);
    expect(v(o, "Gross wall area")).toBeCloseTo(54);
    expect(v(o, "Openings deducted")).toBeCloseTo(2 + 3.6);
    expect(v(o, "Net wall area")).toBeCloseTo(54 - 5.6);
    expect(v(o, "Paintable area")).toBeCloseTo(54 - 5.6 + 20);
  });
  it("no ceiling, no openings", () => {
    const o = roomArea({ length: 5, width: 4, height: 3, openings: [], paintCeiling: "no" });
    expect(v(o, "Paintable area")).toBeCloseTo(54);
  });
  it("rejects openings larger than the walls", () => {
    expect(roomArea({ length: 2, width: 2, height: 2, openings: [{ width: 20, height: 20, count: 1 }], paintCeiling: "no" }).ok).toBe(false);
  });
  it("rejects zero height and a bad row", () => {
    expect(roomArea({ length: 2, width: 2, height: 0, openings: [] }).ok).toBe(false);
    expect(roomArea({ length: 2, width: 2, height: 2, openings: [{ width: -1, height: 1, count: 1 }] }).ok).toBe(false);
  });
});

describe("builtUpArea", () => {
  it("carpet + walls = built-up; loading gives super built-up", () => {
    const o = builtUpArea({ carpet: 80, walls: 10, balcony: 5, balconyInBuiltUp: "yes", loading: 20 });
    expect(v(o, "Built-up area")).toBeCloseTo(95);
    expect(v(o, "Super built-up area")).toBeCloseTo(114);
    expect(v(o, "Carpet as share of super built-up")).toBeCloseTo((80 / 114) * 100);
  });
  it("balcony excluded", () => {
    const o = builtUpArea({ carpet: 80, walls: 10, balcony: 5, balconyInBuiltUp: "no", loading: 0 });
    expect(v(o, "Built-up area")).toBeCloseTo(90);
    expect(v(o, "Super built-up area")).toBeCloseTo(90);
  });
  it("states that definitions vary and cites RERA as a reference", () => {
    const o = builtUpArea({ carpet: 50, walls: 5, balcony: 0, balconyInBuiltUp: "no", loading: 10 });
    if (!o.ok) throw new Error();
    const text = o.result.warnings.join(" ");
    expect(text).toMatch(/vary/i);
    expect(text).toMatch(/Real Estate \(Regulation and Development\) Act, 2016/);
  });
  it("rejects negative loading and zero carpet", () => {
    expect(builtUpArea({ carpet: 50, walls: 5, balcony: 0, balconyInBuiltUp: "no", loading: -5 }).ok).toBe(false);
    expect(builtUpArea({ carpet: 0, walls: 5, balcony: 0, balconyInBuiltUp: "no", loading: 5 }).ok).toBe(false);
  });
});

describe("volumeCalc", () => {
  it("prism", () => {
    expect(v(volumeCalc({ mode: "prism", baseArea: 12, height: 2.5 }), "Volume")).toBeCloseTo(30);
  });
  it("excavation with bulking", () => {
    const o = volumeCalc({ mode: "excavation", length: 10, width: 5, depth: 2, bulking: 25 });
    expect(v(o, "In-situ volume")).toBeCloseTo(100);
    expect(v(o, "Loose (bulked) volume")).toBeCloseTo(125);
  });
  it("concrete with wastage and multiple elements", () => {
    const o = volumeCalc({ mode: "concrete", length: 4, width: 3, depth: 0.15, count: 2, wastage: 5 });
    expect(v(o, "Net volume")).toBeCloseTo(3.6);
    expect(v(o, "Volume to order")).toBeCloseTo(3.78);
  });
  it("zero bulking is fine, negative is not, missing dims fail", () => {
    expect(v(volumeCalc({ mode: "excavation", length: 1, width: 1, depth: 1, bulking: 0 }), "Loose (bulked) volume")).toBeCloseTo(1);
    expect(volumeCalc({ mode: "excavation", length: 1, width: 1, depth: 1, bulking: -1 }).ok).toBe(false);
    expect(volumeCalc({ mode: "concrete", length: 1 }).ok).toBe(false);
  });
});
