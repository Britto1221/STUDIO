import { expect, test } from 'bun:test'
import {
  applySceneOperationPatch,
  getSceneDocument,
  subscribeSceneCommits,
  useScene,
} from '@pascal-app/core'
import { sceneViewBounds } from '@pascal-app/core/agent-operations'
import { expand, formatStageError, prepare, stage } from './studio-engine'
import { clearFormGeometryCache, compileForm, forms } from './studio-forms'
import {
  advancePlanTasks,
  architecturalPlanSchema,
  evaluateQualityGates,
  type PersistedArchitecturalSpec,
  summarizePlanContext,
} from './studio-plan'
import { generate, instructions } from './studio-provider'
import { reconcile } from './studio-readings'
import { parseRestoreEntries, persistedSpecSchema, studioRootKey } from './studio-storage'
import { frame, localViews, views } from './studio-views'

const points = [
  [0, 0],
  [9, 0],
  [9, 6],
  [0, 6],
]
const walls = points.map((start, i) => ({
  id: 'wall' + i,
  start,
  end: points[(i + 1) % 4],
  height: 3,
  thickness: 0.2,
  colorOutside: '#dac5aa',
  ...(i === 0
    ? {
        openingRows: [
          {
            count: 3,
            step: 3,
            opening: {
              kind: 'window',
              type: 'casement',
              along: 1.5,
              width: 1.3,
              height: 1.4,
              sill: 0.8,
            },
          },
        ],
      }
    : {}),
  ...(i === 1
    ? { openings: [{ kind: 'door', type: 'hinged', along: 3, width: 1, height: 2.2 }] }
    : {}),
  ...(i === 2 ? { through: [4.5, 6.8] } : {}),
}))
const payload = {
  levels: [
    {
      name: 'Ground',
      walls,
      rooms: [{ name: 'Gallery', seed: [3, 3] }],
      columnRows: [
        {
          count: 3,
          step: [3, 0],
          column: { position: [1.5, -1], height: 3, width: 0.25, shape: 'round' },
        },
      ],
    },
  ],
  roof: { segments: [{ center: [4.5, 3.4], width: 9, depth: 6.8, roofType: 'hip', pitch: 25 }] },
}
const plan = { tool: 'author_scene', input: { payload }, message: 'Fixture', more: false }
test('authoring produces editable curved geometry, hosted openings and a native roof in one patch', () => {
  useScene.getState().unloadScene()
  useScene.getState().loadScene()
  const before = getSceneDocument()
  const proposal = prepare(before, null, plan, 'test')
  expect(getSceneDocument()).toEqual(before)
  expect(proposal.patch).toBeTruthy()
  const origins: string[] = []
  const stop = subscribeSceneCommits((commit) => origins.push(commit.origin))
  try {
    expect(applySceneOperationPatch(proposal.patch!, { undoable: true, localEdit: true })).toBe(
      true,
    )
  } finally {
    stop()
  }
  expect(origins).toContain('local')
  const doc = getSceneDocument()
  const nodes = Object.values(doc.nodes)
  expect(nodes.filter((n) => n.type === 'window')).toHaveLength(3)
  expect(nodes.filter((n) => n.type === 'column')).toHaveLength(3)
  expect(nodes.some((n) => n.type === 'wall' && Math.abs(n.curveOffset ?? 0) > 0.7)).toBe(true)
  expect(nodes.some((n) => n.type === 'roof')).toBe(true)
  const bounds = sceneViewBounds(
    Object.fromEntries(nodes.filter((n) => n.type !== 'roof').map((n) => [n.id, n])),
  )
  expect(bounds.min[2]).toBeLessThan(-1)
  expect(bounds.max[2]).toBeCloseTo(6.8, 2)
  expect(() => prepare(doc, null, plan, 'again')).toThrow()
  expect(frame(doc, 'plan').interior?.levelId).toBe(
    nodes.find((n) => n.type === 'level' && n.level === 0)?.id,
  )
  expect(frame(doc, 'exploded').presentation?.mode).toBe('exploded')
  const poses = views.map((view) => frame(doc, view))
  expect(new Set(poses.map((p) => JSON.stringify(p))).size).toBe(views.length)
  expect(getSceneDocument()).toEqual(doc)
  useScene.temporal.getState().undo()
  expect(getSceneDocument().nodes).toEqual(before.nodes)
  useScene.temporal.getState().redo()
  expect(getSceneDocument().nodes).toEqual(doc.nodes)
})
test('rejected stages leave the document unchanged', () => {
  const before = getSceneDocument()
  for (const input of [
    { payload, replace: true },
    { payload: { levels: [{ name: 'x', walls: [{ code: 'no' }] }] } },
    { payload, force: true },
  ])
    expect(() => prepare(before, null, { ...plan, input }, 'test')).toThrow()
  expect(() =>
    prepare(
      before,
      null,
      {
        ...plan,
        tool: 'run_batch',
        input: { calls: [{ tool: 'delete_node', input: { id: 'bad' } }] },
      },
      'test',
    ),
  ).toThrow()
  expect(getSceneDocument()).toEqual(before)
})
test('array math and limits', () => {
  const level = expand(payload).levels[0]!
  expect(level.walls?.[0]?.openings?.map((w) => w.along)).toEqual([1.5, 4.5, 7.5])
  expect(level.columns?.map((c) => c.position)).toEqual([
    [1.5, -1],
    [4.5, -1],
    [7.5, -1],
  ])
  expect(() =>
    expand(JSON.parse(JSON.stringify(payload).replace('"count":3', '"count":5000'))),
  ).toThrow()
})
test('camera instructions are routed without provider calls', () => {
  for (const name of views) expect(localViews('Show the ' + name + ' view')).toEqual([name])
  expect(localViews('Export all four elevations')).toHaveLength(4)
  expect(localViews('add an arch to the rear elevation')).toBeNull()
})
test('real tool contracts and local endpoint boundary', async () => {
  const guide = instructions('reconstruct and plant a tree', '')
  for (const name of ['through', 'columnRows', 'add_tree', 'author_scene', 'create_stair'])
    expect(guide).toContain(name)
  expect(
    (await generate(new Request('http://localhost:3002/api/studio', { method: 'POST' }))).status,
  ).toBe(403)
})

