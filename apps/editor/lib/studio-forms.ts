import { computeTriplanarUvs as buildTriplanarUvArray } from '@pascal-app/nodes/geometry'
import {
  BufferGeometry,
  CatmullRomCurve3,
  CubicBezierCurve,
  EllipseCurve,
  Euler,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Matrix4,
  Quaternion,
  Shape,
  ShapeUtils,
  SplineCurve,
  Path as ThreePath,
  Vector2,
  Vector3,
} from 'three'
import { ADDITION, Brush, Evaluator, INTERSECTION, SUBTRACTION } from 'three-bvh-csg'
import { z } from 'zod'

const n = z.number().finite().min(-5000).max(5000)
const posNumber = z.number().finite().positive().max(5000)
const xy = z.tuple([n, n])
const point = z.tuple([n, n, n])
const deg = z.number().finite().min(-720).max(720)

const curve2d = z.discriminatedUnion('curve', [
  z.object({
    curve: z.literal('polygon'),
    points: z.array(xy).min(3).max(96),
    offset: n.optional(),
  }),
  z.object({
    curve: z.literal('arc'),
    start: xy,
    through: xy,
    end: xy,
    segments: z.number().int().min(4).max(64).optional(),
    offset: n.optional(),
  }),
  z.object({
    curve: z.literal('spline'),
    points: z.array(xy).min(3).max(48),
    closed: z.boolean().optional(),
    segments: z.number().int().min(6).max(96).optional(),
    offset: n.optional(),
  }),
  z.object({
    curve: z.literal('bezier'),
    points: z.tuple([xy, xy, xy, xy]),
    segments: z.number().int().min(4).max(64).optional(),
    offset: n.optional(),
  }),
  z.object({
    curve: z.literal('ellipse'),
    center: xy.optional(),
    rx: posNumber,
    ry: posNumber.optional(),
    segments: z.number().int().min(8).max(96).optional(),
    offset: n.optional(),
  }),
])

const profileInput = z.union([z.array(xy).min(3).max(96), curve2d])

const loftStage = z.object({
  y: n,
  offset: xy.optional(),
  rotationDegrees: deg.optional(),
  scale: z.union([posNumber, z.tuple([posNumber, posNumber])]).optional(),
  crease: z.boolean().optional(),
})

const solidTransform = {
  offset: point.optional(),
  rotationDegrees: z.tuple([deg, deg, deg]).optional(),
  bendDegrees: z.number().finite().min(-360).max(360).optional(),
  bendAxis: z.enum(['x', 'y', 'z']).optional(),
}

const solid = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('loft'),
    rings: z.array(z.array(point).min(3).max(96)).min(2).max(64).optional(),
    profiles: z
      .array(
        z.object({
          y: n,
          outline: profileInput,
          crease: z.boolean().optional(),
        }),
      )
      .min(2)
      .max(32)
      .optional(),
    outline: profileInput.optional(),
    stages: z.array(loftStage).min(2).max(32).optional(),
    pivot: xy.optional(),
    smooth: z.boolean().optional(),
    thickness: posNumber.optional(),
    openEnds: z.boolean().optional(),
    ...solidTransform,
  }),
  z.object({
    kind: z.literal('sweep'),
    path: z.array(point).min(2).max(64),
    profile: profileInput,
    segments: z.number().int().min(2).max(128).default(24),
    closed: z.boolean().optional(),
    endScale: z.union([posNumber, z.tuple([posNumber, posNumber])]).optional(),
    twistDegrees: deg.optional(),
    thickness: posNumber.optional(),
    ...solidTransform,
  }),
  z.object({
    kind: z.literal('extrude'),
    outline: profileInput,
    holes: z.array(profileInput).max(16).optional(),
    height: posNumber,
    taper: z.union([posNumber, z.tuple([posNumber, posNumber])]).optional(),
    twistDegrees: deg.optional(),
    thickness: posNumber.optional(),
    bevel: z.number().finite().min(0).max(1).optional(),
    steps: z.number().int().min(1).max(64).optional(),
    ...solidTransform,
  }),
  z.object({
    kind: z.literal('revolve'),
    profile: z
      .array(z.tuple([z.number().finite().min(0).max(5000), n]))
      .min(2)
      .max(48),
    center: point.optional(),
    startDegrees: deg.optional(),
    angleDegrees: z.number().finite().min(5).max(360).default(360),
    segments: z.number().int().min(6).max(96).optional(),
    thickness: posNumber.optional(),
    ...solidTransform,
  }),
  z.object({
    kind: z.literal('mesh'),
    vertices: z.array(point).min(3).max(8000),
    indices: z.array(z.number().int().nonnegative()).min(3).max(24000),
    uvs: z.array(xy).optional(),
    doubleSided: z.boolean().optional(),
    ...solidTransform,
  }),
])

const instanceSpec = z.object({
  position: point,
  rotationDegrees: z.tuple([deg, deg, deg]).optional(),
  scale: z.union([posNumber, z.tuple([posNumber, posNumber, posNumber])]).optional(),
})

const arraySpec = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('linear'),
    count: z.number().int().min(2).max(120),
    step: point,
  }),
  z.object({
    kind: z.literal('grid'),
    cols: z.number().int().min(1).max(40),
    rows: z.number().int().min(1).max(40),
    stepCol: point,
    stepRow: point,
  }),
  z.object({
    kind: z.literal('radial'),
    center: point,
    count: z.number().int().min(2).max(120),
    stepDegrees: deg,
  }),
  z.object({
    kind: z.literal('path'),
    path: z.array(point).min(2).max(48),
    count: z.number().int().min(2).max(120),
    alignToTangent: z.boolean().optional(),
  }),
])

export const forms = z.strictObject({
  name: z.string().min(1).max(80),
  levelId: z.string(),
  nodeId: z.string().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .default('#94a3b8'),
  opacity: z.number().finite().min(0.05).max(1).optional(),
  roughness: z.number().finite().min(0).max(1).optional(),
  metalness: z.number().finite().min(0).max(1).optional(),
  materialPreset: z
    .string()
    .optional()
    .describe(
      'Optional library:<id> from search_materials (e.g. library:flooring-travertine001, library:metal-bronze)',
    ),
  position: point.optional(),
  rotationDegrees: z.tuple([deg, deg, deg]).optional(),
  base: solid,
  operations: z
    .array(z.object({ op: z.enum(['union', 'subtract', 'intersect']), solid }))
    .max(8)
    .default([]),
  instances: z.array(instanceSpec).max(120).optional(),
  array: arraySpec.optional(),
})

