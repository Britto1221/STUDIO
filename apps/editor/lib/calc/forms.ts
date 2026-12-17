import { builtUpArea, carpetArea, roomArea, shapeArea, volumeCalc } from '@/lib/calc/area'
import { ramp, staircase } from '@/lib/calc/circulation'
import { concreteMix, finishes, masonry } from '@/lib/calc/materials'
import { occupancy, parking, siteCoverage } from '@/lib/calc/planning'
import { ISO_SHEETS, printResolution, sheetSize } from '@/lib/calc/print'
import { COMMON_SCALES, cadUnits, scaleChange, scaleConvert, scaleIdentify } from '@/lib/calc/scale'
import type { Outcome } from '@/lib/calc/types'
import {
  areaConvert,
  convert,
  DIMS,
  type Dim,
  lengthConvert,
  UNIT_LABEL,
  volumeConvert,
} from '@/lib/calc/units'

export type Fields = Record<string, string>
export type UnitSystem = 'metric' | 'imperial'
type Option = readonly [value: string, label: string]
type NumberField = { type: 'number'; base?: string; dimension?: Dim; suffix?: string }
type ChoiceField = { type: 'choice'; options: Option[]; numeric?: boolean }
type TextField = { type: 'text' | 'rows'; columns?: string[]; base?: string; dimension?: Dim }
export type Field = (NumberField | ChoiceField | TextField) & {
  key: string
  label: string
  initial?: string
  optional?: boolean
  hint?: string
}

const number = (
  key: string,
  label: string,
  suffix?: string,
  initial?: string,
  optional = false,
): Field => ({ type: 'number', key, label, suffix, initial, optional })
const measure = (
  key: string,
  label: string,
  base = 'm',
  initial?: string,
  optional = false,
): Field => ({
  type: 'number',
  key,
  label,
  base,
  initial,
  optional,
  dimension: base === 'm2' ? 'area' : base === 'm3' || base === 'l' ? 'volume' : 'length',
})
const choice = (
  key: string,
  label: string,
  options: Option[],
  initial = options[0]![0],
  numeric = false,
): Field => ({ type: 'choice', key, label, initial, options, numeric })
const text = (key: string, label: string, hint: string): Field => ({
  type: 'text',
  key,
  label,
  hint,
})
const rows = (
  key: string,
  label: string,
  columns: string[],
  base: string,
  hint: string,
  optional = false,
): Field => ({
  type: 'rows',
  key,
  label,
  columns,
  base,
  hint,
  optional,
  dimension: base === 'm2' ? 'area' : 'length',
})
const options = (values: string[]): Option[] =>
  values.map((value) => [value, UNIT_LABEL[value] ?? value])
const unitChoice = (dim: Dim, extras: Option[] = []) =>
  choice('from', 'Input unit', [...options(Object.keys(DIMS[dim].units)), ...extras])
const scaleOptions: Option[] = [
  ...COMMON_SCALES.map((n): Option => [String(n), `1:${n}`]),
  ['custom', 'Custom ratio'],
]
const percent = (key: string, label: string, initial?: string, optional = false) =>
  number(key, label, '%', initial, optional)
const waste = percent('waste', 'Waste allowance', '0')
const yesNo: Option[] = [
  ['no', 'No'],
  ['yes', 'Yes'],
]

function scale(
  fields: Fields,
  key = 'scale',
  label = 'Scale',
  initial = '100',
  customKey = 'customScale',
  fit = false,
) {
  return [
    choice(
      key,
      label,
      fit ? [['fit', 'Largest exact fit'], ...scaleOptions] : scaleOptions,
      initial,
    ),
    ...(fields[key] === 'custom' ? [number(customKey, `${label} denominator`, '1:')] : []),
  ]
}

type Config = {
  calculate(input: unknown): Outcome
  fields(values: Fields, system: UnitSystem): Field[]
  sources?: { label: string; href: string }[]
}

const iso = {
  label: 'ISO 216:2007 · international trimmed paper sizes',
  href: 'https://www.iso.org/standard/36631.html',
}