test('conflicting drawing anchors stop execution but compatible rounding is preserved', () => {
  const a = { key: 'width', reading: '9.00', source: 0, view: 'plan' as const, precision: 0.1 }
  expect(reconcile([a, { ...a, source: 1, reading: '9.04' }])).toEqual([])
  expect(() =>
    prepare(
      getSceneDocument(),
      null,
      { ...plan, readings: [a, { ...a, source: 1, reading: '10' }] },
      'conflict',
    ),
  ).toThrow('Conflicting drawings')
})
test('local batch rejects unsupported tools even on valid graphs', () => {
  const before = getSceneDocument()
  for (const tool of ['add_object', 'delete_node', 'clear_scene', 'apply_patch']) {
    expect(() =>
      prepare(
        before,
        null,
        { ...plan, tool: 'run_batch', input: { calls: [{ tool, input: {} }] } },
        tool,
      ),
    ).toThrow()
  }
  expect(getSceneDocument()).toEqual(before)
})
test('incomplete response cannot be applied', () => {
  expect(stage.safeParse({ tool: 'create_room', input: {} }).success).toBe(false)
})
test('two storeys and an atomic batch use stable native references', () => {
  useScene.getState().unloadScene()
  useScene.getState().loadScene()
  const base = getSceneDocument()
  const upper = {
    ...payload.levels[0],
    name: 'Upper',
    elevation: 3.2,
    columnRows: [],
    walls: walls.map((w) => ({ ...w, id: 'upper-' + w.id, openings: [] })),
  }
  const multi = prepare(
    base,
    null,
    { ...plan, input: { payload: { ...payload, levels: [...payload.levels, upper] } } },
    'multi',
  )
  expect(applySceneOperationPatch(multi.patch!, { localEdit: true, undoable: true })).toBe(true)
  const doc = getSceneDocument()
  const nodes = Object.values(doc.nodes)
  expect(nodes.filter((n) => n.type === 'wall')).toHaveLength(8)
  const levels = nodes.filter(
    (n) => n.type === 'level' && ['Ground', 'Upper'].includes(n.name ?? ''),
  )
  expect(levels).toHaveLength(2)
  const calls = levels.map((level) => ({ tool: 'get_walls', input: { levelId: level.id } }))
  const reads = prepare(doc, null, { ...plan, tool: 'run_batch', input: { calls } }, 'read')
  expect(reads.result.applied).toBe(2)
  expect(reads.patch).toBeNull()
  expect(getSceneDocument()).toEqual(doc)
})
test('radial colonnades and two-axis grids expand to distinct native columns', () => {
  const column = { position: [2, 0], height: 3, width: 0.2, shape: 'round' }
  const arc = { column, count: 4, center: [0, 0], stepDegrees: 90 }
  const floor = {
    name: 'Hall',
    columnArcs: [arc],
    columnRows: [
      {
        column: { ...column, position: [10, 10] },
        count: 3,
        step: [3, 0],
        repeat: { offset: [0, 4], rows: 2 },
      },
    ],
  }
  const cols = expand({ levels: [floor] }).levels[0]!.columns!
  expect(cols.length).toBe(10)
  expect(cols[5]?.position).toEqual([16, 14])
  expect(cols[7]?.position[1]).toBeCloseTo(2)
  expect(() => expand({ levels: [{ name: 'Hall', columnArcs: [{ ...arc, count: 5 }] }] })).toThrow()
})
test('ordinary view language stays local', () => {
  for (const [command, name] of Object.entries({
    'Show the rear.': 'rear',
    'Render the left side.': 'left',
    'Give me the top view.': 'top',
    'Show a sectional perspective.': 'section perspective',
    'Export this camera angle.': 'current',
  }))
    expect(localViews(command)).toEqual([name])
  expect(localViews('Generate all four elevations.')).toEqual(['front', 'rear', 'left', 'right'])
})
test('a rotated tapered upper floor and angled screen compile into native walls', () => {
  const base = { offset: [0, 0], rotationDegrees: 0, scale: [1, 1], height: 3, finish: '#ddddee' }
  const fins = {
    id: 'shade',
    start: [0, -1],
    end: [5, -1],
    height: 3,
    thickness: 0.12,
    depth: 0.6,
    angleDegrees: 15,
    finish: '#a88352',
    count: 6,
  }
  const shape = {
    id: 'wing',
    startLevel: 0,
    outline: [
      [0, 0],
      [6, 0],
      [6, 4],
      [3, 5],
      [0, 4],
    ],
    pivot: [0, 0],
    thickness: 0.2,
    glazedEdges: [1],
    floors: [
      {
        ...base,
        openings: [
          { edge: 0, opening: { kind: 'door', type: 'hinged', width: 1, height: 2.2, along: 3 } },
        ],
      },
      { ...base, scale: [0.8, 1], rotationDegrees: 90, offset: [6, 0] },
    ],
  }
  const levels = [{ name: 'Base', finScreens: [fins] }, { name: 'Upper' }]
  const result = expand({ levels, envelopes: [shape] })
  expect(result.levels[0]?.walls).toHaveLength(11)
  expect(result.levels[0]?.walls?.[0]?.openings?.[0]?.kind).toBe('door')
  expect(() => expand({ levels, envelopes: [{ ...shape, glazedEdges: [0] }] })).toThrow(
    'solid edge',
  )
  expect(result.levels[1]?.walls?.[1]?.start[1]).toBeCloseTo(4.8)
  expect(result.levels[1]?.walls?.[1]?.curtain?.spacing).toBe(1.35)
  expect(() => expand({ levels, envelopes: [{ ...shape, startLevel: 1 }] })).toThrow(
    'declared levels',
  )
  expect(() =>
    expand({ levels: [{ name: 'Base', finScreens: [{ ...fins, count: 100 }] }] }),
  ).toThrow('clearance')
})
test('custom solids attach to the native level, cut voids and update in place', () => {
  useScene.getState().unloadScene()
  useScene.getState().loadScene()
  const doc = getSceneDocument()
  const level = Object.values(doc.nodes).find((n) => n.type === 'level')!
  const box = (r: number, h: number) => ({
    kind: 'loft',
    rings: [-h, h].map((y) => [
      [-r, y, -r],
      [r, y, -r],
      [r, y, r],
      [-r, y, r],
    ]),
  })
  const input = {
    name: 'Canopy',
    levelId: level.id,
    color: '#ffbb22',
    base: box(3, 1),
    operations: [{ op: 'subtract', solid: box(1, 2) }],
  }
  const make = (args: unknown) =>
    prepare(
      getSceneDocument(),
      level.id,
      { tool: 'architectural_form', input: args, message: 'Canopy', more: false },
      'form',
    )
  const op = make(input)
  expect(op.patch).toBeTruthy()
  expect(applySceneOperationPatch(op.patch!, { undoable: true, localEdit: true })).toBe(true)
  const nodeId = String(op.result.id)
  expect(getSceneDocument().nodes[nodeId]?.type).toBe('imported-mesh')
  const sweep = {
    kind: 'sweep',
    path: [
      [0, 0, 0],
      [1, 2, 0],
      [2, 2, 1],
    ],
    profile: [
      [-0.1, -0.1],
      [0.1, -0.1],
      [0.1, 0.1],
      [-0.1, 0.1],
    ],
    segments: 10,
  }
  const edit = make({ ...input, nodeId, base: sweep, operations: [] })
  expect(edit.patch?.nodeUpdates.length).toBeGreaterThan(0)
  expect(edit.result.id).toBe(nodeId)
  expect(() => make({ ...input, nodeId: level.id })).toThrow()
})

