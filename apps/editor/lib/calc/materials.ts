import { z } from 'zod'
import { calc, fmt, int, nonneg, type Outcome, pct, pos, val, wholeUp } from './types'

const estimate =
  'Preliminary material estimate. Confirm layout, working losses and supplier quantities with your quantity surveyor before ordering.'
const waste = pct('Waste allowance')
const allowance = (percent: number) => 1 + percent / 100

const masonrySchema = z.object({
  kind: z.enum(['brick', 'block']),
  area: nonneg('Net wall face area'),
  length: pos('Unit length'),
  height: pos('Unit height'),
  depth: pos('Unit depth'),
  joint: nonneg('Mortar joint thickness'),
  layers: int('Identical leaves', 1, 10),
  waste,
})

export function masonry(input: unknown): Outcome {
  return calc(masonrySchema, input, (i) => {
    const moduleArea = (i.length + i.joint) * (i.height + i.joint)
    const units = (i.area * i.layers) / moduleArea
    const order = wholeUp(units * allowance(i.waste))
    const mortar = Math.max(0, i.area * i.depth * i.layers - units * i.length * i.height * i.depth)
    const kind = i.kind === 'brick' ? 'bricks' : 'blocks'
    return {
      values: [
        val('Estimated laid units', units, kind),
        val('Whole units to order', order, kind, 0),
        val('Wet mortar', mortar, 'm³', 4),
        val('Wet mortar with waste', mortar * allowance(i.waste), 'm³', 4),
      ],
      steps: [
        'Module area = (unit length + joint) × (unit height + joint). Laid unit estimate = net face area × identical leaves ÷ module area.',
        `Order = laid units × (1 + ${fmt(i.waste)}% waste), rounded up to ${fmt(order, 0)} ${kind}.`,
        'Wet mortar = gross wall volume minus estimated volume of the laid units. Apply the same waste allowance to that difference.',
      ],
      warnings: [
        estimate,
        'Use wall area after deductions for openings. Mortar assumes solid units and full joints across the leaf depth. Hollow cores and special bonds need a separate takeoff.',
      ],
      summary: `${fmt(order, 0)} ${kind}; ${fmt(mortar * allowance(i.waste), 4)} m³ wet mortar with waste`,
    }
  })
}

const piecesSchema = z.object({
  area: nonneg('Net finish area'),
  length: pos('Piece length'),
  width: pos('Piece width'),
  pack: int('Pieces per pack', 1, 10000),
  waste,
})
const finishesSchema = z.discriminatedUnion('mode', [
  piecesSchema.extend({ mode: z.literal('tiles') }),
  piecesSchema.extend({ mode: z.literal('flooring') }),
  z.object({
    mode: z.literal('plaster'),
    area: nonneg('Net plaster area'),
    thickness: pos('Plaster thickness'),
    waste,
  }),
  z.object({
    mode: z.literal('paint'),
    area: nonneg('Net paint area'),
    coats: int('Coats', 1, 100),
    coverage: pos('Coverage per litre'),
    container: pos('Container size'),
    waste,
  }),
])

