import { z } from 'zod'
import { svg } from './svg'
import { calc, fail, fmt, int, nonneg, type Outcome, pct, pos, val } from './types'

type Pt = [number, number]

// ---------------------------------------------------------------- polygon
const orient = (a: Pt, b: Pt, c: Pt) => {
  const v = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  return Math.abs(v) < 1e-12 ? 0 : v > 0 ? 1 : -1
}
const onSeg = (a: Pt, b: Pt, p: Pt) =>
  Math.min(a[0], b[0]) <= p[0] + 1e-12 &&
  p[0] <= Math.max(a[0], b[0]) + 1e-12 &&
  Math.min(a[1], b[1]) <= p[1] + 1e-12 &&
  p[1] <= Math.max(a[1], b[1]) + 1e-12
/** True when two segments cross or touch. */
const segHit = (a: Pt, b: Pt, c: Pt, d: Pt) => {
  const o1 = orient(a, b, c),
    o2 = orient(a, b, d),
    o3 = orient(c, d, a),
    o4 = orient(c, d, b)
  if (o1 * o2 < 0 && o3 * o4 < 0) return true
  return (
    (o1 === 0 && onSeg(a, b, c)) ||
    (o2 === 0 && onSeg(a, b, d)) ||
    (o3 === 0 && onSeg(c, d, a)) ||
    (o4 === 0 && onSeg(c, d, b))
  )
}

export function selfIntersects(p: Pt[]) {
  const n = p.length
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue // neighbouring edges share an end point
      if (segHit(p[i]!, p[(i + 1) % n]!, p[j]!, p[(j + 1) % n]!)) return true
    }
  }
  return false
}

/** Shoelace area (always positive), perimeter and centroid. */
export function polygonArea(p: Pt[]) {
  let a2 = 0,
    cx = 0,
    cy = 0,
    per = 0
  const [originX, originY] = p[0] ?? [0, 0]
  for (let i = 0; i < p.length; i++) {
    const [ax, ay] = p[i]!,
      [bx, by] = p[(i + 1) % p.length]!
    const x1 = ax - originX,
      y1 = ay - originY
    const x2 = bx - originX,
      y2 = by - originY
    const cr = x1 * y2 - x2 * y1
    a2 += cr
    cx += (x1 + x2) * cr
    cy += (y1 + y2) * cr
    per += Math.hypot(x2 - x1, y2 - y1)
  }
  const area = Math.abs(a2) / 2
  return {
    area,
    perimeter: per,
    centroid:
      a2 === 0 ? ([0, 0] as Pt) : ([originX + cx / (3 * a2), originY + cy / (3 * a2)] as Pt),
    clockwise: a2 < 0,
  }
}

// ---------------------------------------------------------------- shapes
const L = (l: string) => pos(l).lte(1e9, `${l} is too large`)
const shapeSchema = z.discriminatedUnion(
  'shape',
  [
    z.object({ shape: z.literal('rectangle'), length: L('Length'), width: L('Width') }),
    z.object({ shape: z.literal('triangle'), base: L('Base'), height: L('Height') }),
    z.object({
      shape: z.literal('triangle-sides'),
      a: L('Side a'),
      b: L('Side b'),
      c: L('Side c'),
    }),
    z.object({ shape: z.literal('circle'), radius: L('Radius') }),
    z.object({
      shape: z.literal('trapezium'),
      a: L('Parallel side a'),
      b: L('Parallel side b'),
      height: L('Height'),
    }),
    z.object({
      shape: z.literal('polygon'),
      vertices: z
        .array(
          z.object({
            x: z.number({ error: 'Every vertex needs an X and a Y' }).min(-1e9).max(1e9),
            y: z.number({ error: 'Every vertex needs an X and a Y' }).min(-1e9).max(1e9),
          }),
        )
        .max(500, 'Too many vertices (500 maximum)'),
    }),
  ],
  { error: 'Choose a shape' },
)

