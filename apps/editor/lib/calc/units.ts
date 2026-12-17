import { z } from 'zod'
import { calc, fmt, type Outcome, val } from './types'

/** Factors to the base unit of each dimension: mm, m2, m3. */
export const lengthUnits: Record<string, number> = {
  mm: 1,
  cm: 10,
  m: 1000,
  km: 1e6,
  in: 25.4,
  ft: 304.8,
  yd: 914.4,
}
export const areaUnits: Record<string, number> = {
  mm2: 1e-6,
  cm2: 1e-4,
  m2: 1,
  ft2: 0.09290304,
  acre: 4046.8564224,
  ha: 10000,
}
export const volumeUnits: Record<string, number> = { m3: 1, ft3: 0.028316846592, l: 0.001 }

export type Dim = 'length' | 'area' | 'volume'
export const DIMS: Record<Dim, { units: Record<string, number>; base: string }> = {
  length: { units: lengthUnits, base: 'mm' },
  area: { units: areaUnits, base: 'm2' },
  volume: { units: volumeUnits, base: 'm3' },
}

export const UNIT_LABEL: Record<string, string> = {
  mm: 'mm',
  cm: 'cm',
  m: 'm',
  km: 'km',
  in: 'in',
  ft: 'ft',
  yd: 'yd',
  mm2: 'mm²',
  cm2: 'cm²',
  m2: 'm²',
  ft2: 'ft²',
  acre: 'acre',
  ha: 'hectare',
  m3: 'm³',
  ft3: 'ft³',
  l: 'litre',
}

export function convert(dim: Dim, value: number, from: string, to: string) {
  const t = DIMS[dim].units
  if (!Object.hasOwn(t, from) || !Object.hasOwn(t, to))
    throw new Error(`Unknown ${dim} unit: ${from} / ${to}`)
  return (value * t[from]!) / t[to]!
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)

