import { builtUpArea, roomArea, shapeArea, volumeCalc } from "@/lib/calc/area";
import { ramp, staircase } from "@/lib/calc/circulation";
import { concreteMix, finishes, masonry } from "@/lib/calc/materials";
import { occupancy, parking, siteCoverage } from "@/lib/calc/planning";
import { printResolution, sheetSize } from "@/lib/calc/print";
import { cadUnits, scaleChange, scaleConvert, scaleIdentify } from "@/lib/calc/scale";
import { fmt, type Outcome } from "@/lib/calc/types";
import { areaConvert, lengthConvert, volumeConvert } from "@/lib/calc/units";
import { calculatorBySlug } from "@/features/calculators/registry";
import type { CalculatorBlock, CalculatorFieldSpec } from "./schema";

type CalculatorRunner = {
  run: (inputs: Record<string, unknown>) => Outcome;
  defaults: Record<string, unknown>;
  fields: CalculatorFieldSpec[];
};

const CALCULATOR_RUNNERS: Record<string, CalculatorRunner> = {
  "scale-convert": {
    run: scaleConvert,
    defaults: { direction: "real-to-drawing", length: 5000, scale: "100" },
    fields: [
      {
        key: "direction",
        label: "Direction",
        type: "select",
        options: [
          { label: "Real → Drawing", value: "real-to-drawing" },
          { label: "Drawing → Real", value: "drawing-to-real" },
        ],
      },
      { key: "length", label: "Length", type: "number", unit: "mm", min: 1, step: 100 },
      {
        key: "scale",
        label: "Scale (1:n)",
        type: "select",
        options: ["10", "20", "50", "100", "200", "500"].map((v) => ({ label: `1:${v}`, value: v })),
      },
    ],
  },
  "scale-change": {
    run: (inputs) => scaleChange({
      ...inputs,
      fromScale: inputs.fromScale !== undefined ? String(inputs.fromScale) : undefined,
      toScale: inputs.toScale !== undefined ? String(inputs.toScale) : undefined,
    }),
    defaults: { length: 100, fromScale: "100", toScale: "50" },
    fields: [
      { key: "length", label: "Line length", type: "number", unit: "mm", min: 1, step: 10 },
      {
        key: "fromScale",
        label: "From 1:",
        type: "select",
        options: ["10", "20", "50", "100", "200", "500"].map((v) => ({ label: `1:${v}`, value: v })),
      },
      {
        key: "toScale",
        label: "To 1:",
        type: "select",
        options: ["10", "20", "50", "100", "200", "500"].map((v) => ({ label: `1:${v}`, value: v })),
      },
    ],
  },
  "scale-identify": {
    run: scaleIdentify,
    defaults: { real: 4500, drawn: 45 },
    fields: [
      { key: "real", label: "Real length", type: "number", unit: "mm", min: 1 },
      { key: "drawn", label: "Drawn length", type: "number", unit: "mm", min: 0.1 },
    ],
  },
  "cad-units": {
    run: cadUnits,
    defaults: { drawingUnit: "mm", targetUnit: "m", scale: "100", textHeight: 2.5 },
    fields: [
      {
        key: "drawingUnit",
        label: "Drawing units",
        type: "select",
        options: [{ label: "Millimetres (mm)", value: "mm" }, { label: "Metres (m)", value: "m" }],
      },
      {
        key: "targetUnit",
        label: "Target units",
        type: "select",
        options: [{ label: "Millimetres (mm)", value: "mm" }, { label: "Metres (m)", value: "m" }],
      },
      {
        key: "scale",
        label: "Plot scale",
        type: "select",
        options: ["10", "20", "50", "100", "200", "500"].map((v) => ({ label: `1:${v}`, value: v })),
      },
      { key: "textHeight", label: "Paper text height", type: "number", unit: "mm", min: 0.5, step: 0.5 },
    ],
  },
  length: {
    run: lengthConvert,
    defaults: { value: 3.6, from: "m" },
    fields: [{ key: "value", label: "Value", type: "number", step: 0.1 }],
  },
  "area-units": {
    run: areaConvert,
    defaults: { value: 120, from: "m2" },
    fields: [{ key: "value", label: "Area", type: "number", step: 5 }],
  },
  "volume-units": {
    run: volumeConvert,
    defaults: { value: 12, from: "m3" },
    fields: [{ key: "value", label: "Volume", type: "number", step: 1 }],
  },
  "shape-area": {
    run: shapeArea,
    defaults: { shape: "rectangle", length: 12, width: 8 },
    fields: [
      { key: "length", label: "Length", type: "number", unit: "m", min: 0.1, step: 0.5 },
      { key: "width", label: "Width", type: "number", unit: "m", min: 0.1, step: 0.5 },
    ],
  },
  "room-area": {
    run: roomArea,
    defaults: { length: 5.4, width: 4.2, height: 3.0, openings: [], paintCeiling: "yes" },
    fields: [
      { key: "length", label: "Length", type: "number", unit: "m", min: 0.5, step: 0.2 },
      { key: "width", label: "Width", type: "number", unit: "m", min: 0.5, step: 0.2 },
      { key: "height", label: "Height", type: "number", unit: "m", min: 1.5, step: 0.1 },
    ],
  },
  "built-up-area": {
    run: builtUpArea,
    defaults: { carpet: 120, walls: 16, balcony: 0, balconyInBuiltUp: "no", loading: 20 },
    fields: [
      { key: "carpet", label: "Carpet area", type: "number", unit: "m²", min: 1, step: 5 },
      { key: "walls", label: "Wall area", type: "number", unit: "m²", min: 0, step: 2 },
      { key: "loading", label: "Common-area loading", type: "number", unit: "%", min: 0, step: 5 },
    ],
  },
  volume: {
    run: volumeCalc,
    defaults: { mode: "concrete", length: 10, width: 6, depth: 0.15, wastage: 5 },
    fields: [
      { key: "length", label: "Length", type: "number", unit: "m", min: 0.1 },
      { key: "width", label: "Width", type: "number", unit: "m", min: 0.1 },
      { key: "depth", label: "Thickness", type: "number", unit: "m", min: 0.02, step: 0.05 },
    ],
  },
  staircase: {
    run: staircase,
    defaults: {
      rise: 3200,
      desiredRiser: 165,
      tread: 280,
      width: 1200,
      layout: "dog-legged",
      landingLength: 1200,
      landingWidth: 2500,
    },
    fields: [
      { key: "rise", label: "Floor height", type: "number", unit: "mm", min: 600, step: 100 },
      { key: "desiredRiser", label: "Target riser", type: "number", unit: "mm", min: 120, step: 5 },
      { key: "tread", label: "Tread", type: "number", unit: "mm", min: 220, step: 10 },
      { key: "width", label: "Clear width", type: "number", unit: "mm", min: 800, step: 100 },
      {
        key: "layout",
        label: "Layout",
        type: "select",
        options: [
          { label: "Straight", value: "straight" },
          { label: "Dog-legged", value: "dog-legged" },
          { label: "L-shaped", value: "l-shaped" },
          { label: "U-shaped", value: "u-shaped" },
        ],
      },
    ],
  },
  ramp: {
    run: ramp,
    defaults: { rise: 0.9, gradientMode: "ratio", gradient: 12, available: 12, width: 1.5 },
    fields: [
      { key: "rise", label: "Rise", type: "number", unit: "m", min: 0.05, step: 0.05 },
      { key: "gradient", label: "1:n slope", type: "number", min: 5, step: 1 },
      { key: "available", label: "Available run", type: "number", unit: "m", min: 0.5, step: 0.5 },
      { key: "width", label: "Width", type: "number", unit: "m", min: 0.9, step: 0.1 },
    ],
  },
  "site-coverage": {
    run: siteCoverage,
    defaults: { site: 1200, footprint: 420, floors: 1440, landscape: 300, other: 120, maxCoverage: 40, maxFar: 1.5 },
    fields: [
      { key: "site", label: "Site area", type: "number", unit: "m²", min: 10, step: 50 },
      { key: "footprint", label: "Footprint", type: "number", unit: "m²", min: 0, step: 20 },
      { key: "floors", label: "Total floors", type: "number", unit: "m²", min: 0, step: 50 },
      { key: "landscape", label: "Landscape", type: "number", unit: "m²", min: 0, step: 20 },
    ],
  },
  parking: {
    run: parking,
    defaults: { spaces: 24, length: 5.0, width: 2.5, circulation: 45 },
    fields: [
      { key: "spaces", label: "Car spaces", type: "number", min: 0, step: 1 },
      { key: "circulation", label: "Circulation %", type: "number", unit: "%", min: 0, step: 5 },
    ],
  },
  occupancy: {
    run: occupancy,
    defaults: { mode: "occupancy", area: 480, perPerson: 4.5 },
    fields: [
      { key: "area", label: "Usable floor area", type: "number", unit: "m²", min: 1, step: 20 },
      { key: "perPerson", label: "Area / person", type: "number", unit: "m²", min: 0.5, step: 0.5 },
    ],
  },
  "sheet-size": {
    run: sheetSize,
    defaults: { sheet: "A1", orientation: "landscape", top: 15, right: 15, bottom: 15, left: 25, scale: "fit" },
    fields: [
      {
        key: "sheet",
        label: "ISO Sheet",
        type: "select",
        options: ["A0", "A1", "A2", "A3", "A4"].map((v) => ({ label: v, value: v })),
      },
      {
        key: "orientation",
        label: "Orientation",
        type: "select",
        options: [
          { label: "Landscape", value: "landscape" },
          { label: "Portrait", value: "portrait" },
        ],
      },
    ],
  },
  "print-resolution": {
    run: printResolution,
    defaults: { mode: "pixels", width: 841, height: 594, dpi: 300 },
    fields: [{ key: "dpi", label: "DPI", type: "number", min: 72, step: 50 }],
  },
  masonry: {
    run: masonry,
    defaults: { kind: "brick", area: 36, length: 0.215, height: 0.065, depth: 0.1025, joint: 0.01, layers: 1, waste: 7 },
    fields: [
      { key: "area", label: "Net wall area", type: "number", unit: "m²", min: 0.5, step: 2 },
      { key: "waste", label: "Waste", type: "number", unit: "%", min: 0, step: 1 },
    ],
  },
  finishes: {
    run: finishes,
    defaults: { mode: "tiles", area: 48, length: 0.6, width: 0.6, pack: 4, waste: 8 },
    fields: [
      { key: "area", label: "Net area", type: "number", unit: "m²", min: 0.5, step: 2 },
      { key: "waste", label: "Waste", type: "number", unit: "%", min: 0, step: 1 },
    ],
  },
  "concrete-mix": {
    run: concreteMix,
    defaults: { volume: 10, waste: 5, dryFactor: 1.54, cement: 1, sand: 1.5, aggregate: 3, density: 1440, bag: 50 },
    fields: [
      { key: "volume", label: "Wet volume", type: "number", unit: "m³", min: 0.1, step: 1 },
      { key: "waste", label: "Waste", type: "number", unit: "%", min: 0, step: 1 },
    ],
  },
};