test('general-purpose forms compile extrude, smooth loft, parallel-transport sweep, revolve, arrays, materials and bounds', () => {
  useScene.getState().unloadScene()
  useScene.getState().loadScene()
  const doc = getSceneDocument()
  const level = Object.values(doc.nodes).find((n) => n.type === 'level')!
  const make = (args: unknown) =>
    prepare(
      getSceneDocument(),
      level.id,
      { tool: 'architectural_form', input: args, message: 'Form', more: false },
      'form-rich',
    )

  // 1. Tapered twisted hollow extrusion with arc outline + materialPreset
  const tower = make({
    name: 'Twisted Shell',
    levelId: level.id,
    color: '#d8d2c4',
    materialPreset: 'library:wood-finewood27',
    position: [4, 0, 2],
    rotationDegrees: [0, 45, 0],
    base: {
      kind: 'extrude',
      outline: { curve: 'ellipse', rx: 2.5, ry: 1.8, segments: 16 },
      height: 6,
      taper: [0.7, 0.85],
      twistDegrees: 45,
      thickness: 0.25,
      steps: 8,
    },
    operations: [],
  })
  expect(applySceneOperationPatch(tower.patch!, { undoable: true, localEdit: true })).toBe(true)
  const towerId = String(tower.result.id)
  const towerNode = getSceneDocument().nodes[towerId]
  expect(towerNode?.type).toBe('imported-mesh')
  if (towerNode?.type === 'imported-mesh') {
    expect(towerNode.materialPreset).toBe('library:wood-finewood27')
    expect(towerNode.slots?.surface).toBe('library:wood-finewood27')
    expect(towerNode.primitives[0]?.uvs?.length).toBe(
      (towerNode.primitives[0]!.positions.length / 3) * 2,
    )
  }

  // Camera bounds must include placed/rotated imported-mesh
  const bounds = sceneViewBounds(getSceneDocument().nodes)
  expect(bounds.max[1]).toBeGreaterThanOrEqual(6)
  expect(bounds.max[0]).toBeGreaterThan(5)

  // Paint tool works natively on imported-mesh
  const painted = prepare(
    getSceneDocument(),
    level.id,
    {
      tool: 'paint',
      input: { targets: [towerId], material: 'library:preset-white' },
      message: 'Paint form',
      more: false,
    },
    'paint-form',
  )
  expect(applySceneOperationPatch(painted.patch!, { undoable: true, localEdit: true })).toBe(true)
  const afterPaint = getSceneDocument().nodes[towerId]
  if (afterPaint?.type === 'imported-mesh') {
    expect(afterPaint.slots?.surface).toBe('library:preset-white')
  }

  // 2. Smooth loft with stages + union/intersect CSG + revolve dome + radial array
  const loftDome = make({
    name: 'Ribbed Vault',
    levelId: level.id,
    color: '#c8bfb0',
    base: {
      kind: 'revolve',
      profile: [
        [3.0, 0],
        [2.7, 1.5],
        [1.5, 2.8],
        [0.2, 3.2],
      ],
      angleDegrees: 360,
      segments: 16,
      thickness: 0.2,
    },
    operations: [
      {
        op: 'union',
        solid: {
          kind: 'loft',
          outline: [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ],
          stages: [
            { y: -0.5, scale: 1 },
            { y: 1.5, scale: [1.3, 0.8], rotationDegrees: 20 },
            { y: 3.5, scale: 0.7, offset: [0.3, 0] },
          ],
          smooth: true,
        },
      },
    ],
  })
  expect(loftDome.patch).toBeTruthy()

  // 3. Linear fin array from tapered sweep
  const finArray = make({
    name: 'Curved Fins',
    levelId: level.id,
    color: '#a88352',
    base: {
      kind: 'sweep',
      path: [
        [0, 0, 0],
        [0, 1.5, 0.3],
        [0, 3, 0],
      ],
      profile: [
        [-0.04, -0.2],
        [0.04, -0.2],
        [0.04, 0.2],
        [-0.04, 0.2],
      ],
      segments: 8,
      endScale: [1, 0.6],
      twistDegrees: 25,
    },
    operations: [],
    array: { kind: 'linear', count: 5, step: [0.6, 0, 0] },
  })
  expect(finArray.patch).toBeTruthy()

  // 4. Undo / redo & JSON roundtrip coherence
  const snapshot = JSON.parse(JSON.stringify(getSceneDocument()))
  expect(snapshot.nodes[towerId]?.metadata?.studioForm?.name).toBe('Twisted Shell')
  useScene.temporal.getState().undo()
  useScene.temporal.getState().redo()
  expect(getSceneDocument().nodes[towerId]?.type).toBe('imported-mesh')
})

