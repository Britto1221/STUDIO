import { z } from 'zod'
import { calc, fail, fmt, int, nonneg, type Outcome, pct, pos, val, wholeDown } from './types'

const siteSchema = z.object({
  site: pos('Site area'),
  footprint: nonneg('Building footprint'),
  floors: nonneg('Total floor area'),
  landscape: nonneg('Landscape area'),
  other: nonneg('Other allocated outdoor area'),
  maxCoverage: pct('Maximum coverage').optional(),
  maxFar: nonneg('Maximum FAR / FSI').optional(),
  minOpen: pct('Minimum open space').optional(),
  minLandscape: pct('Minimum landscape area').optional(),
})

export function siteCoverage(input: unknown): Outcome {
  return calc(siteSchema, input, (i) => {
    const used = i.footprint + i.landscape + i.other
    if (used - i.site > i.site * 1e-12)
      return fail('The footprint, landscaping and other outdoor allocation exceed the site area.')
    const open = Math.max(0, i.site - i.footprint)
    const coverage = (100 * i.footprint) / i.site
    const openPct = (100 * open) / i.site
    const landscapePct = (100 * i.landscape) / i.site
    const far = i.floors / i.site
    const warnings = [
      'Open space is site area outside the building footprint. Landscape and other allocated outdoor area are separate parts of that space. Comparisons use the limits and area definitions you enter.',
    ]
    if (i.maxCoverage !== undefined && coverage > i.maxCoverage)
      warnings.push('Coverage exceeds your maximum.')
    if (i.maxFar !== undefined && far > i.maxFar) warnings.push('FAR / FSI exceeds your maximum.')
    if (i.minOpen !== undefined && openPct < i.minOpen)
      warnings.push('Open space is below your minimum.')
    if (i.minLandscape !== undefined && landscapePct < i.minLandscape)
      warnings.push('Landscape area is below your minimum.')
    return {
      values: [
        val('Ground coverage', coverage, '%'),
        val('FAR / FSI', far),
        val('Open space', open, 'm²'),
        val('Open space percentage', openPct, '%'),
        val('Landscape area', i.landscape, 'm²'),
        val('Landscape share', landscapePct, '%'),
        val('Site area utilisation', Math.min(100, (100 * used) / i.site), '%'),
        val('Unallocated site area', Math.max(0, i.site - used), 'm²'),
        ...(i.maxFar === undefined
          ? []
          : [val('Floor area at entered FAR limit', i.maxFar * i.site, 'm²')]),
        ...(i.minLandscape === undefined
          ? []
          : [val('Landscape area at entered minimum', (i.minLandscape * i.site) / 100, 'm²')]),
      ],
      steps: [
        `Coverage = footprint ÷ site × 100 = ${fmt(coverage, 2)}%. FAR / FSI = total counted floor area ÷ site = ${fmt(far, 3)}.`,
        `Open space = site − footprint = ${fmt(open, 2)} m². Divide open space or landscape area by site area and multiply by 100 to get its percentage.`,
        'Utilisation = (footprint + landscape + other outdoor allocation) ÷ site area × 100. Unallocated area is site area minus those three allocations.',
      ],
      warnings,
      summary: `${fmt(coverage, 2)}% ground coverage, ${fmt(far, 3)} FAR / FSI, ${fmt(openPct, 2)}% open space`,
    }
  })
}

const parkingSchema = z.object({
  spaces: int('Parking spaces', 0, 1e7),
  length: pos('Bay length'),
  width: pos('Bay width'),
  circulation: pct('Circulation allowance', 500),
  available: nonneg('Available parking area').optional(),
})

export function parking(input: unknown): Outcome {
  return calc(parkingSchema, input, (i) => {
    const bay = i.length * i.width
    const net = i.spaces * bay
    const total = net * (1 + i.circulation / 100)
    const perSpace = bay * (1 + i.circulation / 100)
    return {
      values: [
        val('Bay area', bay, 'm²'),
        val('Net bay area', net, 'm²'),
        val('Circulation area', total - net, 'm²'),
        val('Gross area per space', perSpace, 'm²'),
        val('Estimated parking area', total, 'm²'),
        ...(i.available === undefined
          ? []
          : [val('Spaces by available area', wholeDown(i.available / perSpace))]),
      ],
      steps: [
        `Bay area = length × width = ${fmt(bay, 2)} m². Net bay area = ${i.spaces} × ${fmt(bay, 2)} = ${fmt(net, 2)} m².`,
        `Gross area = net area × (1 + ${fmt(i.circulation)}%) = ${fmt(total, 2)} m². Capacity by area divides available area by gross area per space and rounds down.`,
      ],
      warnings: [
        'Preliminary area allowance. Verify swept paths, access routes, accessible spaces and the actual layout for the project.',
      ],
      summary: `${i.spaces} spaces require about ${fmt(total, 2)} m²`,
    }
  })
}

const occupancySchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('occupancy'),
    area: nonneg('Usable floor area'),
    perPerson: pos('Area per person'),
    people: int('Target occupants', 0, 1e7).optional(),
  }),
  z.object({
    mode: z.literal('programme'),
    rows: z
      .array(
        z.object({
          name: z.string().trim().min(1, 'Enter a use for each row').max(80),
          count: int('Quantity', 1, 1e6),
          area: nonneg('Area per space'),
        }),
      )
      .min(1, 'Add at least one use.')
      .max(100),
  }),
])

export function occupancy(input: unknown): Outcome {
  return calc(occupancySchema, input, (i) => {
    if (i.mode === 'occupancy') {
      const estimated = i.area / i.perPerson
      const capacity = wholeDown(estimated)
      return {
        values: [
          val('Calculated occupant load', estimated, 'people'),
          val('Estimated whole-person capacity', capacity, 'people'),
          ...(i.people === undefined
            ? []
            : [val('Area required for target', i.people * i.perPerson, 'm²')]),
        ],
        steps: [
          `Occupant load = usable floor area ÷ area per person = ${fmt(i.area)} ÷ ${fmt(i.perPerson)} = ${fmt(estimated)}. Round down for whole-person planning capacity.`,
          'Target area = number of people × your chosen area per person.',
        ],
        warnings: [
          'Capacity is based on your planning factor. Code occupant-load rounding, occupancy classifications and egress checks depend on the applicable jurisdiction and standard.',
        ],
        summary: `Estimated planning capacity ${fmt(capacity, 0)} people`,
      }
    }
    const areas = i.rows.map((row) => row.count * row.area)
    const total = areas.reduce((sum, item) => sum + item, 0)
    if (total === 0)
      return fail('Enter a positive area for at least one use to calculate percentage shares.')
    return {
      values: [
        val('Total area required', total, 'm²'),
        ...i.rows.flatMap((row, n) => [
          val(row.name, areas[n]!, 'm²'),
          val(`${row.name} share`, (100 * areas[n]!) / total, '%'),
        ]),
      ],
      steps: [
        'Area for each use = quantity × area per space. Add these areas to get the total requirement.',
        'Percentage distribution for each use = its area ÷ total area × 100.',
      ],
      warnings: [],
      summary: `Total programme area ${fmt(total, 2)} m²`,
    }
  })
}
