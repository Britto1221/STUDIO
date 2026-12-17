import { z } from 'zod'
import { svg } from './svg'
import { calc, fail, fmt, nonneg, type Outcome, pos, val } from './types'

const layouts = {
  straight: { flights: 1, description: 'One straight flight' },
  'dog-legged': {
    flights: 2,
    description: 'Two parallel flights, with a 180° turn at one landing',
  },
  'l-shaped': { flights: 2, description: 'Two flights, with a 90° turn at one landing' },
  'u-shaped': {
    flights: 3,
    description: 'Three flights, with two 90° turns in the same direction',
  },
} as const

const stairSchema = z.object({
  rise: pos('Floor-to-floor height'),
  desiredRiser: pos('Desired riser height'),
  tread: pos('Tread depth'),
  width: pos('Stair width'),
  layout: z.enum(['straight', 'dog-legged', 'l-shaped', 'u-shaped']),
  landingLength: pos('Landing length').optional(),
  landingWidth: pos('Landing width').optional(),
})

export function staircase(input: unknown): Outcome {
  return calc(stairSchema, input, (i) => {
    const layout = layouts[i.layout]
    const risers = Math.round(i.rise / i.desiredRiser)
    if (risers < layout.flights * 2 || risers > 200) {
      return fail(
        'Choose a riser height that gives at least two risers per flight and at most 200 total.',
      )
    }
    if (layout.flights > 1 && (!i.landingLength || !i.landingWidth)) {
      return fail('Enter both intermediate landing dimensions for a turning stair.')
    }
    const landing = layout.flights > 1 ? i.landingLength! : 0
    const adjusted = i.rise / risers
    const counts = Array.from(
      { length: layout.flights },
      (_, n) => Math.floor(risers / layout.flights) + Number(n < risers % layout.flights),
    )
    const treads = risers - layout.flights
    const run = treads * i.tread
    const totalRun = run + landing * (layout.flights - 1)
    const pitch = (Math.atan2(adjusted, i.tread) * 180) / Math.PI
    const mm = (v: number) => `${fmt(v, 2)} mm`
    const diagram = svg(
      { x0: 0, x1: totalRun, y0: 0, y1: i.rise },
      `Unfolded staircase section. ${risers} risers, ${mm(adjusted)} each. Tread depth ${mm(i.tread)}. Total rise ${mm(i.rise)}.`,
      (d) => {
        let x = 0
        let y = i.rise
        counts.forEach((count, index) => {
          for (let step = 0; step < count; step++) {
            d.line([x, y], [x, y - adjusted], { tone: 'accent' })
            y -= adjusted
            if (step < count - 1) {
              d.line([x, y], [x + i.tread, y], { tone: 'accent' })
              x += i.tread
            }
          }
          if (index < counts.length - 1) {
            d.line([x, y], [x + landing, y], { tone: 'clay' })
            x += landing
          }
        })
        d.line([0, i.rise], [totalRun, i.rise], { tone: 'faint', dash: true })
        d.text(totalRun / 2, i.rise * 1.055, `Unfolded run ${mm(totalRun)}`)
        d.text(totalRun, -i.rise * 0.04, `Rise ${mm(i.rise)}`, { anchor: 'end' })
      },
      560,
      270,
      38,
    )
    return {
      values: [
        val('Number of risers', risers),
        val('Adjusted riser height', adjusted, 'mm', 2),
        val('Number of treads', treads),
        val('Tread depth', i.tread, 'mm', 2),
        val('Horizontal flight run', run, 'mm', 2),
        val('Unfolded run including landings', totalRun, 'mm', 2),
        val('Pitch angle', pitch, '°', 2),
        val('Clear stair width', i.width, 'mm'),
        val(
          'Flight arrangement',
          `${layout.description}. Risers per flight: ${counts.join(' + ')}.`,
        ),
        ...(i.landingWidth && layout.flights > 1
          ? [val('Intermediate landing', `${mm(landing)} long × ${mm(i.landingWidth)} wide`)]
          : []),
      ],
      steps: [
        `Risers = floor-to-floor height ÷ target riser height, rounded to the nearest whole riser = ${risers}.`,
        `Adjusted rise per riser = ${mm(i.rise)} ÷ ${risers} = ${mm(adjusted)}.`,
        `Treads = ${risers} risers − ${layout.flights} flight ends at a floor or a landing = ${treads}. Flight run = ${treads} × ${mm(i.tread)} = ${mm(run)}.`,
        `Unfolded run adds ${layout.flights - 1} intermediate landing lengths. Pitch = arctan(riser ÷ tread) = ${fmt(pitch, 2)}°.`,
      ],
      warnings: [
        'Preliminary sizing only. The unfolded section follows the walking path and does not show plan footprint, clearances or headroom. Construction dimensions require project-specific verification and approval.',
      ],
      summary: `${risers} risers at ${mm(adjusted)}; ${treads} treads; ${layout.flights} flight${layout.flights === 1 ? '' : 's'}`,
      diagram,
    }
  })
}

