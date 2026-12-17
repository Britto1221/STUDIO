import { z } from 'zod'
import { calc, fail, fmt, type Outcome, pos, val } from './types'

/** Common architectural/site scales 1:1 to 1:2500, as denominators. */
export const COMMON_SCALES = [
  1, 2, 5, 10, 20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 350, 400, 500, 750, 1000, 1250, 1500,
  2000, 2500,
]

const scaleFields = {
  scale: z
    .string()
    .refine(
      (s) => s === 'custom' || (Number(s) > 0 && Number(s) <= 1e6),
      'Choose a scale no greater than 1:1,000,000',
    ),
  customScale: z
    .number({ error: 'Custom scale must be a number' })
    .gt(0, 'Custom scale must be greater than zero')
    .lte(1e6, 'Custom scale is too large')
    .optional(),
}

/** Resolve "100" or "custom" + customScale to a denominator, or a message. */
export function resolveScale(scale: string, custom?: number): number | string {
  if (scale !== 'custom') return Number(scale)
  return custom === undefined ? 'Enter a custom scale (the number after 1:)' : custom
}

const len = (label: string) => pos(label).lte(1e8, `${label} is too large`)
const S = (d: number) => `1:${fmt(d, 4)}`

export function scaleConvert(input: unknown): Outcome {
  const schema = z.object({
    direction: z.enum(['real-to-drawing', 'drawing-to-real']),
    length: len('Length'),
    ...scaleFields,
  })
  return calc(schema, input, (i) => {
    const d = resolveScale(i.scale, i.customScale)
    if (typeof d === 'string') return fail(d)
    const toDrawing = i.direction === 'real-to-drawing'
    const out = toDrawing ? i.length / d : i.length * d
    const label = toDrawing ? 'Drawing length' : 'Real length'
    return {
      values: [
        val(label, out, 'mm', 3),
        val(`${label} (cm)`, out / 10, 'cm', 4),
        val(`${label} (m)`, out / 1000, 'm', 5),
        val(`${label} (in)`, out / 25.4, 'in', 4),
      ],
      steps: toDrawing
        ? [
            `Drawing length = real length ÷ scale denominator.`,
            `${fmt(i.length)} mm ÷ ${fmt(d, 4)} = ${fmt(out, 4)} mm on the drawing at ${S(d)}.`,
          ]
        : [
            `Real length = drawing length × scale denominator.`,
            `${fmt(i.length)} mm × ${fmt(d, 4)} = ${fmt(out, 4)} mm in reality at ${S(d)}.`,
          ],
      warnings: [],
      summary: toDrawing
        ? `${fmt(i.length)} mm real = ${fmt(out, 2)} mm drawn at ${S(d)}`
        : `${fmt(i.length)} mm drawn at ${S(d)} = ${fmt(out, 2)} mm real`,
    }
  })
}

export function scaleChange(input: unknown): Outcome {
  const schema = z.object({
    length: len('Length').default(1),
    fromScale: scaleFields.scale,
    fromCustom: scaleFields.customScale,
    toScale: scaleFields.scale,
    toCustom: scaleFields.customScale,
  })
  return calc(schema, input, (i) => {
    const a = resolveScale(i.fromScale, i.fromCustom)
    const b = resolveScale(i.toScale, i.toCustom)
    if (typeof a === 'string') return fail(`Current scale: ${a}`)
    if (typeof b === 'string') return fail(`New scale: ${b}`)
    const f = a / b
    const real = i.length * a
    return {
      values: [
        val('Scale factor', f, undefined, 5),
        val('Resize to', f * 100, '%', 3),
        val('New drawing length', i.length * f, 'mm', 3),
        val('Real length', real, 'mm', 2),
      ],
      steps: [
        `Scale factor = current denominator ÷ new denominator = ${fmt(a, 4)} ÷ ${fmt(b, 4)} = ${fmt(f, 5)}.`,
        `Scale the whole drawing by ${fmt(f * 100, 3)}% (print or plot "scale to" this percentage, or scale by ${fmt(f, 5)} in CAD).`,
        `A ${fmt(i.length)} mm line at ${S(a)} stands for ${fmt(real, 2)} mm, so at ${S(b)} it measures ${fmt(i.length * f, 3)} mm.`,
      ],
      warnings: a === b ? ['The current and new scales are the same.'] : [],
      summary: `${S(a)} to ${S(b)}: factor ${fmt(f, 4)} (${fmt(f * 100, 2)}%)`,
    }
  })
}