export const FORMS: Record<string, Config | undefined> = {
  'scale-convert': {
    calculate: scaleConvert,
    fields: (f) => [
      choice('direction', 'Direction', [
        ['real-to-drawing', 'Real to drawing'],
        ['drawing-to-real', 'Drawing to real'],
      ]),
      measure('length', 'Length', f.direction === 'drawing-to-real' ? 'mm' : 'm'),
      ...scale(f),
    ],
  },
  'scale-change': {
    calculate: scaleChange,
    fields: (f) => [
      measure('length', 'Current drawing length', 'mm', '1'),
      ...scale(f, 'fromScale', 'Current scale', '100', 'fromCustom'),
      ...scale(f, 'toScale', 'Target scale', '50', 'toCustom'),
    ],
  },
  'scale-identify': {
    calculate: scaleIdentify,
    fields: () => [
      measure('real', 'Real length', 'm'),
      measure('drawn', 'Measured drawing length', 'mm'),
    ],
  },
  'cad-units': {
    calculate: cadUnits,
    fields: (f) => [
      choice('drawingUnit', 'Model unit', options(['mm', 'm'])),
      choice('targetUnit', 'Target unit', options(['m', 'mm'])),
      measure('textHeight', 'Text height on paper', 'mm', '2.5'),
      ...scale(f),
    ],
    sources: [
      {
        label: 'Autodesk AutoCAD · ZOOM command and paper-space XP',
        href: 'https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-Core/files/GUID-66E7DB72-B2A7-4166-9970-9E19CC06F739.htm',
      },
    ],
  },
  length: {
    calculate: lengthConvert,
    fields: (f, system) => [
      {
        ...unitChoice('length', [['ftin', 'Feet and inches combined']]),
        initial: system === 'imperial' ? 'ft' : 'mm',
      },
      f.from === 'ftin'
        ? text('ftin', 'Feet and inches', `For example, 5′-7 1/2″ or 5 ft 7 in.`)
        : number('value', 'Length'),
      choice(
        'fraction',
        'Inch fraction precision',
        [2, 4, 8, 16, 32, 64].map((n) => [String(n), `1/${n} in`]),
        '16',
        true,
      ),
    ],
  },
  'area-units': {
    calculate: areaConvert,
    fields: (_, system) => [
      { ...unitChoice('area'), initial: system === 'imperial' ? 'ft2' : 'm2' },
      number('value', 'Area'),
    ],
  },
  'volume-units': {
    calculate: volumeConvert,
    fields: (_, system) => [
      { ...unitChoice('volume'), initial: system === 'imperial' ? 'ft3' : 'm3' },
      number('value', 'Volume'),
    ],
  },
  'shape-area': {
    calculate: shapeArea,
    fields: (f) => [
      choice('shape', 'Shape', [
        ['rectangle', 'Rectangle'],
        ['triangle', 'Triangle · base and height'],
        ['triangle-sides', 'Triangle · three sides'],
        ['circle', 'Circle'],
        ['trapezium', 'Trapezium'],
        ['polygon', 'Polygon'],
      ]),
      ...({
        triangle: [measure('base', 'Base'), measure('height', 'Height')],
        'triangle-sides': [measure('a', 'Side A'), measure('b', 'Side B'), measure('c', 'Side C')],
        circle: [measure('radius', 'Radius')],
        trapezium: [
          measure('a', 'Parallel side A'),
          measure('b', 'Parallel side B'),
          measure('height', 'Perpendicular height'),
        ],
        polygon: [
          rows(
            'vertices',
            'Polygon vertices',
            ['x', 'y'],
            'm',
            'One X, Y pair per line in boundary order. Example: 0, 0. Enter at least three vertices.',
          ),
        ],
      }[f.shape ?? 'rectangle'] ?? [measure('length', 'Length'), measure('width', 'Width')]),
    ],
  },
  'room-area': {
    calculate: roomArea,
    fields: () => [
      measure('length', 'Room length'),
      measure('width', 'Room width'),
      measure('height', 'Room height'),
      choice('paintCeiling', 'Include ceiling in paint area', yesNo),
      rows(
        'openings',
        'Wall openings (optional)',
        ['width', 'height', 'count'],
        'm',
        'One width, height, count row per line. Example: 0.9, 2.1, 1.',
        true,
      ),
    ],
  },
  'built-up-area': {
    calculate: (i) => ((i as Fields).mode === 'carpet' ? carpetArea(i) : builtUpArea(i)),
    fields: (f) => [
      choice('mode', 'Calculation', [
        ['built-up', 'Built-up and common area'],
        ['carpet', 'Estimate carpet area'],
      ]),
      ...(f.mode === 'carpet'
        ? [
            measure('internal', 'Internal floor area', 'm2'),
            measure('exclusions', 'Non-usable internal area', 'm2', '0'),
          ]
        : [
            measure('carpet', 'Carpet area', 'm2'),
            measure('walls', 'Wall area', 'm2', '0'),
            choice('balconyInBuiltUp', 'Count balcony in built-up area', yesNo),
            ...(f.balconyInBuiltUp === 'yes'
              ? [measure('balcony', 'Balcony area', 'm2', '0')]
              : []),
            percent('loading', 'Common-area loading', '0'),
          ]),
    ],
    sources: [
      {
        label: 'India Code · Real Estate (Regulation and Development) Act, 2016, section 2(k)',
        href: 'https://www.indiacode.nic.in/bitstream/123456789/18136/1/the_real_estate_%28regulation_and_development_%29_act%2C_2016_compressed.pdf#page=2',
      },
    ],
  },
  volume: {
    calculate: volumeCalc,
    fields: (f) => [
      choice('mode', 'Calculation', [
        ['prism', 'Prism'],
        ['excavation', 'Excavation'],
        ['concrete', 'Concrete'],
      ]),
      ...(!f.mode || f.mode === 'prism'
        ? [measure('baseArea', 'Base area', 'm2'), measure('height', 'Height')]
        : [
            measure('length', 'Length'),
            measure('width', 'Width'),
            measure('depth', f.mode === 'excavation' ? 'Depth' : 'Thickness'),
            ...(f.mode === 'excavation'
              ? [percent('bulking', 'Soil bulking', '0')]
              : [
                  number('count', 'Number of elements', undefined, '1'),
                  percent('wastage', 'Waste allowance', '0'),
                ]),
          ]),
    ],
  },
  staircase: {
    calculate: staircase,
    fields: (f) => [
      choice('layout', 'Staircase configuration', [
        ['straight', 'Straight'],
        ['dog-legged', 'Dog-legged · two flights'],
        ['l-shaped', 'L-shaped · two flights'],
        ['u-shaped', 'U-shaped · three flights'],
      ]),
      measure('rise', 'Floor-to-floor height', 'mm'),
      measure('desiredRiser', 'Desired riser height', 'mm'),
      measure('tread', 'Tread depth', 'mm'),
      measure('width', 'Stair width', 'mm'),
      ...(f.layout && f.layout !== 'straight'
        ? [
            measure('landingLength', 'Landing length along travel', 'mm'),
            measure('landingWidth', 'Landing width', 'mm'),
          ]
        : []),
    ],
  },
  ramp: {
    calculate: ramp,
    fields: (f) => [
      measure('rise', 'Level difference'),
      measure('width', 'Ramp width'),
      choice('gradientMode', 'Gradient format', [
        ['ratio', 'Rise to run · 1:n'],
        ['percent', 'Percentage'],
      ]),
      number(
        'gradient',
        f.gradientMode === 'percent' ? 'Gradient percentage' : 'Gradient ratio denominator',
        f.gradientMode === 'percent' ? '%' : '1:',
      ),
      measure('available', 'Available horizontal length'),
    ],
  },
  'site-coverage': {
    calculate: siteCoverage,
    fields: () => [
      measure('site', 'Site area', 'm2'),
      measure('footprint', 'Building footprint', 'm2', '0'),
      measure('floors', 'Total counted floor area', 'm2', '0'),
      measure('landscape', 'Landscape area', 'm2', '0'),
      measure('other', 'Other allocated outdoor area', 'm2', '0'),
      percent('maxCoverage', 'Maximum coverage', undefined, true),
      number('maxFar', 'Maximum FAR / FSI', undefined, undefined, true),
      percent('minOpen', 'Minimum open space', undefined, true),
      percent('minLandscape', 'Minimum landscape area', undefined, true),
    ],
  },
  parking: {
    calculate: parking,
    fields: () => [
      number('spaces', 'Parking spaces'),
      measure('length', 'Bay length'),
      measure('width', 'Bay width'),
      percent('circulation', 'Circulation allowance', '0'),
      measure('available', 'Available parking area', 'm2', undefined, true),
    ],
  },
  occupancy: {
    calculate: occupancy,
    fields: (f) => [
      choice('mode', 'Calculation', [
        ['occupancy', 'Occupancy estimate'],
        ['programme', 'Area programme and distribution'],
      ]),
      ...(f.mode === 'programme'
        ? [
            rows(
              'rows',
              'Programme allocations',
              ['name', 'count', 'area'],
              'm2',
              'One use name, quantity, area per space per line. Example: Studio, 2, 40.',
            ),
          ]
        : [
            measure('area', 'Usable floor area', 'm2'),
            measure('perPerson', 'Area per person', 'm2'),
            number('people', 'Target occupants', undefined, undefined, true),
          ]),
    ],
  },
  'sheet-size': {
    calculate: sheetSize,
    fields: (f) => [
      choice('sheet', 'ISO sheet', options(Object.keys(ISO_SHEETS)), 'A3'),
      choice('orientation', 'Orientation', [
        ['portrait', 'Portrait'],
        ['landscape', 'Landscape'],
      ]),
      ...['Top', 'Right', 'Bottom', 'Left'].map((side) =>
        measure(side.toLowerCase(), `${side} margin`, 'mm', '10'),
      ),
      measure('drawingWidth', 'Real drawing width', 'mm', undefined, true),
      measure('drawingHeight', 'Real drawing height', 'mm', undefined, true),
      ...scale(f, 'scale', 'Drawing scale', 'fit', 'customScale', true),
    ],
    sources: [
      iso,
      {
        label: 'CIP4 JDF specification · normative millimetre sizes for ISO A-series media',
        href: 'https://www.cip4.org/files/cip4-2022/Documents/Specifications/JDF%20Specification%201.7.pdf#page=840',
      },
    ],
  },
  'print-resolution': {
    calculate: printResolution,
    fields: (f) => [
      choice('mode', 'Calculation', [
        ['pixels', 'Print dimensions to pixels'],
        ['resize', 'Print resizing percentage'],
      ]),
      measure('width', f.mode === 'resize' ? 'Original width' : 'Print width', 'mm'),
      measure('height', f.mode === 'resize' ? 'Original height' : 'Print height', 'mm'),
      ...(f.mode === 'resize'
        ? [
            measure('targetWidth', 'Target width', 'mm'),
            measure('targetHeight', 'Target height', 'mm'),
          ]
        : [number('dpi', 'Print resolution', 'DPI', '300')]),
    ],
  },
  masonry: {
    calculate: masonry,
    fields: () => [
      choice('kind', 'Material', [
        ['brick', 'Brick'],
        ['block', 'Block'],
      ]),
      measure('area', 'Net wall face area', 'm2'),
      measure('length', 'Unit length', 'm', '0.215'),
      measure('height', 'Unit height', 'm', '0.065'),
      measure('depth', 'Unit depth', 'm', '0.1025'),
      measure('joint', 'Mortar joint thickness', 'm', '0.01'),
      number('layers', 'Identical leaves', undefined, '1'),
      waste,
    ],
  },
  finishes: {
    calculate: finishes,
    fields: (f) => [
      choice('mode', 'Finish', [
        ['tiles', 'Tiles'],
        ['flooring', 'Flooring'],
        ['plaster', 'Plaster'],
        ['paint', 'Paint'],
      ]),
      measure('area', 'Net finish area', 'm2'),
      ...(f.mode === 'plaster'
        ? [measure('thickness', 'Plaster thickness', 'm')]
        : f.mode === 'paint'
          ? [
              number('coats', 'Coats', undefined, '2'),
              number('coverage', 'Coverage per litre per coat', 'm²/L'),
              measure('container', 'Container capacity', 'l'),
            ]
          : [
              measure('length', 'Piece length'),
              measure('width', 'Piece width'),
              number('pack', 'Pieces per pack', undefined, '1'),
            ]),
      waste,
    ],
  },
  'concrete-mix': {
    calculate: concreteMix,
    fields: () => [
      measure('volume', 'Wet concrete volume', 'm3'),
      waste,
      number('dryFactor', 'Dry-volume factor', undefined, '1.54'),
      number('cement', 'Cement parts', undefined, '1'),
      number('sand', 'Sand parts', undefined, '1.5'),
      number('aggregate', 'Aggregate parts', undefined, '3'),
      number('density', 'Bulk cement density', 'kg/m³', '1440'),
      number('bag', 'Cement bag mass', 'kg', '50'),
    ],
  },
}