const rampSchema = z.object({
  rise: nonneg('Level difference'),
  gradientMode: z.enum(['ratio', 'percent']),
  gradient: pos('Gradient'),
  available: nonneg('Available horizontal length'),
  width: pos('Ramp width'),
})

export function ramp(input: unknown): Outcome {
  return calc(rampSchema, input, (i) => {
    const gradient = i.gradientMode === 'ratio' ? 1 / i.gradient : i.gradient / 100
    const run = i.rise / gradient
    const slope = Math.hypot(run, i.rise)
    const denominator = 1 / gradient
    if (
      !Number.isFinite(100 * gradient) ||
      !Number.isFinite(slope) ||
      !Number.isFinite(denominator)
    ) {
      return fail('The gradient or resulting ramp length is outside the supported range.')
    }
    const ratio = i.rise === 0 ? 'Level' : `1:${fmt(denominator, 3)}`
    const metres = (v: number) => `${fmt(v, 3)} m`
    const scale = Math.max(run, i.rise, 0.01)
    const diagram =
      i.rise === 0
        ? undefined
        : svg(
            { x0: 0, x1: run, y0: 0, y1: i.rise },
            `Ramp section, rise ${metres(i.rise)}, run ${metres(run)}, sloping length ${metres(slope)}`,
            (d) => {
              d.poly(
                [
                  [0, i.rise],
                  [run, 0],
                  [run, i.rise],
                ],
                { tone: 'accent', fill: 0.09 },
              )
              d.line([0, i.rise], [run, i.rise], { tone: 'faint', dash: true })
              d.text(run / 2, i.rise + 0.025 * scale, `Run ${metres(run)}`)
              d.text(run / 2, -0.018 * scale, `Rise ${metres(i.rise)} · Slope ${metres(slope)}`)
            },
            560,
            260,
            44,
          )
    const delta = i.available - run
    return {
      values: [
        val('Horizontal run', run, 'm', 3),
        val('Sloping length', slope, 'm', 3),
        val('Gradient percentage', i.rise === 0 ? 0 : gradient * 100, '%', 3),
        val('Slope ratio', ratio),
        val('Ramp width', i.width, 'm', 3),
        val(
          delta < 0 ? 'Horizontal length shortfall' : 'Horizontal length remaining',
          Math.abs(delta),
          'm',
          3,
        ),
      ],
      steps: [
        `Gradient as rise ÷ run = ${i.gradientMode === 'ratio' ? `1 ÷ ${i.gradient}` : `${i.gradient} ÷ 100`} = ${fmt(gradient, 6)}.`,
        `Required horizontal run = level difference ÷ gradient = ${metres(run)}.`,
        `Sloping length = √(run² + rise²) = ${metres(slope)}. Compare run with ${metres(i.available)} available.`,
      ],
      warnings: [
        'Preliminary single-slope geometry. Allow separately for landings and verify applicable accessibility and building requirements before design approval.',
      ],
      summary: `${metres(run)} run, ${metres(slope)} slope length (${ratio})`,
      diagram,
    }
  })
}