export type StudioFormInput = z.infer<typeof forms>
type Pt2 = [number, number]

function polygonSignedArea(ring: Pt2[]): number {
  let sum = 0
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]!
    const [x2, y2] = ring[(i + 1) % ring.length]!
    sum += x1 * y2 - x2 * y1
  }
  return sum / 2
}

function segmentsIntersect(a1: Pt2, a2: Pt2, b1: Pt2, b2: Pt2): boolean {
  const cross = (p: Pt2, q: Pt2, r: Pt2) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  const d1 = cross(a1, a2, b1)
  const d2 = cross(a1, a2, b2)
  const d3 = cross(b1, b2, a1)
  const d4 = cross(b1, b2, a2)
  return (
    ((d1 > 1e-8 && d2 < -1e-8) || (d1 < -1e-8 && d2 > 1e-8)) &&
    ((d3 > 1e-8 && d4 < -1e-8) || (d3 < -1e-8 && d4 > 1e-8))
  )
}

function assertSimplePolygon(ring: Pt2[], label = 'Profile') {
  if (ring.length < 3) throw Error(`${label} requires at least 3 distinct points`)
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!
    const b = ring[(i + 1) % ring.length]!
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-5) {
      throw Error(`${label} contains collapsed edge`)
    }
  }
  if (Math.abs(polygonSignedArea(ring)) < 1e-6) {
    throw Error(`${label} has zero area`)
  }
  for (let i = 0; i < ring.length; i++) {
    const a1 = ring[i]!
    const a2 = ring[(i + 1) % ring.length]!
    for (let j = i + 2; j < ring.length; j++) {
      if (i === 0 && j === ring.length - 1) continue
      const b1 = ring[j]!
      const b2 = ring[(j + 1) % ring.length]!
      if (segmentsIntersect(a1, a2, b1, b2)) {
        throw Error(`${label} must not self-intersect`)
      }
    }
  }
}

function dedupeRing(points: Pt2[]): Pt2[] {
  const cleaned = [...points]
  if (
    cleaned.length > 3 &&
    Math.hypot(cleaned[0]![0] - cleaned.at(-1)![0], cleaned[0]![1] - cleaned.at(-1)![1]) <= 1e-5
  ) {
    cleaned.pop()
  }
  return cleaned
}

function offsetPolygon(ring: Pt2[], distance: number): Pt2[] {
  if (Math.abs(distance) < 1e-6) return ring
  const area = polygonSignedArea(ring)
  const ccw = area < 0 ? [...ring].reverse() : ring
  const m = ccw.length
  const edges = ccw.map((a, i) => {
    const b = ccw[(i + 1) % m]!
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const dx = (b[0] - a[0]) / len
    const dy = (b[1] - a[1]) / len
    // Outward normal for CCW polygon is (dy, -dx); positive distance expands outward, negative insets
    return {
      a: [a[0] + dy * distance, a[1] - dx * distance] as Pt2,
      d: [dx, dy] as Pt2,
    }
  })
  const shifted = edges.map((edge, i) => {
    const prev = edges[(i + m - 1) % m]!
    const det = prev.d[0] * edge.d[1] - prev.d[1] * edge.d[0]
    if (Math.abs(det) < 1e-6) return edge.a
    const t = ((edge.a[0] - prev.a[0]) * edge.d[1] - (edge.a[1] - prev.a[1]) * edge.d[0]) / det
    const clampedT = Math.max(-Math.abs(distance) * 4, Math.min(Math.abs(distance) * 4, t))
    return [prev.a[0] + prev.d[0] * clampedT, prev.a[1] + prev.d[1] * clampedT] as Pt2
  })
  const result = area < 0 ? shifted.reverse() : shifted
  assertSimplePolygon(result, 'Offset profile')
  return result
}

