import { ImportedMeshNode } from '@pascal-app/core'
import {
  AGENT_OPERATIONS,
  type AgentOperation,
  addWallOpening,
  authorScene,
  authorSceneChecks,
  unknownMaterialPresetRefusal,
} from '@pascal-app/core/agent-operations'
import {
  AGENT_TOOL_CONTRACTS,
  authorSceneColumn,
  authorSceneOpening,
  authorScenePayload,
  BATCHABLE_TOOLS,
  verifySceneModelResult,
} from '@pascal-app/core/agent-tools'
import {
  captureRegistryVersions,
  effectIds,
  isEmptyScenePatch,
  openDetachedScene,
  type SceneSnapshot,
} from '@pascal-app/core/runtime'
import { z } from 'zod'
import { compileForm, forms } from './studio-forms'
import { architecturalPlanSchema } from './studio-plan'
import { reading, reconcile } from './studio-readings'

export const READ_ONLY_TOOLS = new Set([
  'plan_architecture',
  'verify_scene',
  'get_node',
  'get_walls',
  'get_level_summary',
  'get_site',
  'search_materials',
  'answer',
])

export const allowed = [
  'author_scene',
  'add_door',
  'add_window',
  'create_room',
  'add_planting',
  'add_hedge',
  'run_batch',
  'get_site',
  'set_ground_level',
  ...BATCHABLE_TOOLS.filter(
    (name) => !['add_object', 'delete_node', 'place_design', 'place_in_room'].includes(name),
  ),
]
export const contracts = AGENT_TOOL_CONTRACTS.filter((tool) => allowed.includes(tool.name))
export const stage = z.strictObject({
  tool: z.string(),
  input: z.record(z.string(), z.unknown()),
  message: z.string().max(3000),
  more: z.boolean(),
  readings: z.array(reading).max(36).optional(),
})
export type Stage = z.infer<typeof stage>