export function fieldUnit(field: Field, system: UnitSystem) {
  if (!('dimension' in field) || !field.dimension) return undefined
  if (field.type === 'rows' || system === 'metric' || field.base === 'l') return field.base
  return { length: field.base === 'mm' ? 'in' : 'ft', area: 'ft2', volume: 'ft3' }[field.dimension]
}

export function fieldInitial(field: Field, system: UnitSystem) {
  const initial = field.initial ?? ''
  const unit = fieldUnit(field, system)
  if (
    !initial ||
    !('base' in field) ||
    !field.base ||
    !field.dimension ||
    !unit ||
    unit === field.base
  )
    return initial
  return String(Number(convert(field.dimension, Number(initial), field.base, unit).toPrecision(12)))
}

export function currentFields(config: Config, stored: Fields, system: UnitSystem) {
  const choices = Object.fromEntries(
    config.fields({}, system).flatMap((field) => {
      if (field.type !== 'choice') return []
      const value = stored[field.key]
      return [
        [
          field.key,
          field.options.some(([option]) => option === value) ? value! : fieldInitial(field, system),
        ],
      ]
    }),
  )
  return config.fields({ ...stored, ...choices }, system)
}

const numeric = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i

export function runCalculator(slug: string, stored: Fields, system: UnitSystem): Outcome {
  const config = Object.hasOwn(FORMS, slug) ? FORMS[slug] : undefined
  if (!config) return { ok: false, errors: ['Calculator unavailable.'] }
  const input: Record<string, unknown> = {}
  const errors: string[] = []
  for (const field of currentFields(config, stored, system)) {
    const raw = (stored[field.key] ?? fieldInitial(field, system)).trim()
    const unit = stored[`${field.key}Unit`] ?? fieldUnit(field, system)
    if (raw === '' && field.optional) continue
    const parse = (value: string, convertUnit = true) => {
      if (!numeric.test(value)) return NaN
      const parsed = Number(value)
      return convertUnit && 'base' in field && field.base && field.dimension && unit
        ? convert(field.dimension, parsed, unit, field.base)
        : parsed
    }
    try {
      if (field.type === 'number') {
        input[field.key] = parse(raw)
      } else if (field.type === 'rows') {
        input[field.key] = raw
          .split(/\r?\n/)
          .filter((row) => row.trim())
          .map((row, i) => {
            const cells = row.split(',').map((cell) => cell.trim())
            if (cells.length !== field.columns!.length)
              errors.push(
                `${field.label}, line ${i + 1}: enter ${field.columns!.length} comma-separated values.`,
              )
            return Object.fromEntries(
              field.columns!.map((column, n) => [
                column,
                column === 'name' ? cells[n] : parse(cells[n] ?? '', column !== 'count'),
              ]),
            )
          })
      } else if (field.type === 'choice') {
        if (!field.options.some(([value]) => value === raw))
          errors.push(`${field.label}: select an available option.`)
        input[field.key] = field.numeric ? Number(raw) : raw
      } else {
        input[field.key] = raw
      }
    } catch {
      errors.push(`${field.label}: choose a supported unit.`)
    }
  }
  if (errors.length) return { ok: false, errors }
  // Scale equations take millimetres for both real and drawing dimensions.
  if (slug === 'scale-convert' && input.direction === 'real-to-drawing')
    input.length = Number(input.length) * 1000
  if (slug === 'scale-identify') input.real = Number(input.real) * 1000
  return config.calculate(input)
}