function shapeDiagram(label: string, pts: Pt[] | null, circle: number | null, caption: string) {
  const r = circle ?? 0
  const xs = pts ? pts.map((p) => p[0]) : [-r, r]
  const ys = pts ? pts.map((p) => p[1]) : [-r, r]
  const b = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }
  return svg(
    b,
    label,
    (d) => {
      if (pts) d.poly(pts, { tone: 'accent', fill: 0.1 })
      else d.circle(0, 0, r, { tone: 'accent', fill: 0.1 })
      const cx = (b.x0 + b.x1) / 2,
        cy = (b.y0 + b.y1) / 2
      d.text(cx, cy, caption, { size: 13 })
    },
    420,
    260,
  )
}

export function shapeArea(input: unknown): Outcome {
  return calc(shapeSchema, input, (i) => {
    const vals = (
      area: number,
      extra: ReturnType<typeof val>[],
      steps: string[],
      diagram: string,
      warnings: string[] = [],
    ) => ({
      values: [val('Area', area, 'm²', 4), ...extra],
      steps,
      warnings,
      diagram,
      summary: `Area ${fmt(area, 3)} m²`,
    })
    switch (i.shape) {
      case 'rectangle': {
        const a = i.length * i.width
        return vals(
          a,
          [val('Perimeter', 2 * (i.length + i.width), 'm', 4)],
          [
            `Area = length × width = ${fmt(i.length, 4)} × ${fmt(i.width, 4)} = ${fmt(a, 4)} m².`,
            `Perimeter = 2 × (length + width) = ${fmt(2 * (i.length + i.width), 4)} m.`,
          ],
          shapeDiagram(
            'Rectangle',
            [
              [0, 0],
              [i.length, 0],
              [i.length, i.width],
              [0, i.width],
            ],
            null,
            `${fmt(a, 2)} m²`,
          ),
        )
      }
      case 'triangle': {
        const a = (i.base * i.height) / 2
        return vals(
          a,
          [],
          [
            `Area = ½ × base × height = 0.5 × ${fmt(i.base, 4)} × ${fmt(i.height, 4)} = ${fmt(a, 4)} m².`,
          ],
          shapeDiagram(
            'Triangle',
            [
              [0, 0],
              [i.base, 0],
              [i.base / 2, i.height],
            ],
            null,
            `${fmt(a, 2)} m²`,
          ),
        )
      }
      case 'triangle-sides': {
        const { a, b, c } = i
        if (a + b <= c || a + c <= b || b + c <= a)
          return fail(
            'These three sides cannot form a triangle: each side must be shorter than the other two added together.',
          )
        const s = (a + b + c) / 2
        const area = Math.sqrt(s * (s - a) * (s - b) * (s - c))
        const x = (b * b + c * c - a * a) / (2 * c)
        const y = Math.sqrt(Math.max(b * b - x * x, 0))
        return vals(
          area,
          [val('Perimeter', a + b + c, 'm', 4)],
          [
            `Semi-perimeter s = (a + b + c) ÷ 2 = ${fmt(s, 4)} m.`,
            `Heron: area = √(s(s−a)(s−b)(s−c)) = √(${fmt(s, 3)} × ${fmt(s - a, 3)} × ${fmt(s - b, 3)} × ${fmt(s - c, 3)}) = ${fmt(area, 4)} m².`,
          ],
          shapeDiagram(
            'Triangle from three sides',
            [
              [0, 0],
              [c, 0],
              [x, y],
            ],
            null,
            `${fmt(area, 2)} m²`,
          ),
        )
      }
      case 'circle': {
        const area = Math.PI * i.radius ** 2
        return vals(
          area,
          [
            val('Circumference', 2 * Math.PI * i.radius, 'm', 4),
            val('Diameter', 2 * i.radius, 'm', 4),
          ],
          [
            `Area = π × r² = π × ${fmt(i.radius, 4)}² = ${fmt(area, 4)} m².`,
            `Circumference = 2 × π × r = ${fmt(2 * Math.PI * i.radius, 4)} m.`,
          ],
          shapeDiagram('Circle', null, i.radius, `${fmt(area, 2)} m²`),
        )
      }
      case 'trapezium': {
        const area = ((i.a + i.b) / 2) * i.height
        const width = Math.max(i.a, i.b)
        const bottom = (width - i.a) / 2
        const top = (width - i.b) / 2
        return vals(
          area,
          [],
          [
            `Area = ½ × (a + b) × height = 0.5 × (${fmt(i.a, 4)} + ${fmt(i.b, 4)}) × ${fmt(i.height, 4)} = ${fmt(area, 4)} m².`,
          ],
          shapeDiagram(
            'Trapezium',
            [
              [bottom, i.height],
              [bottom + i.a, i.height],
              [top + i.b, 0],
              [top, 0],
            ],
            null,
            `${fmt(area, 2)} m²`,
          ),
        )
      }
      case 'polygon': {
        let pts: Pt[] = i.vertices.map((v) => [v.x, v.y])
        const f = pts[0]!,
          l = pts[pts.length - 1]!
        if (pts.length > 1 && f[0] === l[0] && f[1] === l[1]) pts = pts.slice(0, -1)
        if (pts.length < 3) return fail('A polygon needs at least 3 different vertices.')
        if (new Set(pts.map(([x, y]) => `${x},${y}`)).size !== pts.length)
          return fail('Use each polygon vertex once, except to close the outline.')
        if (selfIntersects(pts))
          return fail(
            'The outline crosses itself, so its area is ambiguous. Reorder the vertices so they follow the boundary once around.',
          )
        const r = polygonArea(pts)
        if (r.area < 1e-9)
          return fail('The vertices are in a straight line, so there is no enclosed area.')
        return vals(
          r.area,
          [
            val('Perimeter', r.perimeter, 'm', 4),
            val('Centroid X', r.centroid[0], 'm', 4),
            val('Centroid Y', r.centroid[1], 'm', 4),
            val('Vertices', pts.length),
          ],
          [
            `Shoelace: area = ½ |Σ (xᵢ·yᵢ₊₁ − xᵢ₊₁·yᵢ)| over ${pts.length} vertices = ${fmt(r.area, 4)} m².`,
            `Perimeter = sum of edge lengths = ${fmt(r.perimeter, 4)} m.`,
            `Vertices are ${r.clockwise ? 'clockwise' : 'anticlockwise'}; the result is the same either way.`,
          ],
          shapeDiagram(
            'Polygon',
            pts.map(([x, y]) => [x, -y] as Pt),
            null,
            `${fmt(r.area, 2)} m²`,
          ),
        )
      }
    }
  })
}