export function runCalculatorBlock(
  slug: string,
  partialInputs?: Record<string, unknown>,
  blockId?: string,
): CalculatorBlock | null {
  const entry = CALCULATOR_RUNNERS[slug];
  if (!entry) return null;
  const meta = calculatorBySlug(slug);
  const merged = { ...entry.defaults, ...(partialInputs ?? {}) };
  const outcome = entry.run(merged);
  const id = blockId ?? `calc-${slug}-${Date.now().toString(36)}`;
  if (!outcome.ok) {
    return {
      type: "calculator",
      id,
      slug,
      title: meta?.name ?? slug,
      subtitle: meta?.description,
      inputs: merged,
      fields: entry.fields,
      outcome: { ok: false, error: outcome.errors[0] ?? "Invalid calculator input." },
    };
  }
  const res = outcome.result;
  return {
    type: "calculator",
    id,
    slug,
    title: meta?.name ?? slug,
    subtitle: meta?.description,
    inputs: merged,
    fields: entry.fields,
    outcome: {
      ok: true,
      summary: res.summary,
      values: res.values.map((v) => ({
        label: v.label,
        value: typeof v.value === "number" ? fmt(v.value, v.precision ?? 3) : String(v.value),
        unit: v.unit,
      })),
      steps: res.steps,
      warnings: res.warnings,
      diagram: res.diagram,
    },
  };
}

export const SUPPORTED_CALCULATOR_SLUGS = Object.keys(CALCULATOR_RUNNERS);