// Linear runs extend author_scene's explicit lists. Every instance remains a native editable element.
const row = z.object({
  count: z.number().int().min(2).max(100),
  step: z.number().positive(),
  opening: authorSceneOpening,
})
const grid = z.object({
  count: z.number().int().min(2).max(100),
  step: z.tuple([z.number(), z.number()]),
  repeat: z
    .object({ rows: z.number().int().min(2).max(100), offset: z.tuple([z.number(), z.number()]) })
    .optional(),
  column: authorSceneColumn,
})
const level = authorScenePayload.shape.levels.element
const wall = level.shape.walls.unwrap().element
const xy = z.tuple([z.number(), z.number()])
const envelope = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,30}$/),
  outline: z
    .array(xy)
    .min(3)
    .max(96)
    .describe('Unclosed plan vertices, in order around the perimeter'),
  pivot: xy,
  startLevel: z.number().int().nonnegative(),
  floors: z
    .array(
      z.object({
        offset: xy,
        rotationDegrees: z.number(),
        openings: z
          .array(z.object({ edge: z.number().int().nonnegative(), opening: authorSceneOpening }))
          .optional(),
        scale: z.tuple([z.number().positive(), z.number().positive()]),
        height: z.number().positive(),
        finish: z.string().optional(),
        interiorFinish: z.string().optional(),
        slabThickness: z.number().positive().max(1.5).optional(),
        slabOverhang: z.number().min(0).max(4).optional(),
        slabFinish: z.string().optional(),
        railingEdges: z.array(z.number().int().nonnegative()).optional(),
        railingHeight: z.number().positive().max(2.4).optional(),
        railingColor: z.string().optional(),
      }),
    )
    .min(1)
    .max(40),
  thickness: z.number().positive(),
  glazedEdges: z.array(z.number().int().nonnegative()).optional(),
  curtainSpacing: z.number().positive().max(10).optional(),
  curtainFrameColor: z.string().optional(),
  slabs: z.boolean().optional(),
  parapetHeight: z.number().positive().max(3).optional(),
  parapetFinish: z.string().optional(),
})
const screen = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,30}$/),
  start: xy,
  end: xy,
  count: z.number().int().min(2).max(128),
  angleDegrees: z.number().describe('Relative to outward normal on right of baseline'),
  depth: z.number().positive(),
  thickness: z.number().positive(),
  height: z.number().positive(),
  finish: z.string(),
})
const balcony = z.object({
  name: z.string().max(80).optional(),
  polygon: z.array(xy).min(3).max(64),
  thickness: z.number().positive().max(1.5).optional(),
  top: z.number().optional(),
  finish: z.string().optional(),
  railingEdges: z.array(z.number().int().nonnegative()).optional(),
  skipRailingEdges: z.array(z.number().int().nonnegative()).optional(),
  railingHeight: z.number().positive().max(2.4).optional(),
  railingColor: z.string().optional(),
})
const canopy = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,30}$/),
  start: xy,
  end: xy,
  depth: z.number().positive().max(8),
  elevation: z.number().positive().max(40),
  clearance: z.number().min(0).max(1).optional(),
  thickness: z.number().positive().max(0.8).optional(),
  louverCount: z.number().int().min(2).max(64).optional(),
  louverThickness: z.number().positive().max(0.25).optional(),
  finish: z.string().optional(),
})
const planter = z.object({
  name: z.string().max(80).optional(),
  polygon: z.array(xy).min(3).max(24),
  height: z.number().positive().max(1.8).optional(),
  finish: z.string().optional(),
})
const bayHood = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,30}$/),
  start: xy,
  end: xy,
  elevation: z.number().positive().max(40),
  depth: z.number().positive().max(2.5).optional(),
  thickness: z.number().positive().max(0.4).optional(),
  clearance: z.number().min(0).max(0.5).optional(),
  finish: z.string().optional(),
})
export const payloadSchema = authorScenePayload.extend({
  envelopes: z.array(envelope).optional(),
  levels: z
    .array(
      level.extend({
        finScreens: z.array(screen).optional(),
        balconies: z.array(balcony).optional(),
        canopies: z.array(canopy).optional(),
        planters: z.array(planter).optional(),
        bayHoods: z.array(bayHood).optional(),
        columnRows: z.array(grid).optional(),
        columnArcs: z
          .array(
            z.object({
              center: z.tuple([z.number(), z.number()]),
              count: z.number().int().min(2).max(100),
              stepDegrees: z.number().min(-180).max(180),
              column: authorSceneColumn,
            }),
          )
          .optional(),
        walls: z.array(wall.extend({ openingRows: z.array(row).optional() })).optional(),
      }),
    )
    .min(1)
    .max(40),
})
function signedPlanArea(poly: [number, number][]) {
  let area = 0
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i]!
    const [bx, bz] = poly[(i + 1) % poly.length]!
    area += ax * bz - bx * az
  }
  return area / 2
}

function outsetPlanPolygon(poly: [number, number][], dist: number): [number, number][] {
  if (!dist) return poly.map(([x, z]) => [x, z])
  const n = poly.length
  const ccw = signedPlanArea(poly) >= 0 ? 1 : -1
  return poly.map(([x, z], i) => {
    const prev = poly[(i - 1 + n) % n]!
    const next = poly[(i + 1) % n]!
    const e1x = x - prev[0]
    const e1z = z - prev[1]
    const l1 = Math.hypot(e1x, e1z) || 1
    const e2x = next[0] - x
    const e2z = next[1] - z
    const l2 = Math.hypot(e2x, e2z) || 1
    const n1x = (ccw * e1z) / l1
    const n1z = (-ccw * e1x) / l1
    const n2x = (ccw * e2z) / l2
    const n2z = (-ccw * e2x) / l2
    let mx = n1x + n2x
    let mz = n1z + n2z
    const ml = Math.hypot(mx, mz) || 1
    mx /= ml
    mz /= ml
    const dot = Math.max(0.35, mx * n1x + mz * n1z)
    const offset = dist / dot
    return [x + mx * offset, z + mz * offset]
  })
}