function sampleArc(start: Pt2, through: Pt2, end: Pt2, segments = 16): Pt2[] {
  const [ax, ay] = start
  const [bx, by] = through
  const [cx, cy] = end
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by))
  if (Math.abs(d) < 1e-6) return [start, end]
  const ux =
    ((ax * ax + ay * ay) * (by - cy) +
      (bx * bx + by * by) * (cy - ay) +
      (cx * cx + cy * cy) * (ay - by)) /
    d
  const uy =
    ((ax * ax + ay * ay) * (cx - bx) +
      (bx * bx + by * by) * (ax - cx) +
      (cx * cx + cy * cy) * (bx - ax)) /
    d
  const r = Math.hypot(ax - ux, ay - uy)
  let a0 = Math.atan2(ay - uy, ax - ux)
  const a1 = Math.atan2(by - uy, bx - ux)
  let a2 = Math.atan2(cy - uy, cx - ux)
  const norm = (a: number) => (((a - a0) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
  const mid = norm(a1)
  let endAng = norm(a2)
  if (mid > endAng) endAng -= 2 * Math.PI
  const out: Pt2[] = []
  for (let i = 0; i <= segments; i++) {
    const ang = a0 + (endAng * i) / segments
    out.push([ux + r * Math.cos(ang), uy + r * Math.sin(ang)])
  }
  return out
}

function resolveProfile(input: z.infer<typeof profileInput>): Pt2[] {
  let pts: Pt2[]
  let offset = 0
  if (Array.isArray(input)) {
    pts = dedupeRing(input)
  } else {
    offset = input.offset ?? 0
    if (input.curve === 'polygon') {
      pts = dedupeRing(input.points)
    } else if (input.curve === 'arc') {
      pts = dedupeRing(sampleArc(input.start, input.through, input.end, input.segments ?? 16))
    } else if (input.curve === 'spline') {
      const curve = new SplineCurve(input.points.map(([x, y]) => new Vector2(x, y)))
      const segs = input.segments ?? 24
      pts = dedupeRing(curve.getSpacedPoints(segs).map((p) => [p.x, p.y]))
    } else if (input.curve === 'bezier') {
      const [p0, p1, p2, p3] = input.points
      const curve = new CubicBezierCurve(
        new Vector2(...p0),
        new Vector2(...p1),
        new Vector2(...p2),
        new Vector2(...p3),
      )
      const segs = input.segments ?? 20
      pts = dedupeRing(curve.getSpacedPoints(segs).map((p) => [p.x, p.y]))
    } else {
      const [cx, cy] = input.center ?? [0, 0]
      const ry = input.ry ?? input.rx
      const curve = new EllipseCurve(cx, cy, input.rx, ry, 0, Math.PI * 2, false, 0)
      pts = dedupeRing(curve.getPoints(input.segments ?? 28).map((p) => [p.x, p.y]))
    }
  }
  assertSimplePolygon(pts, 'Profile')
  if (Math.abs(offset) >= 1e-6) {
    pts = offsetPolygon(pts, offset)
  }
  return pts
}

function computeTriplanarUvs(g: BufferGeometry) {
  g.setAttribute('uv', new Float32BufferAttribute(buildTriplanarUvArray(g), 2))
}

function stripDegenerateTriangles(g: BufferGeometry) {
  const pos = g.getAttribute('position')
  if (!pos || pos.count < 3) return
  const raw = g.index ? Array.from(g.index.array) : Array.from({ length: pos.count }, (_, i) => i)
  const kept: number[] = []
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    ab = new Vector3(),
    ac = new Vector3(),
    cross = new Vector3()
  for (let i = 0; i < raw.length; i += 3) {
    const ia = raw[i]!,
      ib = raw[i + 1]!,
      ic = raw[i + 2]!
    a.fromBufferAttribute(pos, ia)
    b.fromBufferAttribute(pos, ib)
    c.fromBufferAttribute(pos, ic)
    ab.subVectors(b, a)
    ac.subVectors(c, a)
    cross.crossVectors(ab, ac)
    const area2 = cross.length()
    if (Number.isFinite(area2) && area2 >= 1e-10) kept.push(ia, ib, ic)
  }
  g.setIndex(kept)
}

function validateAndOrientGeometry(g: BufferGeometry, allowOpen = false) {
  const pos = g.getAttribute('position')
  if (!pos || pos.count < 3) throw Error('Geometry has no vertices')
  const indices = g.index
    ? Array.from(g.index.array)
    : Array.from({ length: pos.count }, (_, i) => i)
  if (indices.length < 3 || indices.length % 3 !== 0) throw Error('Invalid triangle indices')
  let volume = 0
  let totalArea = 0
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    ab = new Vector3(),
    ac = new Vector3(),
    cross = new Vector3()
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i]!,
      ib = indices[i + 1]!,
      ic = indices[i + 2]!
    a.fromBufferAttribute(pos, ia)
    b.fromBufferAttribute(pos, ib)
    c.fromBufferAttribute(pos, ic)
    ab.subVectors(b, a)
    ac.subVectors(c, a)
    cross.crossVectors(ab, ac)
    const area2 = cross.length()
    if (!Number.isFinite(area2) || area2 < 1e-10) throw Error('Degenerate triangle in geometry')
    totalArea += area2 * 0.5
    volume += a.dot(cross) / 6
  }
  if (!Number.isFinite(totalArea) || totalArea < 1e-7) throw Error('Geometry has zero surface area')
  if (!allowOpen) {
    if (!Number.isFinite(volume) || Math.abs(volume) < 1e-7) throw Error('Form has no volume')
    if (volume < 0) {
      for (let i = 0; i < indices.length; i += 3) {
        const tmp = indices[i + 1]!
        indices[i + 1] = indices[i + 2]!
        indices[i + 2] = tmp
      }
      g.setIndex(indices)
    }
  }
  if (!g.getAttribute('normal')) g.computeVertexNormals()
  if (!g.getAttribute('uv')) computeTriplanarUvs(g)
}

function ringsToGeometry(rings: Vector3[][], closedLoop = false, capEnds = true): BufferGeometry {
  const count = rings[0]!.length
  if (rings.length < 2) throw Error('At least two rings required')
  if (rings.some((r) => r.length !== count)) throw Error('Loft rings require equal vertex counts')

  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const chain = closedLoop ? [...rings, rings[0]!] : rings

  const centers = chain.map((ring) => {
    const c = new Vector3()
    for (const p of ring) c.add(p)
    return c.multiplyScalar(1 / count)
  })
  const vCoords = [0]
  for (let j = 1; j < chain.length; j++) {
    vCoords.push(vCoords[j - 1]! + centers[j]!.distanceTo(centers[j - 1]!))
  }

  for (let j = 0; j < chain.length; j++) {
    const ring = chain[j]!
    let u = 0
    for (let i = 0; i <= count; i++) {
      const p = ring[i % count]!
      if (i > 0) u += p.distanceTo(ring[(i - 1) % count]!)
      positions.push(p.x, p.y, p.z)
      uvs.push(u, vCoords[j]!)
    }
  }

  const stride = count + 1
  for (let j = 1; j < chain.length; j++) {
    for (let i = 0; i < count; i++) {
      const a = (j - 1) * stride + i
      const b = a + 1
      const c = j * stride + i
      const d = c + 1
      indices.push(a, b, d, a, d, c)
    }
  }

  if (!closedLoop && capEnds) {
    for (const end of [0, rings.length - 1]) {
      const ring = rings[end]!
      const origin = ring[0]!
      const normal = new Vector3()
      ring.forEach((p, i) => {
        normal.add(new Vector3().crossVectors(p, ring[(i + 1) % count]!))
      })
      if (normal.lengthSq() < 1e-12) throw Error('End ring has zero area')
      normal.normalize()
      const xAxis = ring[1]!.clone().sub(origin)
      if (xAxis.lengthSq() < 1e-12) throw Error('End ring has collapsed edge')
      xAxis.normalize()
      const yAxis = new Vector3().crossVectors(normal, xAxis)
      const cap2d = ring.map((p) => {
        const d = p.clone().sub(origin)
        if (Math.abs(d.dot(normal)) > 1e-3) throw Error('End rings must be planar')
        return new Vector2(xAxis.dot(d), yAxis.dot(d))
      })
      const faces = ShapeUtils.triangulateShape(cap2d, [])
      if (faces.length !== count - 2) throw Error('Invalid end profile')
      const baseIndex = positions.length / 3
      for (let i = 0; i < count; i++) {
        const p = ring[i]!
        positions.push(p.x, p.y, p.z)
        uvs.push(cap2d[i]!.x, cap2d[i]!.y)
      }
      for (const face of faces) {
        const ordered = end ? face : [...face].reverse()
        indices.push(baseIndex + ordered[0]!, baseIndex + ordered[1]!, baseIndex + ordered[2]!)
      }
    }
  }

  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  g.setIndex(indices)
  validateAndOrientGeometry(g, !capEnds && !closedLoop)
  g.computeVertexNormals()
  return g
}