test('invalid and degenerate custom forms reject without mutating scene', () => {
  useScene.getState().unloadScene()
  useScene.getState().loadScene()
  const before = getSceneDocument()
  const level = Object.values(before.nodes).find((n) => n.type === 'level')!
  const bad = (args: unknown) =>
    expect(() =>
      prepare(
        before,
        level.id,
        { tool: 'architectural_form', input: args, message: 'Bad', more: false },
        'bad-form',
      ),
    ).toThrow()

  // Self-intersecting bowtie polygon
  bad({
    name: 'Bowtie',
    levelId: level.id,
    color: '#ffffff',
    base: {
      kind: 'extrude',
      outline: [
        [0, 0],
        [2, 2],
        [2, 0],
        [0, 2],
      ],
      height: 2,
    },
  })
  // Collapsed edge
  bad({
    name: 'Collapsed',
    levelId: level.id,
    color: '#ffffff',
    base: {
      kind: 'extrude',
      outline: [
        [0, 0],
        [0, 0],
        [2, 0],
        [0, 2],
      ],
      height: 2,
    },
  })
  // Invalid levelId
  bad({
    name: 'MissingLevel',
    levelId: 'level_missing',
    color: '#ffffff',
    base: {
      kind: 'extrude',
      outline: [
        [0, 0],
        [2, 0],
        [2, 2],
      ],
      height: 2,
    },
  })
  // Empty Boolean subtraction (tool completely engulfs base)
  bad({
    name: 'EmptyBool',
    levelId: level.id,
    color: '#ffffff',
    base: {
      kind: 'extrude',
      outline: [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ],
      height: 1,
    },
    operations: [
      {
        op: 'subtract',
        solid: {
          kind: 'extrude',
          outline: [
            [-5, -5],
            [5, -5],
            [5, 5],
            [-5, 5],
          ],
          height: 5,
          offset: [0, -1, 0],
        },
      },
    ],
  })
  // Non-ascending loft elevations
  bad({
    name: 'BadLoft',
    levelId: level.id,
    color: '#ffffff',
    base: {
      kind: 'loft',
      profiles: [
        {
          y: 2,
          outline: [
            [0, 0],
            [1, 0],
            [1, 1],
          ],
        },
        {
          y: 1,
          outline: [
            [0, 0],
            [1, 0],
            [1, 1],
          ],
        },
      ],
    },
  })
  expect(getSceneDocument()).toEqual(before)
})