function railingsForPolygon(
  poly: [number, number][],
  edges: number[],
  height = 1.1,
  color?: string,
) {
  const n = poly.length
  return edges
    .filter((i) => i >= 0 && i < n)
    .map((i) => ({
      start: poly[i]!,
      end: poly[(i + 1) % n]!,
      height,
      ...(color ? { color } : {}),
    }))
}

function insetSkippedBalconyEdges(
  poly: [number, number][],
  skipEdges: Set<number>,
  clearance: number,
): [number, number][] {
  if (!skipEdges.size || !clearance) return poly
  const ccw = signedPlanArea(poly) >= 0 ? 1 : -1
  const out = poly.map(([x, z]): [number, number] => [x, z])
  const n = poly.length
  for (const edge of skipEdges) {
    if (edge < 0 || edge >= n) continue
    const a = poly[edge]!
    const b = poly[(edge + 1) % n]!
    const dx = b[0] - a[0]
    const dz = b[1] - a[1]
    const len = Math.hypot(dx, dz) || 1
    // Inward normal moves the wall-abutting edge just clear of the wall outer face.
    const inX = (-ccw * dz) / len
    const inZ = (ccw * dx) / len
    out[edge] = [out[edge]![0] + inX * clearance, out[edge]![1] + inZ * clearance]
    out[(edge + 1) % n] = [
      out[(edge + 1) % n]![0] + inX * clearance,
      out[(edge + 1) % n]![1] + inZ * clearance,
    ]
  }
  return out
}

export function formatStageError(
  tool: string,
  error: unknown,
): { summary: string; detail: string } {
  const raw = error instanceof Error ? error.message : String(error)
  try {
    const issues = JSON.parse(raw)
    if (Array.isArray(issues) && issues.length > 0) {
      const summaries = issues.slice(0, 3).map((issue: Record<string, unknown>) => {
        const code = String(issue.code ?? '')
        const path = Array.isArray(issue.path) && issue.path.length ? issue.path.join('.') : ''
        if (code === 'unrecognized_keys' && Array.isArray(issue.keys)) {
          return `unsupported field${issue.keys.length > 1 ? 's' : ''}: ${issue.keys.join(', ')}`
        }
        if (path) return `${path}: ${String(issue.message ?? 'invalid value')}`
        return String(issue.message ?? 'invalid input')
      })
      const toolHint =
        tool === 'add_tree'
          ? ' Expects { trees: [{ at: [x, z], form, heightM }] }.'
          : tool === 'paint'
            ? ' Expects { targets: [nodeId], role, material }.'
            : ''
      return {
        summary: `${tool} rejected (${summaries.join('; ')}).${toolHint}`,
        detail: `${tool}: ${raw.slice(0, 1800)}`,
      }
    }
  } catch {
    // Plain non-JSON error message
  }
  const clean = raw.replace(/^Error:\s*/i, '').trim()
  const firstSentence = clean.split(/(?<=[.!])\s+/)[0] ?? clean
  return {
    summary: firstSentence.slice(0, 220),
    detail: `${tool}: ${clean.slice(0, 1800)}`,
  }
}