/** Parse 5'-7 1/2", 5' 7", 5ft 7in, 7 1/2", 5.5' ... to millimetres, or null. */
export function parseFeetInches(input: string): number | null {
  let s = input
    .trim()
    .toLowerCase()
    .replace(/[′’]/g, "'")
    .replace(/[″”]/g, '"')
    .replace(/(feet|foot|ft)\b\.?/g, "'")
    .replace(/(inches|inch|in)\b\.?/g, '"')
    .replace(/\s+/g, ' ')
  if (!s) return null
  let sign = 1
  if (s.startsWith('-')) {
    sign = -1
    s = s.slice(1).trim()
  }
  const m = s.match(
    /^(?:(\d+(?:\.\d+)?) ?')?[\s-]*(?:(?:(\d+(?:\.\d+)?)(?:[\s-]+(\d+) ?\/ ?(\d+))?|(\d+) ?\/ ?(\d+)) ?("?))?$/,
  )
  if (!m || (m[1] === undefined && m[2] === undefined && m[5] === undefined)) return null
  if (m[1] === undefined && m[7] !== '"') return null
  const [, ft, inWhole, n1, d1, n2, d2] = m
  const den = Number(d1 ?? d2 ?? 1)
  if (den === 0) return null
  const frac = n1 !== undefined ? Number(n1) / den : n2 !== undefined ? Number(n2) / den : 0
  const inches = Number(inWhole ?? 0) + frac
  const millimetres = sign * (Number(ft ?? 0) * 304.8 + inches * 25.4)
  return Number.isFinite(millimetres) ? millimetres : null
}

/** Millimetres to feet-and-inches with fractional inches to the nearest 1/denom (default 1/16). */
export function formatFeetInches(mm: number, denom = 16): string {
  const neg = mm < 0
  const units = Math.round((Math.abs(mm) / 25.4) * denom)
  const feet = Math.floor(units / (12 * denom))
  const rem = units - feet * 12 * denom
  const whole = Math.floor(rem / denom)
  let n = rem % denom
  let d = denom
  if (n) {
    const g = gcd(n, d)
    n /= g
    d /= g
  }
  const frac = n ? `${n}/${d}` : ''
  const inchPart = [whole || (!frac ? '0' : ''), frac].filter((x) => x !== '').join(' ')
  const out = feet ? `${feet}'-${inchPart}"` : `${inchPart}"`
  return (neg && units ? '-' : '') + out
}

const lengthSchema = z.object({
  from: z.enum([...Object.keys(lengthUnits), 'ftin'], { error: 'Choose a unit' }),
  value: z
    .number({ error: 'Enter a number' })
    .min(-1e9, 'Value is too large')
    .max(1e9, 'Value is too large')
    .optional(),
  ftin: z.string().max(40).optional(),
  fraction: z
    .number()
    .int()
    .refine((n) => [2, 4, 8, 16, 32, 64].includes(n), 'Fraction must be 2, 4, 8, 16, 32 or 64')
    .default(16),
})

export function lengthConvert(input: unknown): Outcome {
  return calc(lengthSchema, input, (i) => {
    let mm: number
    let source: string
    if (i.from === 'ftin') {
      const p = parseFeetInches(i.ftin ?? '')
      if (p === null)
        return { error: `Could not read the feet-and-inches value. Try 5'-7 1/2" or 5 ft 7 in.` }
      mm = p
      source = `${i.ftin!.trim()} = ${fmt(mm, 3)} mm`
    } else {
      if (i.value === undefined) return { error: 'Enter a number' }
      mm = i.value * lengthUnits[i.from]!
      source = `${fmt(i.value, 6)} ${i.from} × ${lengthUnits[i.from]!} mm per ${i.from} = ${fmt(mm, 3)} mm`
    }
    if (Math.abs(mm) > Number.MAX_SAFE_INTEGER * (25.4 / i.fraction)) {
      return { error: 'This value is too large to express accurately in fractional inches.' }
    }
    const ft = formatFeetInches(mm, i.fraction)
    return {
      values: [
        ...(['mm', 'cm', 'm', 'km', 'in', 'ft', 'yd'] as const).map((u) =>
          val(u, mm / lengthUnits[u]!, u, 4),
        ),
        val('Feet and inches', ft),
      ],
      steps: [
        `To millimetres: ${source}.`,
        `Each unit = mm ÷ its mm factor (1 in = 25.4 mm, 1 ft = 304.8 mm, 1 yd = 914.4 mm).`,
        `Feet and inches rounded to the nearest 1/${i.fraction} in.`,
      ],
      warnings: [],
      summary: `${fmt(mm, 2)} mm = ${fmt(mm / 1000, 4)} m = ${ft}`,
    }
  })
}

const unitSchema = (dim: Dim) =>
  z.object({
    value: z
      .number({ error: 'Enter a number' })
      .min(-1e12, 'Value is too large')
      .max(1e12, 'Value is too large'),
    from: z.enum(Object.keys(DIMS[dim].units), { error: 'Choose a unit' }),
  })

function unitCalc(dim: Dim, input: unknown, outUnits: string[]): Outcome {
  return calc(unitSchema(dim), input, (i) => {
    const base = i.value * DIMS[dim].units[i.from]!
    const baseLabel = UNIT_LABEL[DIMS[dim].base]
    return {
      values: outUnits.map((u) =>
        val(UNIT_LABEL[u] ?? u, base / DIMS[dim].units[u]!, UNIT_LABEL[u], 4),
      ),
      steps: [
        `To ${baseLabel}: ${fmt(i.value, 6)} ${UNIT_LABEL[i.from]} × ${DIMS[dim].units[i.from]!} = ${fmt(base, 6)} ${baseLabel}.`,
        `Each result = ${baseLabel} value ÷ the unit's ${baseLabel} factor.`,
      ],
      warnings: [],
      summary: `${fmt(i.value, 4)} ${UNIT_LABEL[i.from]} = ${fmt(base, 4)} ${baseLabel}`,
    }
  })
}

export const areaConvert = (input: unknown) =>
  unitCalc('area', input, ['mm2', 'cm2', 'm2', 'ft2', 'acre', 'ha'])

const KG_PER_LB = 0.45359237
const L_PER_GAL = 3.785411784
const MM2_PER_IN2 = 25.4 * 25.4

/** Convert a numeric metric calculator output to its labelled imperial equivalent alongside SI. */
export function formatImperialOutput(
  value: number,
  unit: string | undefined,
  formatNum: (n: number) => string,
  metricText: string,
): string | null {
  if (!unit) return null
  if (unit === 'mm') {
    const primary = value >= 304.8 ? formatFeetInches(value) : `${formatNum(value / 25.4)} in`
    return `${primary} (${metricText})`
  }
  if (unit === 'cm') return `${formatNum(value / 2.54)} in (${metricText})`
  if (unit === 'm')
    return `${formatNum(value / 0.3048)} ft · ${formatFeetInches(value * 1000)} (${metricText})`
  if (unit === 'mm²') return `${formatNum(value / MM2_PER_IN2)} in² (${metricText})`
  if (unit === 'm²') return `${formatNum(value / areaUnits.ft2!)} ft² (${metricText})`
  if (unit === 'm³') return `${formatNum(value / volumeUnits.ft3!)} ft³ (${metricText})`
  if (unit === 'L') return `${formatNum(value / L_PER_GAL)} gal (${metricText})`
  if (unit === 'kg') return `${formatNum(value / KG_PER_LB)} lb (${metricText})`
  return null
}
export const volumeConvert = (input: unknown) => unitCalc('volume', input, ['m3', 'ft3', 'l'])
