import { z } from 'zod'
import { COMMON_SCALES, resolveScale } from './scale'
import { svg } from './svg'
import { calc, fail, fmt, nonneg, type Outcome, pos, val, wholeUp } from './types'

export const ISO_SHEETS = {
  A0: [841, 1189],
  A1: [594, 841],
  A2: [420, 594],
  A3: [297, 420],
  A4: [210, 297],
  A5: [148, 210],
} as const

const sheetSchema = z.object({
  sheet: z.enum(['A0', 'A1', 'A2', 'A3', 'A4', 'A5']),
  orientation: z.enum(['portrait', 'landscape']),
  top: nonneg('Top margin'),
  right: nonneg('Right margin'),
  bottom: nonneg('Bottom margin'),
  left: nonneg('Left margin'),
  drawingWidth: pos('Real drawing width').optional(),
  drawingHeight: pos('Real drawing height').optional(),
  scale: z.enum(['fit', 'custom', ...COMMON_SCALES.map(String)]).default('fit'),
  customScale: pos('Custom scale').max(1e6).optional(),
})

export function sheetSize(input: unknown): Outcome {
  return calc(sheetSchema, input, (i) => {
    const [short, long] = ISO_SHEETS[i.sheet]
    const [width, height] = i.orientation === 'portrait' ? [short, long] : [long, short]
    const printableWidth = width - i.left - i.right
    const printableHeight = height - i.top - i.bottom
    if (printableWidth <= 0 || printableHeight <= 0)
      return fail('The margins must leave a positive printable width and height.')
    if (Boolean(i.drawingWidth) !== Boolean(i.drawingHeight))
      return fail('Enter both real drawing dimensions to calculate drawing size and fit.')
    const format = (w: number, h: number) => `${fmt(w, 3)} × ${fmt(h, 3)} mm`
    const values = [
      val('Sheet size', format(width, height)),
      val('Printable size', format(printableWidth, printableHeight)),
      val('Printable area', printableWidth * printableHeight, 'mm²'),
    ]
    const steps = [
      `Printable width = ${width} − ${i.left} − ${i.right} = ${fmt(printableWidth, 3)} mm.`,
      `Printable height = ${height} − ${i.top} − ${i.bottom} = ${fmt(printableHeight, 3)} mm. Area = printable width × height.`,
    ]
    const warnings = [
      'ISO 216 specifies international trimmed paper sizes. The printable area here uses your margins. Printer hardware and drivers can require different margins.',
    ]
    let plotted: [number, number] | undefined
    if (i.drawingWidth && i.drawingHeight) {
      const fit = Math.max(i.drawingWidth / printableWidth, i.drawingHeight / printableHeight)
      if (!Number.isFinite(fit) || fit === 0)
        return fail('The drawing dimensions are outside the supported range.')
      const common = COMMON_SCALES.find((n) => n >= fit)
      const denominator = i.scale === 'fit' ? fit : resolveScale(i.scale, i.customScale)
      if (typeof denominator === 'string') return fail(denominator)
      const plotWidth = i.drawingWidth / denominator
      const plotHeight = i.drawingHeight / denominator
      if (!Number.isFinite(plotWidth) || !Number.isFinite(plotHeight))
        return fail('The drawing size is outside the supported range.')
      values.push(
        val('Largest exact fit', `1:${fmt(fit, 8)}`),
        val(
          'Largest common scale that fits',
          common === undefined ? 'Use a custom denominator' : `1:${common}`,
        ),
        val('Plotted drawing size', format(plotWidth, plotHeight)),
      )
      steps.push(
        'Fit denominator = larger of real width ÷ printable width and real height ÷ printable height. Plotted dimensions = real dimensions ÷ selected denominator.',
      )
      if (plotWidth > printableWidth * (1 + 1e-12) || plotHeight > printableHeight * (1 + 1e-12)) {
        warnings.push('The selected scale exceeds the printable area in this orientation.')
      } else {
        plotted = [plotWidth, plotHeight]
      }
    }
    const diagram = svg(
      { x0: 0, y0: 0, x1: width, y1: height },
      `${i.sheet} sheet and printable area`,
      (d) => {
        d.rect(0, 0, width, height)
        d.rect(i.left, i.top, printableWidth, printableHeight, { tone: 'accent', dash: true })
        if (plotted) d.rect(i.left, i.top, ...plotted, { tone: 'accent', fill: 0.1 })
        d.text(width / 2, height / 2, `Printable ${format(printableWidth, printableHeight)}`)
      },
      430,
      255,
    )
    return {
      values,
      steps,
      warnings,
      summary: `${i.sheet} ${i.orientation}, printable ${format(printableWidth, printableHeight)}`,
      diagram,
    }
  })
}

const printSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('pixels'),
    width: pos('Print width'),
    height: pos('Print height'),
    dpi: pos('Print resolution').max(100000),
  }),
  z.object({
    mode: z.literal('resize'),
    width: pos('Original width'),
    height: pos('Original height'),
    targetWidth: pos('Target width'),
    targetHeight: pos('Target height'),
  }),
])

export function printResolution(input: unknown): Outcome {
  return calc(printSchema, input, (i) => {
    if (i.mode === 'pixels') {
      const width = wholeUp((i.width / 25.4) * i.dpi)
      const height = wholeUp((i.height / 25.4) * i.dpi)
      return {
        values: [val('Image width', width, 'px', 0), val('Image height', height, 'px', 0)],
        steps: [
          `Pixels = print millimetres ÷ 25.4 millimetres per inch × ${fmt(i.dpi)} pixels per inch. Round up to a whole pixel for each dimension.`,
        ],
        warnings: [],
        summary: `${fmt(width, 0)} × ${fmt(height, 0)} px at ${fmt(i.dpi)} DPI`,
      }
    }
    const x = i.targetWidth / i.width
    const y = i.targetHeight / i.height
    const fit = Math.min(x, y)
    return {
      values: [
        val('Width resize', x * 100, '%'),
        val('Height resize', y * 100, '%'),
        val('Uniform fit resize', fit * 100, '%'),
        val('Fitted width', i.width * fit, 'mm'),
        val('Fitted height', i.height * fit, 'mm'),
      ],
      steps: [
        'Resize percentage = target size ÷ original size × 100, on each axis.',
        'Use the smaller ratio on both axes to fit inside the target without distorting the drawing.',
      ],
      warnings:
        Math.abs(x - y) > Math.max(x, y) * 1e-9
          ? [
              'The target and original have different aspect ratios. A uniform fit leaves unused space on one axis.',
            ]
          : [],
      summary: `Uniform fit at ${fmt(fit * 100, 3)}%`,
    }
  })
}