test('envelope slabs, parapets, balconies and louvered canopies expand into native architectural assemblies', () => {
  useScene.getState().unloadScene()
  useScene.getState().loadScene()
  const rawPayload = {
    levels: [
      {
        name: 'Ground',
        elevation: 0,
        balconies: [
          {
            name: 'South Terrace',
            polygon: [
              [0, 6],
              [6, 6],
              [6, 8.5],
              [0, 8.5],
            ],
            thickness: 0.22,
            top: 0.1,
            finish: '#c4bcb0',
            skipRailingEdges: [0],
            railingHeight: 1.05,
            railingColor: '#2a2a2a',
          },
        ],
        canopies: [
          {
            id: 'entry_canopy',
            start: [1, 0],
            end: [5, 0],
            depth: 1.8,
            elevation: 2.9,
            thickness: 0.12,
            louverCount: 6,
            louverThickness: 0.06,
            finish: '#3a3530',
          },
        ],
      },
      { name: 'Upper', elevation: 3.4 },
      { name: 'Roof', elevation: 6.8 },
    ],
    envelopes: [
      {
        id: 'villa',
        outline: [
          [0, 0],
          [8, 0],
          [8, 6],
          [0, 6],
        ],
        pivot: [4, 3],
        startLevel: 0,
        thickness: 0.24,
        glazedEdges: [2],
        curtainSpacing: 1.5,
        curtainFrameColor: '#1f2428',
        slabs: true,
        parapetHeight: 0.9,
        parapetFinish: '#d9d4cb',
        floors: [
          {
            offset: [0, 0],
            rotationDegrees: 0,
            scale: [1, 1],
            height: 3.2,
            finish: '#e8e2d8',
            interiorFinish: '#f5f2ec',
            slabOverhang: 0.35,
          },
          {
            offset: [0.4, 0],
            rotationDegrees: 5,
            scale: [0.95, 0.95],
            height: 3.1,
            finish: '#dcd5ca',
            railingEdges: [0, 1],
          },
        ],
      },
    ],
  }

  const expanded = expand(rawPayload)
  expect(expanded.levels[0]!.slabs!.length).toBeGreaterThanOrEqual(9)
  expect(expanded.levels[2]!.walls).toHaveLength(4)
  expect(expanded.levels[2]!.slabs).toHaveLength(1)

  const applied = prepare(
    getSceneDocument(),
    null,
    { tool: 'author_scene', input: { payload: rawPayload }, message: 'built villa', more: false },
    'envelope detailing',
  )
  applySceneOperationPatch(applied.patch!)
  const nodes = Object.values(getSceneDocument().nodes)
  expect(nodes.some((n) => n.type === 'slab' && n.name === 'South Terrace')).toBe(true)
  expect(nodes.some((n) => n.type === 'slab' && n.name === 'entry_canopy louver 1')).toBe(true)
  expect(
    nodes.some(
      (n) =>
        n.type === 'wall' && n.wallType === 'curtain' && n.curtainWall?.columns?.spacing === 1.5,
    ),
  ).toBe(true)
})

test('formatStageError summarizes schema failures concisely while preserving details', () => {
  const raw = JSON.stringify([
    {
      code: 'invalid_type',
      path: ['trees'],
      message: 'Invalid input: expected array, received undefined',
    },
    { code: 'unrecognized_keys', keys: ['levelId', 'position', 'preset'], path: [] },
  ])
  const formatted = formatStageError('add_tree', Error(raw))
  expect(formatted.summary).toContain('add_tree rejected')
  expect(formatted.summary).toContain('unsupported fields: levelId, position, preset')
  expect(formatted.summary).toContain('trees')
  expect(formatted.summary).not.toContain('"code"')
  expect(formatted.detail).toContain('unrecognized_keys')
})