function shellRingsToGeometry(
  outerRings: Vector3[][],
  innerRings: Vector3[][],
  closedLoop = false,
  openEnds = false,
): BufferGeometry {
  const count = outerRings[0]!.length
  if (innerRings.length !== outerRings.length || innerRings.some((r) => r.length !== count)) {
    throw Error('Shell inner and outer rings must match')
  }
  const outer = ringsToGeometry(outerRings, closedLoop, false)
  const inner = ringsToGeometry(
    innerRings.map((r) => [...r].reverse()),
    closedLoop,
    false,
  )
  const parts: BufferGeometry[] = [outer, inner]
  if (!closedLoop && !openEnds) {
    const pos: number[] = [],
      uvs: number[] = [],
      idx: number[] = []
    for (const end of [0, outerRings.length - 1]) {
      const o = outerRings[end]!
      const iRing = innerRings[end]!
      const flip = end === 0
      for (let k = 0; k < count; k++) {
        const nk = (k + 1) % count
        const p0 = o[k]!,
          p1 = o[nk]!,
          p2 = iRing[nk]!,
          p3 = iRing[k]!
        const base = pos.length / 3
        for (const p of [p0, p1, p2, p3]) {
          pos.push(p.x, p.y, p.z)
          uvs.push(p.x, p.z)
        }
        if (flip) idx.push(base, base + 2, base + 1, base, base + 3, base + 2)
        else idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
      }
    }
    const rim = new BufferGeometry()
    rim.setAttribute('position', new Float32BufferAttribute(pos, 3))
    rim.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    rim.setIndex(idx)
    rim.computeVertexNormals()
    parts.push(rim)
  }
  const merged = mergeBufferGeometries(parts)
  for (const p of parts) p.dispose()
  validateAndOrientGeometry(merged, openEnds)
  merged.computeVertexNormals()
  return merged
}

function mergeBufferGeometries(parts: BufferGeometry[]): BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  let offset = 0
  for (const part of parts) {
    const p = part.getAttribute('position')
    if (!p) continue
    if (!part.getAttribute('normal')) part.computeVertexNormals()
    if (!part.getAttribute('uv')) computeTriplanarUvs(part)
    const nm = part.getAttribute('normal')
    const uv = part.getAttribute('uv')
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i))
      normals.push(nm.getX(i), nm.getY(i), nm.getZ(i))
      uvs.push(uv.getX(i), uv.getY(i))
    }
    if (part.index) {
      for (let i = 0; i < part.index.count; i++) indices.push(part.index.getX(i) + offset)
    } else {
      for (let i = 0; i < p.count; i++) indices.push(offset + i)
    }
    offset += p.count
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions, 3))
  g.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  g.setIndex(indices)
  return g
}

/** Rotation-minimizing (parallel transport / Bishop) frames so curves never flip at inflections. */
function parallelTransportFrames(curve: CatmullRomCurve3, segments: number, closed: boolean) {
  const pts = curve.getSpacedPoints(segments)
  const tangents = pts.map((_, i) => curve.getTangentAt(i / segments).normalize())
  const normals: Vector3[] = []
  const binormals: Vector3[] = []

  const t0 = tangents[0]!
  const ref = Math.abs(t0.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0)
  const n0 = new Vector3().crossVectors(ref, t0).normalize()
  const b0 = new Vector3().crossVectors(t0, n0).normalize()
  normals.push(n0)
  binormals.push(b0)

  const rotAxis = new Vector3()
  for (let i = 1; i < pts.length; i++) {
    const prevN = normals[i - 1]!.clone()
    const prevT = tangents[i - 1]!
    const curT = tangents[i]!
    rotAxis.crossVectors(prevT, curT)
    if (rotAxis.lengthSq() > 1e-10) {
      rotAxis.normalize()
      const theta = Math.acos(Math.max(-1, Math.min(1, prevT.dot(curT))))
      prevN.applyAxisAngle(rotAxis, theta)
    }
    prevN.addScaledVector(curT, -prevN.dot(curT)).normalize()
    normals.push(prevN)
    binormals.push(new Vector3().crossVectors(curT, prevN).normalize())
  }
  if (closed && pts.length > 2) {
    // Match final frame smoothly back toward initial frame if closed
    const last = pts.length - 1
    const theta = Math.acos(Math.max(-1, Math.min(1, normals[0]!.dot(normals[last]!))))
    const sign =
      tangents[0]!.dot(new Vector3().crossVectors(normals[0]!, normals[last]!)) >= 0 ? -1 : 1
    const total = sign * theta
    for (let i = 1; i <= last; i++) {
      const a = (total * i) / last
      normals[i]!.applyAxisAngle(tangents[i]!, a).normalize()
      binormals[i]!.crossVectors(tangents[i]!, normals[i]!).normalize()
    }
  }
  return { pts, tangents, normals, binormals }
}

function interpolateSmoothProfiles(
  profiles: { y: number; ring: Pt2[]; crease?: boolean }[],
): { y: number; ring: Pt2[] }[] {
  const count = profiles[0]!.ring.length
  const out: { y: number; ring: Pt2[] }[] = [{ y: profiles[0]!.y, ring: profiles[0]!.ring }]
  for (let i = 0; i + 1 < profiles.length; i++) {
    const a = profiles[i]!,
      b = profiles[i + 1]!
    const h = b.y - a.y
    const slope = (k: number, j: number, axis: 0 | 1) =>
      (profiles[k + 1]!.ring[j]![axis] - profiles[k]!.ring[j]![axis]) /
      (profiles[k + 1]!.y - profiles[k]!.y)
    const tangent = (k: number, j: number, axis: 0 | 1) => {
      const cur = slope(i, j, axis)
      if (k < 0 || k >= profiles.length - 1) return cur
      const adj = slope(k, j, axis)
      return cur * adj <= 0 ? 0 : (2 * cur * adj) / (cur + adj)
    }
    const fns = Array.from({ length: count }, (_, j) =>
      ([0, 1] as const).map((axis) => {
        const from = a.ring[j]![axis],
          to = b.ring[j]![axis]
        const m0 = h * tangent(a.crease ? -1 : i - 1, j, axis)
        const m1 = h * tangent(b.crease ? -1 : i + 1, j, axis)
        return (t: number) => {
          const u = 1 - t
          return from + t * t * (3 - 2 * t) * (to - from) + t * u * (u * m0 - t * m1)
        }
      }),
    )
    const steps = 6
    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      out.push({
        y: a.y + t * h,
        ring: fns.map(([fx, fy]) => [fx!(t), fy!(t)]),
      })
    }
  }
  return out
}