export function expand(input: unknown) {
  const data = payloadSchema.parse(input)
  let budget = 1500
  for (const shape of data.envelopes ?? []) {
    const n = shape.outline.length
    budget -= n * shape.floors.length
    if (budget < 0 || shape.glazedEdges?.some((i) => i >= n))
      throw Error('Invalid envelope size or edge')
    let lastPolygon: [number, number][] | undefined
    let lastHeight = 3
    let lastFinish: string | undefined
    for (const [index, spec] of shape.floors.entries()) {
      const floor = data.levels[shape.startLevel + index]
      if (!floor) throw Error('Envelope exceeds declared levels')
      const a = (spec.rotationDegrees * Math.PI) / 180
      const polygon = shape.outline.map(([x, y]): [number, number] => {
        const u = (x - shape.pivot[0]) * spec.scale[0],
          v = (y - shape.pivot[1]) * spec.scale[1]
        return [
          shape.pivot[0] + spec.offset[0] + u * Math.cos(a) - v * Math.sin(a),
          shape.pivot[1] + spec.offset[1] + u * Math.sin(a) + v * Math.cos(a),
        ]
      })
      if (
        spec.openings?.some((o) => o.edge >= n || shape.glazedEdges?.includes(o.edge)) ||
        spec.railingEdges?.some((i) => i >= n)
      )
        throw Error('Choose an existing solid edge for envelope openings or railings')
      floor.walls ??= []
      for (const [i, start] of polygon.entries()) {
        const end = polygon[(i + 1) % n]!
        if (Math.hypot(end[0] - start[0], end[1] - start[1]) <= shape.thickness)
          throw Error('Envelope edge shorter than wall thickness')
        const isCurtain = shape.glazedEdges?.includes(i)
        floor.walls.push(
          wall.parse({
            id: shape.id + '_' + index + '_' + i,
            start,
            end,
            height: spec.height,
            thickness: shape.thickness,
            ...(isCurtain
              ? {
                  curtain: {
                    spacing: shape.curtainSpacing ?? 1.35,
                    ...(shape.curtainFrameColor ? { frameColor: shape.curtainFrameColor } : {}),
                  },
                }
              : spec.interiorFinish
                ? { colorOutside: spec.finish, colorInside: spec.interiorFinish }
                : { color: spec.finish }),
            openings: spec.openings?.filter((o) => o.edge === i).map((o) => o.opening),
          }),
        )
      }
      const hasRooms = Boolean(floor.rooms?.length)
      if (!hasRooms && (shape.slabs || spec.slabThickness || spec.railingEdges?.length)) {
        const slabPoly = outsetPlanPolygon(polygon, spec.slabOverhang ?? 0)
        const railing = spec.railingEdges?.length
          ? railingsForPolygon(slabPoly, spec.railingEdges, spec.railingHeight, spec.railingColor)
          : undefined
        floor.slabs ??= []
        floor.slabs.push({
          name: `${shape.id} slab ${index + 1}`,
          polygon: slabPoly,
          thickness: spec.slabThickness ?? 0.22,
          top: 0,
          ...((spec.slabFinish ?? spec.finish) ? { finish: spec.slabFinish ?? spec.finish } : {}),
          ...(railing ? { railing } : {}),
        })
      }
      lastPolygon = polygon
      lastHeight = spec.height
      lastFinish = spec.slabFinish ?? spec.finish
    }
    if (lastPolygon && (shape.slabs || shape.parapetHeight)) {
      const capLevel = data.levels[shape.startLevel + shape.floors.length]
      const targetLevel = capLevel ?? data.levels[shape.startLevel + shape.floors.length - 1]
      if (targetLevel) {
        const topY = capLevel ? 0 : lastHeight
        targetLevel.slabs ??= []
        targetLevel.slabs.push({
          name: `${shape.id} roof slab`,
          polygon: lastPolygon,
          thickness: 0.22,
          top: topY,
          ...(lastFinish ? { finish: lastFinish } : {}),
        })
      }
      if (shape.parapetHeight) {
        if (capLevel) {
          budget -= n
          if (budget < 0) throw Error('Invalid envelope parapet count')
          capLevel.walls ??= []
          for (const [i, start] of lastPolygon.entries()) {
            capLevel.walls.push(
              wall.parse({
                id: `${shape.id}_parapet_${i}`,
                start,
                end: lastPolygon[(i + 1) % n]!,
                height: shape.parapetHeight,
                thickness: Math.min(shape.thickness, 0.22),
                color: shape.parapetFinish ?? lastFinish,
              }),
            )
          }
        }
      }
    }
  }
  for (const floor of data.levels) {
    for (const bal of floor.balconies ?? []) {
      const n = bal.polygon.length
      const skip = new Set(bal.skipRailingEdges ?? [])
      const edges =
        bal.railingEdges ?? Array.from({ length: n }, (_, i) => i).filter((i) => !skip.has(i))
      if (edges.some((i) => i >= n)) throw Error('Invalid balcony railing edge')
      budget -= 1 + edges.length
      if (budget < 0) throw Error('Excessive architectural detailing')
      const balPoly = insetSkippedBalconyEdges(bal.polygon, skip, 0.14)
      floor.slabs ??= []
      floor.slabs.push({
        name: bal.name ?? 'Balcony',
        polygon: balPoly,
        thickness: bal.thickness ?? 0.2,
        top: bal.top ?? 0,
        ...(bal.finish ? { finish: bal.finish } : {}),
        ...(edges.length
          ? {
              railing: railingsForPolygon(
                balPoly,
                edges,
                bal.railingHeight ?? 1.1,
                bal.railingColor,
              ),
            }
          : {}),
      })
    }
    for (const cpy of floor.canopies ?? []) {
      const dx = cpy.end[0] - cpy.start[0]
      const dz = cpy.end[1] - cpy.start[1]
      const span = Math.hypot(dx, dz)
      if (span < 0.2) throw Error('Canopy span too short')
      const nx = dz / span
      const nz = -dx / span
      const thick = cpy.thickness ?? 0.14
      const clear = cpy.clearance ?? 0.18
      const sx = cpy.start[0] + nx * clear
      const sz = cpy.start[1] + nz * clear
      const reach = Math.max(0.2, cpy.depth - clear)
      floor.slabs ??= []
      if (cpy.louverCount) {
        budget -= cpy.louverCount + 2
        if (budget < 0) throw Error('Excessive canopy louvers')
        const blade = Math.min(cpy.louverThickness ?? 0.06, (span / cpy.louverCount) * 0.65)
        const dirX = dx / span
        const dirZ = dz / span
        for (let i = 0; i < cpy.louverCount; i++) {
          const t = (i + 0.5) / cpy.louverCount
          const cx = sx + dx * t
          const cz = sz + dz * t
          const half = blade / 2
          const p0: [number, number] = [cx - dirX * half, cz - dirZ * half]
          const p1: [number, number] = [cx + dirX * half, cz + dirZ * half]
          floor.slabs.push({
            name: `${cpy.id} louver ${i + 1}`,
            polygon: [
              p0,
              p1,
              [p1[0] + nx * reach, p1[1] + nz * reach],
              [p0[0] + nx * reach, p0[1] + nz * reach],
            ],
            thickness: thick,
            top: cpy.elevation,
            ...(cpy.finish ? { finish: cpy.finish } : {}),
          })
        }
        // Structural end and outer fascia rails framing the louver array
        const bar = Math.max(0.06, thick * 0.7)
        const half = bar / 2
        for (const [label, pt] of [
          ['start', [sx, sz] as const],
          ['end', [cpy.end[0] + nx * clear, cpy.end[1] + nz * clear] as const],
        ] as const) {
          floor.slabs.push({
            name: `${cpy.id} tie ${label}`,
            polygon: [
              [pt[0] - dirX * half, pt[1] - dirZ * half],
              [pt[0] + dirX * half, pt[1] + dirZ * half],
              [pt[0] + dirX * half + nx * reach, pt[1] + nz * reach + dirZ * half],
              [pt[0] - dirX * half + nx * reach, pt[1] + nz * reach - dirZ * half],
            ],
            thickness: thick * 1.15,
            top: cpy.elevation,
            ...(cpy.finish ? { finish: cpy.finish } : {}),
          })
        }
        const f0x = sx + nx * (reach - bar)
        const f0z = sz + nz * (reach - bar)
        const f1x = cpy.end[0] + nx * (clear + reach - bar)
        const f1z = cpy.end[1] + nz * (clear + reach - bar)
        floor.slabs.push({
          name: `${cpy.id} fascia`,
          polygon: [
            [f0x, f0z],
            [f1x, f1z],
            [f1x + nx * bar, f1z + nz * bar],
            [f0x + nx * bar, f0z + nz * bar],
          ],
          thickness: thick * 1.15,
          top: cpy.elevation,
          ...(cpy.finish ? { finish: cpy.finish } : {}),
        })
      } else {
        budget -= 1
        if (budget < 0) throw Error('Excessive canopy elements')
        floor.slabs.push({
          name: `${cpy.id} canopy`,
          polygon: [
            [sx, sz],
            [cpy.end[0] + nx * clear, cpy.end[1] + nz * clear],
            [cpy.end[0] + nx * (clear + reach), cpy.end[1] + nz * (clear + reach)],
            [sx + nx * reach, sz + nz * reach],
          ],
          thickness: thick,
          top: cpy.elevation,
          ...(cpy.finish ? { finish: cpy.finish } : {}),
        })
      }
    }
    for (const fins of floor.finScreens ?? []) {
      budget -= fins.count
      const dx = fins.end[0] - fins.start[0],
        dz = fins.end[1] - fins.start[1]
      const a = (fins.angleDegrees * Math.PI) / 180
      const angle = Math.atan2(dz, dx) - Math.PI / 2 + a
      const pitch = Math.hypot(dx, dz) / (fins.count - 1)
      if (budget < 0 || pitch * Math.abs(Math.cos(a)) <= fins.thickness)
        throw Error('Insufficient clearance between fins')
      floor.walls ??= []
      for (let i = 0; i < fins.count; i++) {
        const u = i / (fins.count - 1),
          x = fins.start[0] + dx * u,
          y = fins.start[1] + dz * u
        floor.walls.push(
          wall.parse({
            id: fins.id + '_' + i,
            start: [x, y],
            end: [x + fins.depth * Math.cos(angle), y + fins.depth * Math.sin(angle)],
            height: fins.height,
            thickness: fins.thickness,
            color: fins.finish,
          }),
        )
      }
    }
    for (const plt of floor.planters ?? []) {
      budget -= 1
      if (budget < 0) throw Error('Excessive planter elements')
      const h = plt.height ?? 0.52
      floor.slabs ??= []
      floor.slabs.push({
        name: plt.name ?? 'Courtyard Planter',
        polygon: plt.polygon,
        thickness: h,
        top: h,
        ...(plt.finish ? { finish: plt.finish } : {}),
      })
    }
    for (const hood of floor.bayHoods ?? []) {
      const dx = hood.end[0] - hood.start[0]
      const dz = hood.end[1] - hood.start[1]
      const span = Math.hypot(dx, dz)
      if (span < 0.25) throw Error('Window hood span too short')
      budget -= 1
      if (budget < 0) throw Error('Excessive bay hood elements')
      const nx = dz / span
      const nz = -dx / span
      const clear = hood.clearance ?? 0.14
      const reach = hood.depth ?? 0.55
      const sx = hood.start[0] + nx * clear
      const sz = hood.start[1] + nz * clear
      const ex = hood.end[0] + nx * clear
      const ez = hood.end[1] + nz * clear
      floor.slabs ??= []
      floor.slabs.push({
        name: `${hood.id} hood`,
        polygon: [
          [sx, sz],
          [ex, ez],
          [ex + nx * reach, ez + nz * reach],
          [sx + nx * reach, sz + nz * reach],
        ],
        thickness: hood.thickness ?? 0.08,
        top: hood.elevation,
        ...(hood.finish ? { finish: hood.finish } : {}),
      })
    }
    for (const run of floor.columnRows ?? []) {
      const rows = run.repeat?.rows ?? 1
      const [dx, dz] = run.repeat?.offset ?? [0, 0]
      budget -= run.count * rows
      if (
        budget < 0 ||
        Math.hypot(...run.step) < 0.001 ||
        (rows > 1 && Math.abs(dx * run.step[1] - dz * run.step[0]) < 0.000001)
      )
        throw Error('Invalid column array spacing or count')
      const [x, z] = run.column.position
      floor.columns ??= []
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < run.count; i++)
          floor.columns.push({
            ...run.column,
            position: [x! + run.step[0] * i + j * dx, z! + run.step[1] * i + j * dz],
          })
    }
    for (const arc of floor.columnArcs ?? []) {
      budget -= arc.count
      const [cx, cz] = arc.center
      const x = arc.column.position[0]! - cx,
        z = arc.column.position[1]! - cz
      if (
        budget < 0 ||
        Math.hypot(x, z) < 0.001 ||
        Math.abs(arc.stepDegrees) < 0.001 ||
        Math.abs(arc.stepDegrees) * (arc.count - 1) >= 360
      )
        throw Error('Invalid radial array')
      floor.columns ??= []
      for (let i = 0; i < arc.count; i++) {
        const a = (i * arc.stepDegrees * Math.PI) / 180
        floor.columns.push({
          ...arc.column,
          position: [
            cx + x * Math.cos(a) - z * Math.sin(a),
            cz + x * Math.sin(a) + z * Math.cos(a),
          ],
        })
      }
    }
    for (const face of floor.walls ?? []) {
      for (const run of face.openingRows ?? []) {
        budget -= run.count
        if (budget < 0 || run.step < run.opening.width)
          throw Error('Overlapping or excessive opening array')
        face.openings ??= []
        for (let i = 0; i < run.count; i++)
          face.openings.push({ ...run.opening, along: run.opening.along + run.step * i })
      }
    }
  }
  return authorScenePayload.parse(data)
}

