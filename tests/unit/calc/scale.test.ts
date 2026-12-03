import { describe, expect, it } from "vitest";
import { COMMON_SCALES, cadUnits, scaleChange, scaleConvert, scaleIdentify } from "@/lib/calc/scale";

const get = (o: ReturnType<typeof scaleConvert>, label: string) => {
  if (!o.ok) throw new Error(o.errors.join());
  return o.result.values.find((v) => v.label === label)!.value;
};

describe("common scales", () => {
  it("spans 1:1 to 1:2500, ascending", () => {
    expect(COMMON_SCALES[0]).toBe(1);
    expect(COMMON_SCALES.at(-1)).toBe(2500);
    expect([...COMMON_SCALES].sort((a, b) => a - b)).toEqual([...COMMON_SCALES]);
    expect(COMMON_SCALES).toContain(100);
  });
});

describe("scaleConvert", () => {
  it("real to drawing", () => {
    const o = scaleConvert({ direction: "real-to-drawing", length: 5000, scale: "100" });
    expect(get(o, "Drawing length")).toBeCloseTo(50);
  });
  it("drawing to real", () => {
    expect(get(scaleConvert({ direction: "drawing-to-real", length: 50, scale: "100" }), "Real length")).toBeCloseTo(5000);
  });
  it("custom and 1:1", () => {
    expect(get(scaleConvert({ direction: "real-to-drawing", length: 100, scale: "custom", customScale: 37.5 }), "Drawing length")).toBeCloseTo(100 / 37.5);
    expect(get(scaleConvert({ direction: "real-to-drawing", length: 100, scale: "1" }), "Drawing length")).toBeCloseTo(100);
  });
  it("round trip", () => {
    const d = get(scaleConvert({ direction: "real-to-drawing", length: 12345, scale: "250" }), "Drawing length") as number;
    expect(get(scaleConvert({ direction: "drawing-to-real", length: d, scale: "250" }), "Real length")).toBeCloseTo(12345);
  });
  it("rejects zero, negative, missing, bad custom", () => {
    expect(scaleConvert({ direction: "real-to-drawing", length: 0, scale: "100" }).ok).toBe(false);
    expect(scaleConvert({ direction: "real-to-drawing", length: -1, scale: "100" }).ok).toBe(false);
    expect(scaleConvert({ direction: "real-to-drawing", scale: "100" }).ok).toBe(false);
    expect(scaleConvert({ direction: "real-to-drawing", length: 1, scale: "custom" }).ok).toBe(false);
    expect(scaleConvert({ direction: "real-to-drawing", length: 1, scale: "custom", customScale: 0 }).ok).toBe(false);
    expect(scaleConvert(undefined).ok).toBe(false);
  });
  it("huge values stay finite", () => {
    expect(scaleConvert({ direction: "drawing-to-real", length: 1e8, scale: "2500" }).ok).toBe(true);
    expect(scaleConvert({ direction: "drawing-to-real", length: 1e12, scale: "2500" }).ok).toBe(false);
  });
});

describe("scaleChange", () => {
  it("1:100 to 1:50 doubles", () => {
    const o = scaleChange({ length: 30, fromScale: "100", toScale: "50" });
    if (!o.ok) throw new Error();
    expect(o.result.values.find((v) => v.label === "Scale factor")!.value).toBeCloseTo(2);
    expect(o.result.values.find((v) => v.label === "Resize to")!.value).toBeCloseTo(200);
    expect(o.result.values.find((v) => v.label === "New drawing length")!.value).toBeCloseTo(60);
  });
  it("1:50 to 1:200 quarter", () => {
    const o = scaleChange({ length: 80, fromScale: "50", toScale: "200" });
    if (!o.ok) throw new Error();
    expect(o.result.values.find((v) => v.label === "Scale factor")!.value).toBeCloseTo(0.25);
  });
});

describe("scaleIdentify", () => {
  it("snaps to the nearest common scale and reports the exact ratio", () => {
    const o = scaleIdentify({ real: 10000, drawn: 101 });
    if (!o.ok) throw new Error();
    expect(o.result.values.find((v) => v.label === "Nearest common scale")!.value).toBe("1:100");
    expect(o.result.values.find((v) => v.label === "Exact ratio")!.value).toBe("1:99.01");
    expect(o.result.warnings).toEqual([]);
  });
  it("warns when far from any common scale", () => {
    const o = scaleIdentify({ real: 10000, drawn: 70 }); // 1:142.9 sits between 125 and 150
    if (!o.ok) throw new Error();
    expect(o.result.warnings.length).toBe(1);
  });
  it("handles exact and rejects zero", () => {
    const o = scaleIdentify({ real: 3000, drawn: 60 });
    if (!o.ok) throw new Error();
    expect(o.result.values.find((v) => v.label === "Nearest common scale")!.value).toBe("1:50");
    expect(scaleIdentify({ real: 3000, drawn: 0 }).ok).toBe(false);
  });
});

describe("cadUnits", () => {
  it("mm drawing to metres is 0.001, m to mm is 1000", () => {
    const a = cadUnits({ drawingUnit: "mm", targetUnit: "m", scale: "100", textHeight: 2.5 });
    const b = cadUnits({ drawingUnit: "m", targetUnit: "mm", scale: "100", textHeight: 2.5 });
    if (!a.ok || !b.ok) throw new Error();
    expect(a.result.values.find((v) => v.label === "Unit scale factor")!.value).toBeCloseTo(0.001);
    expect(b.result.values.find((v) => v.label === "Unit scale factor")!.value).toBeCloseTo(1000);
  });
  it("text height and viewport scale for 1:100", () => {
    const mm = cadUnits({ drawingUnit: "mm", targetUnit: "mm", scale: "100", textHeight: 2.5 });
    const m = cadUnits({ drawingUnit: "m", targetUnit: "m", scale: "100", textHeight: 2.5 });
    if (!mm.ok || !m.ok) throw new Error();
    expect(mm.result.values.find((v) => v.label === "Text height in model")!.value).toBeCloseTo(250);
    expect(mm.result.values.find((v) => v.label === "Viewport zoom (XP)")!.value).toBeCloseTo(0.01);
    expect(m.result.values.find((v) => v.label === "Text height in model")!.value).toBeCloseTo(0.25);
    expect(m.result.values.find((v) => v.label === "Viewport zoom (XP)")!.value).toBeCloseTo(10);
    expect(mm.result.values.find((v) => v.label === "Scale a 1:100 drawing up to full size")!.value).toBe(100);
  });
});