function subdivideRing2d(ring: Pt2[], maxEdge = 0.35): Pt2[] {
  const out: Pt2[] = []
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!
    const b = ring[(i + 1) % ring.length]!
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    const segs = Math.max(1, Math.min(24, Math.ceil(len / maxEdge)))
    for (let s = 0; s < segs; s++) {
      const t = s / segs
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
  }
  return out
}

function applyBend(g: BufferGeometry, bendDegrees?: number, bendAxis: 'x' | 'y' | 'z' = 'y') {
  if (!bendDegrees || Math.abs(bendDegrees) < 0.25) return
  g.computeBoundingBox()
  const box = g.boundingBox
  if (!box) return
  const pos = g.getAttribute('position')
  const theta = (bendDegrees * Math.PI) / 180
  if (bendAxis === 'y') {
    const span = Math.max(0.1, box.max.x - box.min.x)
    const cx = (box.min.x + box.max.x) / 2
    const cz = (box.min.z + box.max.z) / 2
    const radius = span / theta
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) - cx
      const y = pos.getY(i)
      const z = pos.getZ(i) - cz
      const ang = (x / span) * theta
      const r = radius - z
      pos.setXYZ(i, cx + r * Math.sin(ang), y, cz + radius - r * Math.cos(ang))
    }
  } else {
    const alongX = bendAxis === 'x'
    const minAlong = alongX ? box.min.x : box.min.z
    const maxAlong = alongX ? box.max.x : box.max.z
    const span = Math.max(0.1, maxAlong - minAlong)
    const midAlong = (minAlong + maxAlong) / 2
    const baseY = box.min.y
    const radius = span / theta
    for (let i = 0; i < pos.count; i++) {
      const a = (alongX ? pos.getX(i) : pos.getZ(i)) - midAlong
      const y = pos.getY(i) - baseY
      const other = alongX ? pos.getZ(i) : pos.getX(i)
      const ang = (a / span) * theta
      const r = radius - y
      const bentA = midAlong + r * Math.sin(ang)
      const bentY = baseY + radius - r * Math.cos(ang)
      if (alongX) pos.setXYZ(i, bentA, bentY, other)
      else pos.setXYZ(i, other, bentY, bentA)
    }
  }
  pos.needsUpdate = true
  g.computeVertexNormals()
}

function applyTransform(
  g: BufferGeometry,
  offset?: [number, number, number],
  rotationDegrees?: [number, number, number],
) {
  if (!offset && !rotationDegrees) return
  const m = new Matrix4()
  const pos = offset ? new Vector3(...offset) : new Vector3()
  const quat = rotationDegrees
    ? new Quaternion().setFromEuler(
        new Euler(
          (rotationDegrees[0] * Math.PI) / 180,
          (rotationDegrees[1] * Math.PI) / 180,
          (rotationDegrees[2] * Math.PI) / 180,
        ),
      )
    : new Quaternion()
  m.compose(pos, quat, new Vector3(1, 1, 1))
  g.applyMatrix4(m)
  g.computeVertexNormals()
}