export function finishes(input: unknown): Outcome {
  return calc(finishesSchema, input, (i) => {
    if (i.mode === 'tiles' || i.mode === 'flooring') {
      const effective = i.area * allowance(i.waste)
      const pieces = wholeUp(effective / (i.length * i.width))
      const packs = wholeUp(pieces / i.pack)
      return {
        values: [
          val('Area with waste', effective, 'm²'),
          val('Pieces to order', pieces, 'pieces', 0),
          val('Whole packs', packs, 'packs', 0),
        ],
        steps: [
          `Area with waste = net area × (1 + ${fmt(i.waste)}%) = ${fmt(effective)} m². Pieces = that area ÷ piece area, rounded up.`,
          `Whole packs = pieces ÷ ${i.pack} pieces per pack, rounded up.`,
        ],
        warnings: [
          estimate,
          'This area method assumes reusable offcuts. Verify cutting patterns and layout before ordering.',
        ],
        summary: `${fmt(pieces, 0)} pieces (${fmt(packs, 0)} packs) for ${fmt(effective)} m²`,
      }
    }
    if (i.mode === 'plaster') {
      const wet = i.area * i.thickness
      const total = wet * allowance(i.waste)
      return {
        values: [
          val('Wet plaster volume', wet, 'm³', 4),
          val('Wet plaster with waste', total, 'm³', 4),
        ],
        steps: [
          `Wet volume = net area × thickness = ${fmt(wet, 4)} m³. To allow for waste, multiply by (1 + ${fmt(i.waste)}%) = ${fmt(total, 4)} m³.`,
        ],
        warnings: [estimate],
        summary: `${fmt(total, 4)} m³ wet plaster with waste`,
      }
    }
    const litres = (i.area * i.coats) / i.coverage
    const total = litres * allowance(i.waste)
    const containers = wholeUp(total / i.container)
    return {
      values: [
        val('Net paint', litres, 'L'),
        val('Paint with waste', total, 'L'),
        val('Whole containers', containers, 'containers', 0),
      ],
      steps: [
        `Paint litres = net area × ${i.coats} coats ÷ coverage per litre = ${fmt(litres)} L. Apply the ${fmt(i.waste)}% allowance.`,
        `Containers = litres with waste ÷ ${fmt(i.container)} L per container, rounded up.`,
      ],
      warnings: [estimate, "Use the supplier's coverage for the actual surface and finish."],
      summary: `${fmt(total)} L with waste (${fmt(containers, 0)} containers)`,
    }
  })
}

const concreteSchema = z.object({
  volume: nonneg('Wet concrete volume'),
  waste,
  dryFactor: pos('Dry-volume factor'),
  cement: pos('Cement parts'),
  sand: pos('Sand parts'),
  aggregate: pos('Aggregate parts'),
  density: pos('Bulk cement density'),
  bag: pos('Cement bag mass'),
})

export function concreteMix(input: unknown): Outcome {
  return calc(concreteSchema, input, (i) => {
    const wet = i.volume * allowance(i.waste)
    const dry = wet * i.dryFactor
    const parts = i.cement + i.sand + i.aggregate
    const cementVolume = dry * (i.cement / parts)
    const mass = cementVolume * i.density
    const bags = wholeUp(mass / i.bag)
    const sand = dry * (i.sand / parts)
    const aggregate = dry * (i.aggregate / parts)
    return {
      values: [
        val('Wet concrete with waste', wet, 'm³', 4),
        val('Dry component volume', dry, 'm³', 4),
        val('Cement volume', cementVolume, 'm³', 4),
        val('Cement mass', mass, 'kg'),
        val('Whole cement bags', bags, 'bags', 0),
        val('Sand volume', sand, 'm³', 4),
        val('Aggregate volume', aggregate, 'm³', 4),
      ],
      steps: [
        `Wet volume with waste = net volume × (1 + ${fmt(i.waste)}%). Dry volume = wet volume with waste × ${fmt(i.dryFactor, 4)}.`,
        'Split dry volume by the entered mix ratio. Each material gets dry volume × its parts ÷ total parts.',
        `Cement mass = cement volume × ${fmt(i.density)} kg/m³. Whole bags = cement mass ÷ ${fmt(i.bag)} kg per bag, rounded up.`,
      ],
      warnings: [
        estimate,
        'The nominal volumetric proportions are user assumptions. Structural concrete needs a verified mix design accounting for strength, moisture, yield and water demand.',
      ],
      summary: `${fmt(wet, 3)} m³ wet concrete, ${fmt(bags, 0)} cement bags, ${fmt(sand, 3)} m³ sand, ${fmt(aggregate, 3)} m³ aggregate`,
    }
  })
}
