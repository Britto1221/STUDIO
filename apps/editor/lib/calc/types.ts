import { z } from 'zod'

export type Value = { label: string; value: number | string; unit?: string; precision?: number }
export type CalcResult = {
  values: Value[]
  steps: string[]
  warnings: string[]
  summary: string
  /** Inline SVG markup built only from numbers and fixed text. */
  diagram?: string
}
export type Outcome =
  | { ok: true; result: CalcResult }
  | { ok: false; errors: string[]; fieldErrors?: Record<string, string> }

const MAX = 1e9

export const fmt = (n: number, dp = 2) =>
  Number.isFinite(n)
    ? n !== 0 && Math.abs(n) < 0.5 * 10 ** -dp
      ? n.toExponential(dp)
      : n.toLocaleString('en-GB', { maximumFractionDigits: dp, minimumFractionDigits: 0 })
    : 'n/a'

// Keep arithmetic noise at an exact whole-unit boundary from adding or losing a unit.
function snapWhole(n: number) {
  const whole = Math.round(n)
  return Math.abs(n - whole) <= Math.min(1e-7, Math.abs(n) * Number.EPSILON * 4) ? whole : n
}

export const wholeUp = (n: number) => Math.ceil(snapWhole(n))
export const wholeDown = (n: number) => Math.floor(snapWhole(n))

/** Number schemas with friendly messages. */
export const pos = (label: string) =>
  z
    .number({ error: `${label} must be a number` })
    .gt(0, `${label} must be greater than zero`)
    .lte(MAX, `${label} is too large`)
export const nonneg = (label: string) =>
  z
    .number({ error: `${label} must be a number` })
    .gte(0, `${label} cannot be negative`)
    .lte(MAX, `${label} is too large`)
export const pct = (label: string, max = 100) =>
  z
    .number({ error: `${label} must be a number` })
    .gte(0, `${label} cannot be negative`)
    .lte(max, `${label} cannot exceed ${max}%`)
export const int = (label: string, min = 1, max = 100000) =>
  z
    .number({ error: `${label} must be a number` })
    .int(`${label} must be a whole number`)
    .gte(min, `${label} must be at least ${min}`)
    .lte(max, `${label} is too large`)

export const fail = (error: string) => ({ error })

/** Validate input with Zod, run the calculation, and never return NaN or Infinity. */
export function calc<S extends z.ZodType>(
  schema: S,
  input: unknown,
  fn: (i: z.output<S>) => CalcResult | { error: string },
): Outcome {
  const parsed = schema.safeParse(input ?? {})
  if (!parsed.success) {
    const errors = [...new Set(parsed.error.issues.map((i) => i.message))]
    const fieldErrors = Object.fromEntries(
      parsed.error.issues.flatMap((issue) =>
        typeof issue.path[0] === 'string' ? [[issue.path[0], issue.message]] : [],
      ),
    )
    return { ok: false, errors, fieldErrors }
  }
  const r = fn(parsed.data)
  if ('error' in r) return { ok: false, errors: [r.error] }
  for (const v of r.values) {
    if (typeof v.value === 'number' && !Number.isFinite(v.value))
      return {
        ok: false,
        errors: ['The result is outside the range this calculator can represent.'],
      }
  }
  return { ok: true, result: r }
}

export const val = (
  label: string,
  value: number | string,
  unit?: string,
  precision?: number,
): Value => ({ label, value, unit, precision })