function buildSolidGeometry(input: z.infer<typeof solid>): BufferGeometry {
  let g: BufferGeometry
  if (input.kind === 'mesh') {
    for (const idx of input.indices) {
      if (idx >= input.vertices.length) throw Error('Mesh index exceeds vertex count')
    }
    if (input.indices.length % 3 !== 0) throw Error('Mesh indices must form triangles')
    if (input.uvs && input.uvs.length !== input.vertices.length) {
      throw Error('Mesh UVs must match vertex count')
    }
    g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(input.vertices.flat(), 3))
    g.setIndex(input.indices)
    if (input.uvs) g.setAttribute('uv', new Float32BufferAttribute(input.uvs.flat(), 2))
    validateAndOrientGeometry(g, Boolean(input.doubleSided))
    g.computeVertexNormals()
  } else if (input.kind === 'sweep') {
    const profile2d = resolveProfile(input.profile)
    const closed = Boolean(input.closed)
    const curve = new CatmullRomCurve3(
      input.path.map((p) => new Vector3(...p)),
      closed,
    )
    if (curve.getLength() < 1e-4) throw Error('Sweep path has zero length')
    const { pts, normals, binormals } = parallelTransportFrames(curve, input.segments, closed)
    const [sxEnd, syEnd] = Array.isArray(input.endScale)
      ? input.endScale
      : [input.endScale ?? 1, input.endScale ?? 1]
    const twistRad = ((input.twistDegrees ?? 0) * Math.PI) / 180
    const ringPts = closed ? pts.slice(0, -1) : pts
    const toRings = (prof: Pt2[]) =>
      ringPts.map((p, i) => {
        const t = ringPts.length > 1 ? i / (closed ? ringPts.length : ringPts.length - 1) : 0
        const sx = 1 + (sxEnd - 1) * t
        const sy = 1 + (syEnd - 1) * t
        const ang = twistRad * t
        const ca = Math.cos(ang),
          sa = Math.sin(ang)
        return prof.map(([x, y]) => {
          const lx = x * sx,
            ly = y * sy
          const rx = lx * ca - ly * sa,
            ry = lx * sa + ly * ca
          return p.clone().addScaledVector(normals[i]!, rx).addScaledVector(binormals[i]!, ry)
        })
      })
    if (input.thickness !== undefined) {
      const innerProf = offsetPolygon(profile2d, -input.thickness)
      g = shellRingsToGeometry(toRings(profile2d), toRings(innerProf), closed, false)
    } else {
      g = ringsToGeometry(toRings(profile2d), closed, !closed)
    }
  } else if (input.kind === 'extrude') {
    const hasBend = Boolean(input.bendDegrees && Math.abs(input.bendDegrees) >= 0.25)
    const rawOuter = resolveProfile(input.outline)
    const outer = hasBend ? subdivideRing2d(rawOuter) : rawOuter
    const holes = (input.holes ?? []).map((h) => resolveProfile(h))
    const [tx, tz]: [number, number] = Array.isArray(input.taper)
      ? [input.taper[0], input.taper[1]]
      : [input.taper ?? 1, input.taper ?? 1]
    const twistDeg = input.twistDegrees ?? 0
    const bevel = input.bevel ?? 0
    if (
      !hasBend &&
      input.thickness === undefined &&
      Math.abs(tx - 1) < 1e-6 &&
      Math.abs(tz - 1) < 1e-6 &&
      Math.abs(twistDeg) < 1e-6 &&
      bevel === 0
    ) {
      const shape = new Shape(outer.map(([x, z]) => new Vector2(x, -z)))
      for (const hole of holes) {
        shape.holes.push(new ThreePath(hole.map(([x, z]) => new Vector2(x, -z))))
      }
      g = new ExtrudeGeometry(shape, { depth: input.height, bevelEnabled: false })
      g.rotateX(-Math.PI / 2)
      validateAndOrientGeometry(g, false)
    } else if (input.thickness !== undefined) {
      if (holes.length) throw Error('Hollow extrusion cannot also specify separate holes')
      const inner = offsetPolygon(outer, -input.thickness)
      const cx = outer.reduce((s, p) => s + p[0], 0) / outer.length
      const cz = outer.reduce((s, p) => s + p[1], 0) / outer.length
      const steps = Math.max(
        hasBend ? 12 : 1,
        input.steps ??
          (Math.abs(twistDeg) > 1 ? Math.min(48, Math.ceil(Math.abs(twistDeg) / 6)) : 1),
      )
      const makeRing = (ring: Pt2[], t: number) => {
        const sx = 1 + (tx - 1) * t,
          sz = 1 + (tz - 1) * t
        const rad = (twistDeg * t * Math.PI) / 180
        const ca = Math.cos(rad),
          sa = Math.sin(rad)
        return ring.map(([x, z]) => {
          const dx = (x - cx) * sx,
            dz = (z - cz) * sz
          return new Vector3(cx + dx * ca - dz * sa, t * input.height, cz + dx * sa + dz * ca)
        })
      }
      const outerRings: Vector3[][] = [],
        innerRings: Vector3[][] = []
      for (let s = 0; s <= steps; s++) {
        const t = s / steps
        outerRings.push(makeRing(outer, t))
        innerRings.push(makeRing(inner, t))
      }
      g = shellRingsToGeometry(outerRings, innerRings, false, false)
    } else {
      if (holes.length) throw Error('Tapered/twisted extrusion cannot specify separate holes')
      const cx = outer.reduce((s, p) => s + p[0], 0) / outer.length
      const cz = outer.reduce((s, p) => s + p[1], 0) / outer.length
      const steps = Math.max(
        hasBend ? 12 : 1,
        input.steps ??
          (Math.abs(twistDeg) > 1 ? Math.min(48, Math.ceil(Math.abs(twistDeg) / 6)) : 1),
      )
      const rings: Vector3[][] = []
      for (let s = 0; s <= steps; s++) {
        const t = s / steps
        const bevelFactor =
          bevel > 0 && (s === 0 || s === steps) ? Math.max(0.5, 1 - bevel * 0.08) : 1
        const sx = (1 + (tx - 1) * t) * bevelFactor
        const sz = (1 + (tz - 1) * t) * bevelFactor
        const rad = (twistDeg * t * Math.PI) / 180
        const ca = Math.cos(rad),
          sa = Math.sin(rad)
        rings.push(
          outer.map(([x, z]) => {
            const dx = (x - cx) * sx,
              dz = (z - cz) * sz
            return new Vector3(cx + dx * ca - dz * sa, t * input.height, cz + dx * sa + dz * ca)
          }),
        )
      }
      g = ringsToGeometry(rings, false, true)
    }
  } else if (input.kind === 'revolve') {
    const start = ((input.startDegrees ?? 0) * Math.PI) / 180
    const angle = (input.angleDegrees * Math.PI) / 180
    const segs =
      input.segments ?? Math.max(12, Math.min(96, Math.ceil((angle * 48) / (2 * Math.PI))))
    const [cx, cy, cz] = input.center ?? [0, 0, 0]
    if (input.thickness !== undefined) {
      const outer = input.profile.map(([r, y]) => [Math.max(0.01, r), y] as Pt2)
      const inner = input.profile.map(
        ([r, y]) => [Math.max(0.005, Math.max(0.01, r) - input.thickness!), y] as Pt2,
      )
      const outerRings: Vector3[][] = [],
        innerRings: Vector3[][] = []
      const closedRev = Math.abs(input.angleDegrees - 360) < 1e-4
      const ringCount = closedRev ? segs - 1 : segs
      for (let k = 0; k <= ringCount; k++) {
        const a = start + (angle * k) / segs
        const s = Math.sin(a),
          c = Math.cos(a)
        outerRings.push(outer.map(([r, y]) => new Vector3(cx + r * s, cy + y, cz + r * c)))
        innerRings.push(inner.map(([r, y]) => new Vector3(cx + r * s, cy + y, cz + r * c)))
      }
      g = shellRingsToGeometry(outerRings, innerRings, closedRev, false)
    } else {
      const pts = input.profile.map(([r, y]) => new Vector2(Math.max(0.005, r), y))
      g = new LatheGeometry(pts, segs, start, angle)
      g.translate(cx, cy, cz)
      validateAndOrientGeometry(g, input.angleDegrees < 360)
    }
  } else {
    // Loft: supports explicit 3D `rings`, 2D `profiles` at elevations `y`, or `outline` + `stages`.
    if (input.rings) {
      const rings = input.rings.map((row) => row.map((p) => new Vector3(...p)))
      if (input.thickness !== undefined) {
        throw Error('Thickness on loft requires 2D profiles or outline + stages')
      }
      g = ringsToGeometry(rings, false, !input.openEnds)
    } else {
      let sections: { y: number; ring: Pt2[]; crease?: boolean }[]
      if (input.profiles) {
        sections = input.profiles.map((p) => ({
          y: p.y,
          ring: resolveProfile(p.outline),
          crease: p.crease,
        }))
      } else if (input.outline && input.stages) {
        const baseRing = resolveProfile(input.outline)
        const [px, pz] = input.pivot ?? [
          baseRing.reduce((s, p) => s + p[0], 0) / baseRing.length,
          baseRing.reduce((s, p) => s + p[1], 0) / baseRing.length,
        ]
        sections = input.stages.map((st) => {
          const [sx, sz] = Array.isArray(st.scale) ? st.scale : [st.scale ?? 1, st.scale ?? 1]
          const rad = ((st.rotationDegrees ?? 0) * Math.PI) / 180
          const ca = Math.cos(rad),
            sa = Math.sin(rad)
          const [ox, oz] = st.offset ?? [0, 0]
          return {
            y: st.y,
            crease: st.crease,
            ring: baseRing.map(([x, z]): Pt2 => {
              const dx = (x - px) * sx,
                dz = (z - pz) * sz
              return [px + ox + dx * ca - dz * sa, pz + oz + dx * sa + dz * ca]
            }),
          }
        })
      } else {
        throw Error('Loft requires rings, profiles, or outline with stages')
      }

      const count = sections[0]!.ring.length
      if (sections.some((s) => s.ring.length !== count)) {
        throw Error('Loft profiles require matching vertex counts')
      }
      for (let i = 1; i < sections.length; i++) {
        if (sections[i]!.y <= sections[i - 1]!.y) {
          throw Error('Loft elevations must be strictly ascending')
        }
      }
      const firstSign = Math.sign(polygonSignedArea(sections[0]!.ring))
      if (sections.some((s) => Math.sign(polygonSignedArea(s.ring)) !== firstSign)) {
        throw Error('Loft profile winding must stay consistent')
      }
      const sampled = input.smooth ? interpolateSmoothProfiles(sections) : sections
      const to3d = (list: { y: number; ring: Pt2[] }[]) =>
        list.map((s) => s.ring.map(([x, z]) => new Vector3(x, s.y, z)))
      if (input.thickness !== undefined) {
        const inner = sampled.map((s) => ({
          y: s.y,
          ring: offsetPolygon(s.ring, -input.thickness!),
        }))
        g = shellRingsToGeometry(to3d(sampled), to3d(inner), false, Boolean(input.openEnds))
      } else {
        g = ringsToGeometry(to3d(sampled), false, !input.openEnds)
      }
    }
  }
  applyBend(g, input.bendDegrees, input.bendAxis)
  applyTransform(g, input.offset, input.rotationDegrees)
  return g
}