export function scaleIdentify(input: unknown): Outcome {
  const schema = z.object({ real: len('Real length'), drawn: len('Measured drawing length') })
  return calc(schema, input, (i) => {
    const ratio = i.real / i.drawn
    const nearest = COMMON_SCALES.reduce((best, s) =>
      Math.abs(Math.log(s / ratio)) < Math.abs(Math.log(best / ratio)) ? s : best,
    )
    const dev = (ratio / nearest - 1) * 100
    const warnings: string[] = []
    if (Math.abs(dev) > 2)
      warnings.push(
        `The exact ratio is ${fmt(Math.abs(dev), 1)}% away from ${S(nearest)}. The dimension may be mis-measured, the drawing may have been printed at a reduced size, or it uses a non-standard scale.`,
      )
    return {
      values: [
        val('Nearest common scale', S(nearest)),
        val('Exact ratio', `1:${fmt(ratio, 2)}`),
        val('Difference from nearest', dev, '%', 2),
      ],
      steps: [
        `Scale denominator = real length ÷ drawing length = ${fmt(i.real)} ÷ ${fmt(i.drawn)} = ${fmt(ratio, 4)}.`,
        `The common scale closest to ${fmt(ratio, 2)} (compared on a ratio basis) is ${S(nearest)}.`,
      ],
      warnings,
      summary: `Drawn at about ${S(ratio)}, nearest common scale ${S(nearest)}`,
    }
  })
}

export function cadUnits(input: unknown): Outcome {
  const unit = z.enum(['mm', 'm'], { error: 'Choose mm or m' })
  const schema = z.object({
    drawingUnit: unit,
    targetUnit: unit,
    textHeight: pos('Text height on paper').lte(1000).default(2.5),
    ...scaleFields,
  })
  return calc(schema, input, (i) => {
    const n = resolveScale(i.scale, i.customScale)
    if (typeof n === 'string') return fail(n)
    const mmPer = { mm: 1, m: 1000 }
    const unitFactor = mmPer[i.drawingUnit] / mmPer[i.targetUnit]
    const paperMmPerUnit = mmPer[i.drawingUnit] // 1 drawing unit is this many real mm; at full-size model
    const xp = paperMmPerUnit / n
    const textModel = (i.textHeight * n) / mmPer[i.drawingUnit]
    const u = i.drawingUnit
    return {
      values: [
        val('Unit scale factor', unitFactor, undefined, 6),
        val('Scale a 1:' + fmt(n, 4) + ' drawing up to full size', n, undefined, 4),
        val('Viewport zoom (XP)', xp, undefined, 6),
        val('Text height in model', textModel, u, 4),
        val('1 plotted mm equals', n / mmPer[u], u, 6),
      ],
      steps: [
        `Unit scale factor (${u} to ${i.targetUnit}) = ${mmPer[u]} mm ÷ ${mmPer[i.targetUnit]} mm = ${fmt(unitFactor, 6)}. Scale the geometry by this when moving a drawing between ${u} and ${i.targetUnit} units.`,
        `Draw model space at full size (1 unit = 1 ${u}). A drawing already reduced to 1:${fmt(n, 4)} needs scaling by ${fmt(n, 4)} to be full size.`,
        `Viewport zoom = paper mm per drawing unit ÷ scale denominator = ${fmt(mmPer[u], 4)} ÷ ${fmt(n, 4)} = ${fmt(xp, 6)}.`,
        `Text that is ${fmt(i.textHeight, 3)} mm high on paper must be ${fmt(i.textHeight, 3)} × ${fmt(n, 4)} ÷ ${mmPer[u]} = ${fmt(textModel, 4)} ${u} high in model space.`,
      ],
      warnings: [
        'The XP and plotted-length results assume a millimetre paper-space layout plotted at 1:1.',
      ],
      summary: `${u} to ${i.targetUnit}: ×${fmt(unitFactor, 6)}; at 1:${fmt(n, 4)} viewport zoom ${fmt(xp, 6)}`,
    }
  })
}