test('rooms with balconies, parapets and custom PBR forms avoid false stair/door/slab-overlap findings', () => {
  useScene.getState().unloadScene()
  useScene.getState().loadScene()
  const applied = prepare(
    getSceneDocument(),
    null,
    {
      tool: 'author_scene',
      input: {
        payload: {
          levels: [
            {
              name: 'Ground',
              elevation: 0,
              rooms: [{ name: 'Gallery', seed: [4, 3] }],
              balconies: [
                {
                  name: 'South Terrace',
                  polygon: [
                    [0, 6],
                    [8, 6],
                    [8, 8.6],
                    [0, 8.6],
                  ],
                  thickness: 0.2,
                  top: 0,
                  finish: '#b8aa96',
                  skipRailingEdges: [0],
                },
              ],
            },
            { name: 'Roof', elevation: 3.4 },
          ],
          envelopes: [
            {
              id: 'gallery',
              outline: [
                [0, 0],
                [8, 0],
                [8, 6],
                [0, 6],
              ],
              pivot: [4, 3],
              startLevel: 0,
              thickness: 0.24,
              glazedEdges: [2],
              slabs: true,
              parapetHeight: 0.7,
              floors: [
                {
                  offset: [0, 0],
                  rotationDegrees: 0,
                  scale: [1, 1],
                  height: 3.4,
                  finish: '#e5dfd5',
                  openings: [
                    {
                      edge: 0,
                      opening: {
                        kind: 'door',
                        type: 'french',
                        along: 4,
                        width: 1.8,
                        height: 2.4,
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
      message: 'gallery shell',
      more: false,
    },
    'clean gallery envelope',
  )
  expect(applied.findings.join(' ')).not.toMatch(
    /no doors|no stair|share .* at the same top elevation/i,
  )
  applySceneOperationPatch(applied.patch!)

  const level = Object.values(getSceneDocument().nodes).find((n) => n.type === 'level')!
  const pbrForm = prepare(
    getSceneDocument(),
    level.id,
    {
      tool: 'architectural_form',
      input: {
        levelId: level.id,
        name: 'Vault Rib',
        color: '#8c6239',
        roughness: 0.35,
        metalness: 0.85,
        base: {
          kind: 'sweep',
          profile: [
            [-0.2, -0.15],
            [0.2, -0.15],
            [0.15, 0.15],
            [-0.15, 0.15],
          ],
          path: [
            [0, 0.2, 0],
            [2, 1.5, 0],
            [4, 0.2, 0],
          ],
          endScale: 0.8,
          twistDegrees: 15,
        },
      },
      message: 'vault rib',
      more: false,
    },
    'vault rib form',
  )
  applySceneOperationPatch(pbrForm.patch!)
  const node = Object.values(getSceneDocument().nodes).find((n) => n.type === 'imported-mesh')!
  expect(node.type === 'imported-mesh' && node.material?.properties?.roughness).toBeCloseTo(0.35, 3)
  expect(node.type === 'imported-mesh' && node.material?.properties?.metalness).toBeCloseTo(0.85, 3)
  expect(node.type === 'imported-mesh' && node.primitives[0]!.uvs!.length).toBeGreaterThan(0)
})

test('plan_architecture persists spec without mutating scene, quality gates catch missing details, and mode prompts specialize', () => {
  expect(instructions('review courtyard gallery', '', 'Inspect')).toContain('MODE = INSPECT')
  expect(instructions('improve facade', '', 'Refine')).toContain('MODE = REFINE')
  expect(instructions('design cantilevered gallery', '', 'Design')).toContain('plan_architecture')

  useScene.getState().unloadScene()
  useScene.getState().loadScene()
  const before = getSceneDocument()
  const planProposal = prepare(
    before,
    null,
    {
      tool: 'plan_architecture',
      input: {
        mode: 'Design',
        typology: 'Cantilevered Cultural Gallery',
        concept:
          'Two shifted travertine and plaster volumes sheltered by a sculpted oculus lantern and bronze terrace arcade.',
        designLanguage: 'Contemporary tectonic concrete, travertine, bronze, and warm timber fins',
        principles: ['tectonics', 'hierarchy', 'courtyard-organisation', 'solid-and-void'],
        programme: ['Sculpture Hall', 'Upper Loft', 'Courtyard Terrace'],
        proportions: '11m x 7m plinth supporting rotated 86% cantilevered loft',
        circulationStrategy: 'Straight gallery stair linking double-height hall to upper loft',
        structuralExpression: 'Travertine portico colonnade and cantilevered upper box',
        facadeStrategy:
          'Curtain courtyard glazing balanced with timber brise-soleil and window hoods',
        roofGeometry: 'Parapet cap crowned by lofted plaster oculus lantern',
        materialPalette: [
          { element: 'Primary walls', material: 'library:concrete-plaster' },
          { element: 'Upper loft', material: 'library:flooring-travertine001' },
        ],
        primaryForms: [
          {
            name: 'Clerestory Oculus Shell',
            role: 'roof',
            method: 'loft',
            purpose: 'Daylight oculus vault',
          },
        ],
        anchors: [{ label: 'Footprint', value: '11m x 7m', basis: 'confirmed' }],
        tasks: [
          {
            id: 't1',
            phase: 'spatial',
            title: 'Build two-storey envelope',
            tool: 'author_scene',
            dependsOn: [],
          },
          {
            id: 't2',
            phase: 'geometry',
            title: 'Add sculpted oculus shell',
            tool: 'architectural_form',
            dependsOn: ['t1'],
          },
        ],
      },
      message: 'Established gallery plan',
      more: true,
    },
    'plan_1',
  )
  expect(planProposal.patch).toBeUndefined()
  expect(getSceneDocument()).toEqual(before)

  let spec: PersistedArchitecturalSpec = {
    plan: planProposal.result.plan as PersistedArchitecturalSpec['plan'],
    sceneRevision: 'rev0',
    updatedAt: '2026-12-17T00:00:00.000Z',
  }
  expect(summarizePlanContext(spec)).toContain('Cantilevered Cultural Gallery')

  const emptyEval = evaluateQualityGates(
    before,
    spec,
    'Design a cantilevered gallery with oculus shell',
    [],
  )
  expect(emptyEval.passed).toBe(false)
  expect(emptyEval.blockingIssues.join(' ')).toMatch(/no primary wall|planned|oculus/i)

  const expanded = expand({
    levels: [
      {
        name: 'Ground',
        elevation: 0,
        planters: [
          {
            name: 'Entry Planter',
            polygon: [
              [0.5, -1.2],
              [2.5, -1.2],
              [2.5, -0.4],
              [0.5, -0.4],
            ],
            height: 0.45,
            finish: 'library:flooring-wallstone1',
          },
        ],
        bayHoods: [
          {
            id: 'south_hood',
            start: [2.0, 0],
            end: [5.0, 0],
            elevation: 2.75,
            depth: 0.55,
            finish: 'library:metal-bronze',
          },
        ],
      },
    ],
  })
  expect(expanded.levels[0]?.slabs?.some((s) => s.name === 'Entry Planter')).toBe(true)
  expect(expanded.levels[0]?.slabs?.some((s) => s.name === 'south_hood hood')).toBe(true)

  spec = advancePlanTasks(spec, 'author_scene', ['level_0'], 'rev1')
  expect(spec.plan.tasks[0]?.status).toBe('done')
  expect(spec.plan.tasks[1]?.status).toBe('pending')

  const bent = compileForm(
    forms.parse({
      levelId: Object.values(before.nodes).find((n) => n.type === 'level')!.id,
      name: 'Bent Screen Arch',
      color: '#8c6239',
      base: {
        kind: 'extrude',
        outline: [
          [-3, -0.12],
          [3, -0.12],
          [3, 0.12],
          [-3, 0.12],
        ],
        height: 2.8,
        bendDegrees: 45,
        bendAxis: 'y',
      },
    }),
  )
  expect(bent[0]!.positions.length).toBeGreaterThan(24)
  expect(bent[0]!.uvs!.length).toBeGreaterThan(0)
})

test('advancePlanTasks tracks dependencies, failures, same-op tasks, run_batch, and inspect quality gates', () => {
  let spec: PersistedArchitecturalSpec = {
    plan: architecturalPlanSchema.parse({
      mode: 'Design',
      typology: 'Gallery',
      concept: 'Twin pavilion',
      designLanguage: 'Stone and bronze',
      principles: ['hierarchy'],
      programme: ['Gallery Hall'],
      proportions: '12m x 8m',
      circulationStrategy: 'Linear spine',
      structuralExpression: 'Colonnade',
      facadeStrategy: 'Deep louvers',
      roofGeometry: 'Flat roof with oculus',
      materialPalette: [{ element: 'Walls', material: 'library:concrete-plaster' }],
      primaryForms: [
        { name: 'Main Hall', role: 'envelope', method: 'native', purpose: 'Enclosure' },
      ],
      tasks: [
        {
          id: 't1',
          phase: 'spatial',
          title: 'Primary shell',
          tool: 'author_scene',
          dependsOn: [],
          targets: ['wall_1'],
          status: 'pending',
        },
        {
          id: 't2',
          phase: 'geometry',
          title: 'Gallery wing',
          tool: 'author_scene',
          dependsOn: ['t1'],
          targets: ['wall_2'],
          status: 'pending',
        },
        {
          id: 't3',
          phase: 'refinement',
          title: 'Verify geometry',
          tool: 'verify_scene',
          dependsOn: ['t2'],
          targets: [],
          status: 'pending',
        },
      ],
    }),
    sceneRevision: 'rev0',
    updatedAt: '2026-12-17T00:00:00.000Z',
  }

  // Failed call leaves all tasks pending even if tool matches.
  spec = advancePlanTasks(spec, 'author_scene', ['wall_1'], 'rev0', { ok: false })
  expect(spec.plan.tasks.map((t) => t.status)).toEqual(['pending', 'pending', 'pending'])

  // Succeeding on t1 does NOT mark t2 complete even though both use author_scene.
  spec = advancePlanTasks(spec, 'author_scene', ['wall_1'], 'rev1', { ok: true })
  expect(spec.plan.tasks[0]?.status).toBe('done')
  expect(spec.plan.tasks[1]?.status).toBe('pending')
  expect(spec.plan.tasks[2]?.status).toBe('pending')

  // run_batch subCalls advance t2 when its dependency t1 is satisfied and targets overlap.
  spec = advancePlanTasks(spec, 'run_batch', ['wall_2'], 'rev2', {
    ok: true,
    subCalls: [{ tool: 'author_scene', ok: true, producedIds: ['wall_2'] }],
  })
  expect(spec.plan.tasks[1]?.status).toBe('done')
  expect(spec.plan.tasks[2]?.status).toBe('pending')

  const inspectDoc = { rootNodeIds: [], nodes: {} } as never
  const gates = evaluateQualityGates(
    inspectDoc,
    spec,
    'Inspect',
    ['Upper Gallery cannot be reached: no door'],
    ['Roof edge silhouette needs crisp coping'],
  )
  expect(gates.unresolvedTechnical).toContain('Upper Gallery cannot be reached: no door')
  expect(gates.visualObservations).toEqual(['Roof edge silhouette needs crisp coping'])
  expect(gates.blockingIssues).toContain('Upper Gallery cannot be reached: no door')
  expect(gates.passed).toBe(false)
})

test('compileForm preserves explicit mesh UVs and caches geometry across material-only changes', () => {
  clearFormGeometryCache()
  const parsed = forms.parse({
    levelId: 'level_0',
    name: 'Explicit UV Quad',
    color: '#d8d0c2',
    opacity: 1,
    base: {
      kind: 'mesh',
      doubleSided: true,
      vertices: [
        [0, 0, 0],
        [4, 0, 0],
        [4, 3, 0],
        [0, 3, 0],
      ],
      indices: [0, 1, 2, 0, 2, 3],
      uvs: [
        [0.125, 0.25],
        [0.875, 0.25],
        [0.875, 0.75],
        [0.125, 0.75],
      ],
    },
  })

  const first = compileForm(parsed)
  expect(Array.from(first[0]!.uvs!)).toEqual([0.125, 0.25, 0.875, 0.25, 0.875, 0.75, 0.125, 0.75])

  const recolored = compileForm({ ...parsed, color: '#8f4f32', opacity: 0.75 })
  expect(recolored[0]!.color).toBe('#8f4f32')
  expect(recolored[0]!.opacity).toBe(0.75)
  expect(recolored[0]!.uvs).toEqual(first[0]!.uvs)
  expect(recolored[0]!.positions).toEqual(first[0]!.positions)
})

test('studioRootKey scopes owner storage and parseRestoreEntries validates :spec backups', () => {
  expect(studioRootKey('scene-1', 'user-a')).toBe('studio:u:user-a:scene-1')
  expect(studioRootKey('scene-1', 'user-b')).toBe('studio:u:user-b:scene-1')
  expect(studioRootKey('scene-1', null)).toBe('studio:scene-1')

  const validSpec = persistedSpecSchema.parse({
    plan: architecturalPlanSchema.parse({
      mode: 'Design',
      typology: 'Courtyard House',
      concept: 'Cloister',
      designLanguage: 'Limestone and timber',
      principles: ['symmetry'],
      programme: ['Living Room', 'Courtyard'],
      proportions: '14m x 14m',
      circulationStrategy: 'Perimeter loggia',
      structuralExpression: 'Load-bearing piers',
      facadeStrategy: 'Recessed bays',
      roofGeometry: 'Flat roof',
      materialPalette: [{ element: 'Walls', material: 'library:concrete-plaster' }],
      primaryForms: [{ name: 'Cloister', role: 'enclosure', method: 'native', purpose: 'House' }],
      tasks: [
        {
          id: 't1',
          phase: 'spatial',
          title: 'Build cloister',
          tool: 'author_scene',
        },
      ],
    }),
    sceneRevision: 'rev1',
    updatedAt: '2026-12-17T00:00:00.000Z',
  })

  const parsed = parseRestoreEntries([
    [':spec', validSpec],
    [':chat:c1:spec', validSpec],
  ])

  expect(parsed).toEqual([
    [':spec', validSpec],
    [':chat:c1:spec', validSpec],
  ])
  expect(() => parseRestoreEntries([[':evil', { pwned: true }]])).toThrow(
    /Invalid project attachment/i,
  )
})