// ---------------------------------------------------------------- room
const roomSchema = z.object({
  length: L('Room length'),
  width: L('Room width'),
  height: L('Room height'),
  openings: z
    .array(
      z.object({
        width: L('Opening width'),
        height: L('Opening height'),
        count: int('Opening count', 1, 1000),
      }),
    )
    .max(100, 'Too many openings')
    .default([]),
  paintCeiling: z.enum(['yes', 'no']).default('no'),
})

export function roomArea(input: unknown): Outcome {
  return calc(roomSchema, input, (i) => {
    const floor = i.length * i.width
    const per = 2 * (i.length + i.width)
    const gross = per * i.height
    const open = i.openings.reduce((s, o) => s + o.width * o.height * o.count, 0)
    if (open >= gross)
      return fail(
        `The openings (${fmt(open, 2)} m²) are as large as the walls (${fmt(gross, 2)} m²). Check the sizes.`,
      )
    const net = gross - open
    const paint = net + (i.paintCeiling === 'yes' ? floor : 0)
    return {
      values: [
        val('Floor area', floor, 'm²', 3),
        val('Perimeter', per, 'm', 3),
        val('Gross wall area', gross, 'm²', 3),
        val('Openings deducted', open, 'm²', 3),
        val('Net wall area', net, 'm²', 3),
        val('Paintable area', paint, 'm²', 3),
      ],
      steps: [
        `Floor = length × width = ${fmt(i.length, 3)} × ${fmt(i.width, 3)} = ${fmt(floor, 3)} m².`,
        `Gross walls = perimeter × height = ${fmt(per, 3)} × ${fmt(i.height, 3)} = ${fmt(gross, 3)} m².`,
        `Openings = Σ width × height × count = ${fmt(open, 3)} m² (${i.openings.length} row${i.openings.length === 1 ? '' : 's'}).`,
        `Net walls = gross − openings = ${fmt(net, 3)} m².`,
        i.paintCeiling === 'yes'
          ? `Paintable = net walls + ceiling (same as floor) = ${fmt(paint, 3)} m².`
          : `Paintable = net walls = ${fmt(paint, 3)} m² (ceiling not included).`,
      ],
      warnings: [
        'Openings are deducted in full. Skirting, reveals, cornices and returns are not included.',
      ],
      summary: `Floor ${fmt(floor, 2)} m², net wall ${fmt(net, 2)} m², paintable ${fmt(paint, 2)} m²`,
    }
  })
}