function buildBrush(input: z.infer<typeof solid>): Brush {
  const g = buildSolidGeometry(input)
  const p = g.getAttribute('position')
  if (!p || p.count > 16000) {
    g.dispose()
    throw Error('Solid exceeds vertex budget (16,000)')
  }
  return new Brush(g)
}

function expandArrayInstances(spec: z.infer<typeof arraySpec>): z.infer<typeof instanceSpec>[] {
  if (spec.kind === 'linear') {
    return Array.from({ length: spec.count }, (_, i) => ({
      position: [spec.step[0] * i, spec.step[1] * i, spec.step[2] * i] as [number, number, number],
    }))
  }
  if (spec.kind === 'grid') {
    const out: z.infer<typeof instanceSpec>[] = []
    for (let r = 0; r < spec.rows; r++) {
      for (let c = 0; c < spec.cols; c++) {
        out.push({
          position: [
            spec.stepCol[0] * c + spec.stepRow[0] * r,
            spec.stepCol[1] * c + spec.stepRow[1] * r,
            spec.stepCol[2] * c + spec.stepRow[2] * r,
          ],
        })
      }
    }
    return out
  }
  if (spec.kind === 'radial') {
    const [cx, cy, cz] = spec.center
    return Array.from({ length: spec.count }, (_, i) => {
      const degY = spec.stepDegrees * i
      const rad = (degY * Math.PI) / 180
      const ox = -cx,
        oz = -cz
      return {
        position: [
          cx + ox * Math.cos(rad) - oz * Math.sin(rad) - 0,
          0,
          cz + ox * Math.sin(rad) + oz * Math.cos(rad) - 0,
        ] as [number, number, number],
        rotationDegrees: [0, -degY, 0] as [number, number, number],
      }
    })
  }
  const curve = new CatmullRomCurve3(spec.path.map((p) => new Vector3(...p)))
  const pts = curve.getSpacedPoints(spec.count - 1)
  return pts.map((p, i) => {
    const t = i / (spec.count - 1)
    const tangent = curve.getTangentAt(t)
    const yawDeg = spec.alignToTangent ? (Math.atan2(tangent.x, tangent.z) * 180) / Math.PI : 0
    return {
      position: [p.x, p.y, p.z] as [number, number, number],
      ...(spec.alignToTangent
        ? { rotationDegrees: [0, yawDeg, 0] as [number, number, number] }
        : {}),
    }
  })
}

/**
 * Assign face-normal-consistent 1:1 metre triplanar UVs while splitting ONLY UV seams where
 * adjacent faces map onto different dominant planes. Preserves smooth vertex normals and prevents
 * diagonal texture stretching across sloped lofts, curved sweeps, and Boolean cuts.
 */
function withMetricFaceUvs(geom: BufferGeometry): BufferGeometry {
  if (!geom.getAttribute('normal')) geom.computeVertexNormals()
  const pos = geom.getAttribute('position')
  const norm = geom.getAttribute('normal')
  const srcIndices = geom.index ? geom.index.array : null
  const triCount = srcIndices ? Math.floor(srcIndices.length / 3) : Math.floor(pos.count / 3)

  const outPositions: number[] = []
  const outNormals: number[] = []
  const outUvs: number[] = []
  const outIndices: number[] = []
  const remap = new Map<number, number>()

  const ax = new Vector3(),
    bx = new Vector3(),
    cx = new Vector3(),
    ab = new Vector3(),
    ac = new Vector3(),
    fn = new Vector3()

  for (let t = 0; t < triCount; t++) {
    const i0 = srcIndices ? srcIndices[t * 3]! : t * 3
    const i1 = srcIndices ? srcIndices[t * 3 + 1]! : t * 3 + 1
    const i2 = srcIndices ? srcIndices[t * 3 + 2]! : t * 3 + 2

    ax.fromBufferAttribute(pos, i0)
    bx.fromBufferAttribute(pos, i1)
    cx.fromBufferAttribute(pos, i2)
    ab.subVectors(bx, ax)
    ac.subVectors(cx, ax)
    fn.crossVectors(ab, ac)

    const fx = Math.abs(fn.x),
      fy = Math.abs(fn.y),
      fz = Math.abs(fn.z)
    const plane = fy >= fx && fy >= fz ? 0 : fx >= fz ? 1 : 2

    for (const vi of [i0, i1, i2]) {
      const key = vi * 3 + plane
      let mapped = remap.get(key)
      if (mapped === undefined) {
        mapped = outPositions.length / 3
        remap.set(key, mapped)
        const x = pos.getX(vi),
          y = pos.getY(vi),
          z = pos.getZ(vi)
        outPositions.push(x, y, z)
        outNormals.push(norm.getX(vi), norm.getY(vi), norm.getZ(vi))
        if (plane === 0) outUvs.push(x, -z)
        else if (plane === 1) outUvs.push(z, y)
        else outUvs.push(x, y)
      }
      outIndices.push(mapped)
    }
  }

  const out = new BufferGeometry()
  out.setAttribute('position', new Float32BufferAttribute(outPositions, 3))
  out.setAttribute('normal', new Float32BufferAttribute(outNormals, 3))
  out.setAttribute('uv', new Float32BufferAttribute(outUvs, 2))
  out.setIndex(outIndices)
  out.computeBoundingBox()
  out.computeBoundingSphere()
  return out
}

