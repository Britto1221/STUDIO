import { describe, expect, it } from "vitest";
import { convert, formatFeetInches, parseFeetInches, lengthUnits, areaUnits, volumeUnits } from "@/lib/calc/units";

describe("convert", () => {
  it("length basics", () => {
    expect(convert("length", 1, "m", "mm")).toBeCloseTo(1000);
    expect(convert("length", 1, "ft", "in")).toBeCloseTo(12);
    expect(convert("length", 1, "yd", "ft")).toBeCloseTo(3);
    expect(convert("length", 1, "km", "m")).toBeCloseTo(1000);
    expect(convert("length", 0, "m", "ft")).toBe(0);
  });
  it("round-trips every unit", () => {
    for (const dim of ["length", "area", "volume"] as const) {
      const units = Object.keys({ length: lengthUnits, area: areaUnits, volume: volumeUnits }[dim]);
      for (const a of units) for (const b of units) {
        expect(convert(dim, convert(dim, 123.456, a, b), b, a)).toBeCloseTo(123.456, 6);
      }
    }
  });
  it("area and volume", () => {
    expect(convert("area", 1, "ha", "m2")).toBe(10000);
    expect(convert("area", 1, "acre", "m2")).toBeCloseTo(4046.8564, 3);
    expect(convert("area", 100, "ft2", "m2")).toBeCloseTo(9.290304, 6);
    expect(convert("volume", 1, "m3", "l")).toBeCloseTo(1000);
    expect(convert("volume", 1, "m3", "ft3")).toBeCloseTo(35.3147, 3);
  });
  it("huge values stay finite", () => {
    expect(Number.isFinite(convert("length", 1e12, "km", "mm"))).toBe(true);
  });
  it("throws on unknown unit", () => {
    expect(() => convert("length", 1, "xx", "m")).toThrow();
  });
});

describe("feet and inches", () => {
  it("parses common forms to mm", () => {
    expect(parseFeetInches(`5'-7 1/2"`)).toBeCloseTo(5 * 304.8 + 7.5 * 25.4, 6);
    expect(parseFeetInches(`5' 7"`)).toBeCloseTo(5 * 304.8 + 7 * 25.4, 6);
    expect(parseFeetInches(`5ft 7in`)).toBeCloseTo(5 * 304.8 + 7 * 25.4, 6);
    expect(parseFeetInches(`5'`)).toBeCloseTo(1524, 6);
    expect(parseFeetInches(`7 1/2"`)).toBeCloseTo(190.5, 6);
    expect(parseFeetInches(`1/2"`)).toBeCloseTo(12.7, 6);
    expect(parseFeetInches(`5.5'`)).toBeCloseTo(1676.4, 6);
    expect(parseFeetInches(`-2'-6"`)).toBeCloseTo(-762, 6);
  });
  it("rejects nonsense", () => {
    expect(parseFeetInches("")).toBeNull();
    expect(parseFeetInches("abc")).toBeNull();
    expect(parseFeetInches(`5'-7 1/0"`)).toBeNull();
    expect(parseFeetInches("67")).toBeNull();
  });
  it("formats to nearest 1/16", () => {
    expect(formatFeetInches(5 * 304.8 + 7.5 * 25.4)).toBe(`5'-7 1/2"`);
    expect(formatFeetInches(0)).toBe(`0"`);
    expect(formatFeetInches(1524)).toBe(`5'-0"`);
    expect(formatFeetInches(190.5)).toBe(`7 1/2"`);
    expect(formatFeetInches(25.4 * 0.3)).toBe(`5/16"`);
    expect(formatFeetInches(25.4 * 11.99)).toBe(`1'-0"`); // rounds up into the next foot
    expect(formatFeetInches(-762)).toBe(`-2'-6"`);
  });
  it("round-trips parse(format)", () => {
    const mm = 3456.7;
    const back = parseFeetInches(formatFeetInches(mm))!;
    expect(Math.abs(back - mm)).toBeLessThanOrEqual(25.4 / 32 + 1e-6);
  });
});