// ---------------------------------------------------------------- built-up
const builtSchema = z.object({
  carpet: pos('Carpet area'),
  walls: nonneg('Wall area'),
  balcony: nonneg('Balcony area').default(0),
  balconyInBuiltUp: z.enum(['yes', 'no']).default('no'),
  loading: pct('Loading', 300),
})

export function builtUpArea(input: unknown): Outcome {
  return calc(builtSchema, input, (i) => {
    const balc = i.balconyInBuiltUp === 'yes' ? i.balcony : 0
    const built = i.carpet + i.walls + balc
    const loadArea = (built * i.loading) / 100
    const sup = built + loadArea
    return {
      values: [
        val('Carpet area', i.carpet, 'm²', 3),
        val('Built-up area', built, 'm²', 3),
        val('Common-area loading', loadArea, 'm²', 3),
        val('Super built-up area', sup, 'm²', 3),
        val('Carpet as share of super built-up', (i.carpet / sup) * 100, '%', 1),
      ],
      steps: [
        `Built-up = carpet + wall area${i.balconyInBuiltUp === 'yes' ? ' + balcony' : ''} = ${fmt(i.carpet, 3)} + ${fmt(i.walls, 3)}${i.balconyInBuiltUp === 'yes' ? ` + ${fmt(i.balcony, 3)}` : ''} = ${fmt(built, 3)} m².`,
        `Loading = built-up × ${fmt(i.loading, 2)}% = ${fmt(loadArea, 3)} m² (the share of lobbies, stairs, lifts and other common areas assigned to this unit).`,
        `Super built-up = built-up + loading = ${fmt(sup, 3)} m².`,
      ],
      warnings: [
        'This planning estimate treats carpet as net usable internal floor area, built-up as carpet plus your wall area and optional balcony, and super built-up as built-up plus the allocated share of common areas. Definitions vary by jurisdiction and contract.',
        "For apartments covered by India's Real Estate (Regulation and Development) Act, 2016, section 2(k) counts internal partition walls and excludes external walls, service shafts, private balconies or verandahs, and private open terraces. Confirm which definition applies to your project.",
      ],
      summary: `Carpet ${fmt(i.carpet, 2)} m², built-up ${fmt(built, 2)} m², super built-up ${fmt(sup, 2)} m²`,
    }
  })
}

const carpetSchema = z.object({
  internal: pos('Internal floor area'),
  exclusions: nonneg('Non-usable internal area'),
})