function guard(value: unknown, depth = 0) {
  if (depth > 25) throw Error('Input nesting exceeds limit')
  if (value && typeof value === 'object') {
    if (Array.isArray(value) && value.length > 1000)
      throw Error('Split the array into smaller stages')
    for (const [key, part] of Object.entries(value)) {
      if (
        /^(?:__proto__|prototype|constructor|module|adapter|.*code|.*script|compiled|faceLeft|faceRight|replace|force)$/i.test(
          key,
        )
      )
        throw Error('Unsupported field ' + key)
      guard(part, depth + 1)
    }
  }
}
export function prepare(
  snapshot: SceneSnapshot,
  activeLevelId: string | null,
  raw: unknown,
  id: string,
) {
  const { tool, input, readings } = stage.parse(raw)
  const conflicts = reconcile(readings ?? [])
  if (conflicts.length)
    throw Error(
      'Conflicting drawings. Ask for clarification before editing. ' + conflicts.join(', '),
    )
  guard(input)
  if (tool === 'plan_architecture') {
    const plan = architecturalPlanSchema.parse(input)
    return {
      patch: undefined,
      result: { planned: true, typology: plan.typology, taskCount: plan.tasks.length, plan },
      findings: [],
      inspection: { valid: true, summary: 'Architectural plan recorded.' },
    }
  }
  const contract = contracts.find((c) => c.name === tool)
  if (!contract && tool !== 'architectural_form') throw Error('Unsupported tool ' + tool)
  const scene = openDetachedScene(snapshot, {
    base: { kind: 'authority', seq: 0 },
    context: {
      activeLevelId,
      selection: [],
      units: 'metric',
      catalogVersion: 'local',
      registryVersions: captureRegistryVersions(),
    },
    ids: effectIds(id),
  })
  try {
    const context = { activeLevelId, materials: snapshot.materials, designBrief: null }
    let result: Record<string, unknown>
    let payload
    if (tool === 'architectural_form') {
      const spec = forms.parse(input)
      if (spec.materialPreset) {
        const badPreset = unknownMaterialPresetRefusal({ materialPreset: spec.materialPreset })
        if (badPreset) throw Error(badPreset)
      }
      const level = snapshot.nodes[spec.levelId]
      if (level?.type !== 'level') throw Error('Read the target level first')
      const prior = spec.nodeId ? snapshot.nodes[spec.nodeId] : undefined
      if (
        spec.nodeId &&
        (prior?.type !== 'imported-mesh' ||
          !prior.metadata?.studioForm ||
          prior.parentId !== level.id)
      )
        throw Error('Choose a Studio form on this level')
      const rotation: [number, number, number] = spec.rotationDegrees
        ? [
            (spec.rotationDegrees[0] * Math.PI) / 180,
            (spec.rotationDegrees[1] * Math.PI) / 180,
            (spec.rotationDegrees[2] * Math.PI) / 180,
          ]
        : prior?.type === 'imported-mesh'
          ? prior.rotation
          : [0, 0, 0]
      const material =
        !spec.materialPreset && (spec.roughness !== undefined || spec.metalness !== undefined)
          ? {
              properties: {
                color: spec.color,
                roughness: spec.roughness ?? 0.65,
                metalness: spec.metalness ?? 0.05,
                opacity: spec.opacity ?? 1,
                transparent: (spec.opacity ?? 1) < 1,
                side: 'front' as const,
              },
            }
          : spec.materialPreset
            ? undefined
            : prior?.type === 'imported-mesh'
              ? prior.material
              : undefined
      const node = ImportedMeshNode.parse({
        ...prior,
        name: spec.name,
        parentId: level.id,
        position: spec.position ?? (prior?.type === 'imported-mesh' ? prior.position : [0, 0, 0]),
        rotation,
        material,
        materialPreset:
          spec.materialPreset ??
          (prior?.type === 'imported-mesh' ? prior.materialPreset : undefined),
        slots: spec.materialPreset
          ? {
              ...(prior?.type === 'imported-mesh' ? prior.slots : undefined),
              surface: spec.materialPreset,
            }
          : prior?.type === 'imported-mesh'
            ? prior.slots
            : undefined,
        metadata: { ...prior?.metadata, studioForm: spec },
        primitives: compileForm(spec),
      })
      const store = scene.store.getState()
      if (prior) store.updateNode(node.id, node)
      else store.createNode(node, level.id)
      result = { id: node.id, name: node.name, materialPreset: node.materialPreset }
    } else if (tool === 'author_scene') {
      payload = expand(input.payload)
      if (
        payload.levels.some((l) => l.items?.length || l.lights.length) ||
        payload.roof?.items?.length
      )
        throw Error('Use native architecture only. Omit script items and lights.')
      result = scene.execute(
        authorScene,
        {
          payload,
          compiled: {},
          automaticRoomLights: false,
          buildingId: z.string().optional().parse(input.buildingId),
        },
        context,
      )
    } else {
      const args = z.object(contract!.input).strict().parse(input)
      if (tool === 'run_batch') {
        const calls = z
          .array(z.object({ tool: z.string(), input: z.unknown() }))
          .min(1)
          .max(32)
          .parse(input.calls)
        if (calls.some((c) => !allowed.includes(c.tool))) throw Error('Unsupported batch tool')
        Object.assign(args, { onRefusal: 'stop' })
      }
      if (tool === 'add_window' || tool === 'add_door') {
        if (input.nodeId) throw Error('Script replacement unavailable')
        result = scene.execute(
          addWallOpening,
          { ...args, kind: tool === 'add_window' ? 'window' : 'door' } as Parameters<
            typeof addWallOpening
          >[1],
          context,
        )
      } else {
        const op: AgentOperation = AGENT_OPERATIONS[tool as keyof typeof AGENT_OPERATIONS]
        result = scene.execute(op, args as never, context)
      }
    }
    const check = scene.execute(AGENT_OPERATIONS.verify_scene, {}, context)
    const checks = payload
      ? authorSceneChecks({
          payload,
          report: result as unknown as Parameters<typeof authorSceneChecks>[0]['report'],
          pending: [],
          issues: check.issues as { type: string }[],
        })
      : []
    const failed = checks.filter((c) => !c.passed)
    if (
      !check.valid ||
      failed.length ||
      Number(result.refused) > 0 ||
      (Array.isArray(result.defects) && result.defects.length)
    ) {
      throw Error(
        JSON.stringify({ failed, defects: result.defects, issues: check.issues }).slice(0, 2200),
      )
    }
    const patch = scene.patch()
    const findings = z
      .array(z.object({ message: z.string(), severity: z.string().optional() }))
      .parse(check.issues)
      .filter((issue) => issue.severity !== 'info')
      .map((issue) => issue.message)
    return {
      findings,
      patch: isEmptyScenePatch(patch) ? null : patch,
      result,
      checks,
      inspection: verifySceneModelResult(check, {}),
      issueCount: check.issueCount,
    }
  } finally {
    scene.dispose()
  }
}