type CachedFormMesh = {
  positions: number[]
  normals: number[]
  uvs: number[]
  indices: number[]
  doubleSided?: boolean
}

const MAX_FORM_CACHE_ENTRIES = 32
const formGeometryCache = new Map<string, CachedFormMesh>()

export function clearFormGeometryCache() {
  formGeometryCache.clear()
}

function hasValidUvAttribute(geom: BufferGeometry): boolean {
  const pos = geom.getAttribute('position')
  const uv = geom.getAttribute('uv')
  if (!pos || !uv || uv.count !== pos.count || uv.itemSize < 2 || uv.count === 0) return false
  let minU = Infinity
  let maxU = -Infinity
  let minV = Infinity
  let maxV = -Infinity
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i)
    const v = uv.getY(i)
    if (!Number.isFinite(u) || !Number.isFinite(v)) return false
    if (u < minU) minU = u
    if (u > maxU) maxU = u
    if (v < minV) minV = v
    if (v > maxV) maxV = v
  }
  return maxU - minU > 1e-4 || maxV - minV > 1e-4
}

export function compileForm(data: StudioFormInput) {
  const cacheKey = JSON.stringify({
    base: data.base,
    operations: data.operations ?? null,
    array: data.array ?? null,
    instances: data.instances ?? null,
  })
  const cached = formGeometryCache.get(cacheKey)
  if (cached) {
    formGeometryCache.delete(cacheKey)
    formGeometryCache.set(cacheKey, cached)
    return [
      {
        positions: cached.positions.slice(),
        normals: cached.normals.slice(),
        uvs: cached.uvs.slice(),
        indices: cached.indices.slice(),
        color: data.color,
        opacity: data.opacity ?? 1,
        doubleSided: cached.doubleSided,
      },
    ]
  }

  let brush = buildBrush(data.base)
  const evaluator = new Evaluator()
  evaluator.attributes = ['position', 'normal', 'uv']
  evaluator.useGroups = false
  for (const step of data.operations ?? []) {
    const tool = buildBrush(step.solid)
    if (
      brush.geometry.getAttribute('position').count + tool.geometry.getAttribute('position').count >
      24000
    ) {
      brush.geometry.dispose()
      tool.geometry.dispose()
      throw Error('Split this solid into smaller parts')
    }
    const prev = brush.geometry
    brush = evaluator.evaluate(
      brush,
      tool,
      { union: ADDITION, subtract: SUBTRACTION, intersect: INTERSECTION }[step.op],
    )
    prev.dispose()
    tool.geometry.dispose()
  }
  const g = brush.geometry
  const p = g.getAttribute('position')
  if (!p || p.count < 4 || p.count > 40000) {
    g.dispose()
    throw Error('Empty or excessively detailed Boolean result')
  }
  const allowOpen =
    (data.base.kind === 'loft' && Boolean(data.base.openEnds)) ||
    (data.base.kind === 'revolve' && data.base.angleDegrees < 360) ||
    (data.base.kind === 'mesh' && Boolean(data.base.doubleSided))
  if ((data.operations?.length ?? 0) > 0) stripDegenerateTriangles(g)
  validateAndOrientGeometry(g, allowOpen)

  const preserveSourceUvs =
    (data.operations?.length ?? 0) === 0 &&
    (data.base.kind === 'loft' ||
      data.base.kind === 'sweep' ||
      (data.base.kind === 'mesh' && Boolean(data.base.uvs?.length)))

  const copies = data.instances ?? (data.array ? expandArrayInstances(data.array) : null)
  const buildPrimitive = (geom: BufferGeometry) => {
    const keepUvs = preserveSourceUvs && hasValidUvAttribute(geom)
    const mapped = keepUvs ? geom : withMetricFaceUvs(geom)
    try {
      if (!mapped.getAttribute('normal')) mapped.computeVertexNormals()
      const pos = mapped.getAttribute('position')
      const norm = mapped.getAttribute('normal')
      const uv = mapped.getAttribute('uv')
      const indices = mapped.index
        ? Array.from(mapped.index.array)
        : Array.from({ length: pos.count }, (_, idx) => idx)
      const meshData: CachedFormMesh = {
        positions: Array.from(pos.array),
        normals: Array.from(norm.array),
        uvs: Array.from(uv.array),
        indices,
        doubleSided: allowOpen ? true : undefined,
      }
      if (formGeometryCache.size >= MAX_FORM_CACHE_ENTRIES) {
        const oldestKey = formGeometryCache.keys().next().value
        if (oldestKey !== undefined) formGeometryCache.delete(oldestKey)
      }
      formGeometryCache.set(cacheKey, meshData)
      return {
        positions: meshData.positions.slice(),
        normals: meshData.normals.slice(),
        uvs: meshData.uvs.slice(),
        indices: meshData.indices.slice(),
        color: data.color,
        opacity: data.opacity ?? 1,
        doubleSided: meshData.doubleSided,
      }
    } finally {
      if (!keepUvs) mapped.dispose()
    }
  }

  if (!copies || copies.length === 0) {
    const prim = buildPrimitive(g)
    g.dispose()
    return [prim]
  }

  if (copies.length * p.count > 45000) {
    g.dispose()
    throw Error('Repeated form exceeds total vertex budget (45,000)')
  }

  const transformed: BufferGeometry[] = []
  const m = new Matrix4()
  for (const inst of copies) {
    const clone = g.clone()
    const [rx, ry, rz] = inst.rotationDegrees ?? [0, 0, 0]
    const [sx, sy, sz] = Array.isArray(inst.scale)
      ? inst.scale
      : [inst.scale ?? 1, inst.scale ?? 1, inst.scale ?? 1]
    m.compose(
      new Vector3(...inst.position),
      new Quaternion().setFromEuler(
        new Euler((rx * Math.PI) / 180, (ry * Math.PI) / 180, (rz * Math.PI) / 180),
      ),
      new Vector3(sx, sy, sz),
    )
    clone.applyMatrix4(m)
    transformed.push(clone)
  }
  g.dispose()
  const merged = mergeBufferGeometries(transformed)
  for (const t of transformed) t.dispose()
  const prim = buildPrimitive(merged)
  merged.dispose()
  return [prim]
}