export function carpetArea(input: unknown): Outcome {
  return calc(carpetSchema, input, ({ internal, exclusions }) => {
    if (exclusions > internal) return fail('Non-usable area cannot exceed the internal floor area.')
    const net = internal - exclusions
    return {
      values: [val('Carpet area', net, 'm²', 3)],
      steps: [
        `Carpet area = internal floor area − non-usable internal area = ${fmt(internal, 3)} − ${fmt(exclusions, 3)} = ${fmt(net, 3)} m².`,
      ],
      warnings: [
        'This planning definition uses the floor area measured inside the enclosing walls, with partitions, service shafts and other non-usable space deducted. Exclude outdoor areas from the starting area. Definitions vary by jurisdiction and contract.',
      ],
      summary: `Carpet area ${fmt(net, 3)} m²`,
    }
  })
}

// ---------------------------------------------------------------- volume
const volSchema = z.discriminatedUnion(
  'mode',
  [
    z.object({ mode: z.literal('prism'), baseArea: L('Base area'), height: L('Height') }),
    z.object({
      mode: z.literal('excavation'),
      length: L('Length'),
      width: L('Width'),
      depth: L('Depth'),
      bulking: pct('Bulking', 200),
    }),
    z.object({
      mode: z.literal('concrete'),
      length: L('Length'),
      width: L('Width'),
      depth: L('Thickness'),
      count: int('Number of elements', 1, 100000).default(1),
      wastage: pct('Wastage', 100),
    }),
  ],
  { error: 'Choose what to calculate' },
)

export function volumeCalc(input: unknown): Outcome {
  return calc(volSchema, input, (i) => {
    if (i.mode === 'prism') {
      const v = i.baseArea * i.height
      return {
        values: [
          val('Volume', v, 'm³', 4),
          val('Volume (litres)', v * 1000, 'L', 1),
          val('Volume (ft³)', v * 35.3146667, 'ft³', 3),
        ],
        steps: [
          `Volume = base area × height = ${fmt(i.baseArea, 4)} × ${fmt(i.height, 4)} = ${fmt(v, 4)} m³.`,
        ],
        warnings: [],
        summary: `Prism volume ${fmt(v, 3)} m³`,
      }
    }
    if (i.mode === 'excavation') {
      const v = i.length * i.width * i.depth
      const b = v * (1 + i.bulking / 100)
      return {
        values: [
          val('In-situ volume', v, 'm³', 3),
          val('Loose (bulked) volume', b, 'm³', 3),
          val('Increase from bulking', b - v, 'm³', 3),
        ],
        steps: [
          `In-situ = L × W × D = ${fmt(i.length, 3)} × ${fmt(i.width, 3)} × ${fmt(i.depth, 3)} = ${fmt(v, 3)} m³.`,
          `Loose = in-situ × (1 + ${fmt(i.bulking, 2)}%) = ${fmt(b, 3)} m³.`,
        ],
        warnings: [
          'Bulking is the volume increase of soil once dug. The percentage depends on the soil and is your input; use a figure from your geotechnical or site information. Sloping or benched sides are not modelled.',
        ],
        summary: `Excavation ${fmt(v, 2)} m³ in place, ${fmt(b, 2)} m³ loose`,
      }
    }
    const net = i.length * i.width * i.depth * i.count
    const order = net * (1 + i.wastage / 100)
    return {
      values: [
        val('Net volume', net, 'm³', 3),
        val('Volume to order', order, 'm³', 3),
        val('Wastage allowance', order - net, 'm³', 3),
      ],
      steps: [
        `Net = L × W × thickness × count = ${fmt(i.length, 3)} × ${fmt(i.width, 3)} × ${fmt(i.depth, 3)} × ${i.count} = ${fmt(net, 3)} m³.`,
        `To order = net × (1 + ${fmt(i.wastage, 2)}%) = ${fmt(order, 3)} m³.`,
      ],
      warnings: ['Wastage is your allowance; reinforcement displacement is not deducted.'],
      summary: `Concrete ${fmt(net, 2)} m³ net, ${fmt(order, 2)} m³ to order`,
    }
  })
}
