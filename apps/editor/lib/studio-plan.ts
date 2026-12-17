import type { SceneSnapshot } from '@pascal-app/core/runtime'
import { z } from 'zod'

export const DESIGN_MODES = ['Reconstruct', 'Design', 'Refine', 'Inspect'] as const
export type DesignMode = (typeof DESIGN_MODES)[number]

const anchorSchema = z.object({
  label: z.string().min(1).max(120),
  value: z.string().min(1).max(160),
  basis: z.enum(['confirmed', 'observed', 'inferred']),
  source: z.number().int().min(0).max(5).optional(),
})

const planFormRoleSchema = z.object({
  name: z.string().min(1).max(80),
  role: z.enum([
    'envelope',
    'roof',
    'canopy',
    'facade',
    'structure',
    'circulation',
    'enclosure',
    'detail',
    'landscape',
  ]),
  method: z.enum(['native', 'extrude', 'loft', 'sweep', 'revolve', 'mesh', 'assembly']),
  purpose: z.string().min(1).max(200),
})

const planTaskSchema = z.object({
  id: z.string().min(1).max(40),
  phase: z.enum([
    'composition',
    'spatial',
    'envelope',
    'geometry',
    'detailing',
    'materials',
    'refinement',
  ]),
  title: z.string().min(1).max(140),
  tool: z.string().min(1).max(60),
  dependsOn: z.array(z.string().max(40)).max(8).default([]),
  status: z.enum(['pending', 'in_progress', 'done', 'skipped']).default('pending'),
  targets: z.array(z.string().max(80)).max(24).optional(),
})

export const architecturalPlanSchema = z.object({
  mode: z.enum(DESIGN_MODES).default('Design'),
  typology: z.string().min(1).max(120),
  concept: z.string().min(1).max(400),
  designLanguage: z.string().min(1).max(240),
  principles: z.array(z.string().min(1).max(60)).min(1).max(8),
  programme: z.array(z.string().min(1).max(120)).min(1).max(16),
  proportions: z.string().min(1).max(240),
  circulationStrategy: z.string().min(1).max(240),
  structuralExpression: z.string().min(1).max(240),
  facadeStrategy: z.string().min(1).max(240),
  roofGeometry: z.string().min(1).max(240),
  materialPalette: z
    .array(
      z.object({
        element: z.string().min(1).max(60),
        material: z.string().min(1).max(80),
      }),
    )
    .min(1)
    .max(12),
  presentationDirection: z
    .object({
      lighting: z.string().max(40).default('daylight'),
      style: z.string().max(40).default('realistic'),
      focalPoint: z.string().max(160).optional(),
    })
    .optional(),
  primaryForms: z.array(planFormRoleSchema).min(1).max(12),
  anchors: z.array(anchorSchema).max(24).default([]),
  tasks: z.array(planTaskSchema).min(1).max(16),
  protectedNotes: z.array(z.string().max(160)).max(12).default([]),
})

export type ArchitecturalPlan = z.infer<typeof architecturalPlanSchema>

export type PersistedArchitecturalSpec = {
  plan: ArchitecturalPlan
  sceneRevision: string
  updatedAt: string
}

export type QualityGateId =
  | 'intent'
  | 'geometry'
  | 'composition'
  | 'detail'
  | 'material'
  | 'presentation'
  | 'consistency'

export type QualityGateResult = {
  id: QualityGateId
  label: string
  passed: boolean
  summary: string
  blocking: boolean
}

export type QualityEvaluation = {
  gates: QualityGateResult[]
  passed: boolean
  blockingIssues: string[]
  advisories: string[]
  unresolvedTechnical: string[]
  visualObservations: string[]
}

export interface AdvanceTaskCall {
  tool: string
  producedIds?: string[]
  ok?: boolean
  taskId?: string
}

export interface AdvanceTaskOptions {
  taskId?: string
  ok?: boolean
  revisionChanged?: boolean
  subCalls?: AdvanceTaskCall[]
}

/** Formats a compact specification summary for model stage context without exhausting token budgets. */
export function summarizePlanContext(spec: PersistedArchitecturalSpec | null | undefined): string {
  if (!spec) return ''
  const p = spec.plan
  const pending = p.tasks.filter((t) => t.status === 'pending' || t.status === 'in_progress')
  const anchors = p.anchors
    .slice(0, 8)
    .map((a) => `${a.label}=${a.value}(${a.basis})`)
    .join('; ')
  return JSON.stringify({
    mode: p.mode,
    typology: p.typology,
    concept: p.concept.slice(0, 220),
    language: p.designLanguage.slice(0, 140),
    principles: p.principles.slice(0, 6),
    roofGeometry: p.roofGeometry.slice(0, 120),
    facadeStrategy: p.facadeStrategy.slice(0, 120),
    palette: p.materialPalette.slice(0, 6),
    anchors,
    remainingTasks: pending.map((t) => ({
      id: t.id,
      title: t.title,
      tool: t.tool,
      dependsOn: t.dependsOn,
    })),
  }).slice(0, 2200)
}

const MUTATING_PLAN_TOOLS = new Set([
  'author_scene',
  'architectural_form',
  'add_door',
  'add_window',
  'create_room',
  'paint',
  'add_planting',
  'add_hedge',
  'add_tree',
  'add_site_surface',
  'set_ground_level',
])

/**
 * Updates matching plan task statuses after a construction stage executes cleanly.
 * Matches explicit `taskId`, prior `targets` overlap, or the earliest eligible task
 * whose `dependsOn` prerequisites are all `done`. Never marks tasks complete on failed
 * stages or unmet dependencies, and expands `run_batch` sub-calls in order.
 */
export function advancePlanTasks(
  spec: PersistedArchitecturalSpec,
  tool: string,
  producedIds: string[],
  nextRevision: string,
  options: AdvanceTaskOptions = {},
): PersistedArchitecturalSpec {
  const succeeded = options.ok !== false
  const revisionChanged = options.revisionChanged ?? spec.sceneRevision !== nextRevision
  const tasks = spec.plan.tasks.map((t) => ({ ...t }))
  if (!succeeded) {
    return {
      plan: { ...spec.plan, tasks },
      sceneRevision: nextRevision,
      updatedAt: new Date().toISOString(),
    }
  }

  const steps: AdvanceTaskCall[] =
    tool === 'run_batch' && options.subCalls?.length
      ? options.subCalls
      : [{ tool, producedIds, ok: true, taskId: options.taskId }]

  const doneIds = new Set(tasks.filter((t) => t.status === 'done').map((t) => t.id))

  for (const step of steps) {
    if (step.ok === false) continue
    const stepIds = step.producedIds ?? producedIds
    const hasEffect = stepIds.length > 0 || revisionChanged || !MUTATING_PLAN_TOOLS.has(step.tool)
    if (!hasEffect) continue

    const eligible = tasks.filter(
      (t) =>
        (t.status === 'pending' || t.status === 'in_progress') &&
        (t.dependsOn ?? []).every((dep) => doneIds.has(dep)),
    )
    if (eligible.length === 0) continue

    let matched =
      (step.taskId
        ? (eligible.find((t) => t.id === step.taskId && t.tool === step.tool) ??
          eligible.find((t) => t.id === step.taskId))
        : undefined) ??
      (stepIds.length > 0
        ? eligible.find(
            (t) => t.tool === step.tool && t.targets?.some((id) => stepIds.includes(id)),
          )
        : undefined) ??
      eligible.find((t) => t.tool === step.tool)

    // A batch call containing build operations may match a coarse author_scene plan task only
    // when no dedicated task matched cleanly.
    if (!matched && step.taskId) {
      matched = eligible.find((t) => t.id === step.taskId)
    }
    if (!matched) continue

    matched.status = 'done'
    if (stepIds.length > 0) {
      matched.targets = [...new Set([...(matched.targets ?? []), ...stepIds])].slice(0, 16)
    }
    doneIds.add(matched.id)
  }

  return {
    plan: { ...spec.plan, tasks },
    sceneRevision: nextRevision,
    updatedAt: new Date().toISOString(),
  }
}

/**
 * Evaluates deterministic architectural, geometric, compositional, detailing, and consistency
 * quality gates against the authoritative Pascal scene graph, active ArchitecturalSpec, technical
 * `verify_scene` findings, and image inspection observations.
 */
export function evaluateQualityGates(
  doc: SceneSnapshot,
  spec: PersistedArchitecturalSpec | null | undefined,
  command: string,
  engineFindings: string[] = [],
  visualObservations: string[] = [],
): QualityEvaluation {
  const nodes = Object.values(doc.nodes)
  const levels = nodes.filter((n) => n.type === 'level')
  const walls = nodes.filter((n) => n.type === 'wall')
  const doors = nodes.filter((n) => n.type === 'door')
  const windows = nodes.filter((n) => n.type === 'window')
  const slabs = nodes.filter((n) => n.type === 'slab')
  const roofs = nodes.filter((n) => n.type === 'roof' || n.type === 'roof-segment')
  const stairs = nodes.filter((n) => n.type === 'stair')
  const customForms = nodes.filter((n) => n.type === 'imported-mesh')
  const columns = nodes.filter((n) => n.type === 'column')
  const fences = nodes.filter((n) => n.type === 'fence')
  const curtains = walls.filter((w) => w.wallType === 'curtain')
  const treesAndPlants = nodes.filter(
    (n) => n.type === 'tree' || n.type === 'hedge' || n.type === 'planting',
  )

  // 1. Intent gate
  const expectsBuilding =
    /building|house|villa|pavilion|gallery|tower|museum|school|library|roof|storey|story|courtyard/i.test(
      command,
    )
  const expectsCustomForm =
    /loft|sweep|revolve|vault|oculus|rib|shell|twist|taper|curved|organic|sculpt/i.test(command)
  const intentIssues: string[] = []
  if (expectsBuilding && walls.length === 0 && customForms.length === 0) {
    intentIssues.push('Requested architecture has no primary wall or sculpted enclosure geometry.')
  }
  if (expectsCustomForm && customForms.length === 0) {
    intentIssues.push(
      'Request asks for sculpted custom geometry; no bespoke architectural_form node exists yet.',
    )
  }
  const hasRoofOrCap =
    roofs.length > 0 ||
    slabs.some((s) => typeof s.name === 'string' && /roof|terrace|canopy/i.test(s.name)) ||
    customForms.some((f) => /roof|shell|vault|canopy|dome|oculus/i.test(f.name ?? ''))
  if (
    /roof|complete building|finished house|villa|pavilion|gallery|museum/i.test(command) &&
    !hasRoofOrCap
  ) {
    intentIssues.push('Complete building is missing a roof, roof slab, or sculpted roof shell.')
  }

  // 2. Geometry validity & attachment gate
  const geometryIssues: string[] = []
  for (const form of customForms) {
    if (!form.parentId || !doc.nodes[form.parentId]) {
      geometryIssues.push(`Custom form ${form.name ?? form.id} is detached from a valid level.`)
    }
    if (!form.primitives.length) {
      geometryIssues.push(`Custom form ${form.name ?? form.id} has empty geometry primitives.`)
    }
  }
  const tallUpperLevels = levels.filter((lvl) =>
    walls.some((w) => w.parentId === lvl.id && (w.height ?? 3) >= 1.8),
  )
  if (tallUpperLevels.length >= 2 && stairs.length === 0) {
    geometryIssues.push(
      'Multi-storey building with occupied upper levels lacks vertical stair circulation.',
    )
  }
  for (const finding of engineFindings) {
    if (/cannot be reached|no door|overlap|unsupported|unconnected/i.test(finding)) {
      geometryIssues.push(finding)
    }
  }

  // 3. Composition gate (ensure custom forms aren't omitted when planned, and hierarchy exists)
  const compositionIssues: string[] = []
  if (spec) {
    const plannedFormCount = spec.plan.primaryForms.filter((f) => f.method !== 'native').length
    if (plannedFormCount > 0 && customForms.length === 0) {
      compositionIssues.push(
        `Architectural plan specified ${plannedFormCount} bespoke form(s) (${spec.plan.primaryForms
          .filter((f) => f.method !== 'native')
          .map((f) => f.name)
          .join(', ')}), none constructed yet.`,
      )
    }
  }
  if (walls.length >= 3 && doors.length + windows.length + curtains.length === 0) {
    compositionIssues.push('Primary building envelope lacks doors, windows, or curtain glazing.')
  }

  // 4. Detail gate (check against raw unfinished massing boxes)
  const detailElements =
    doors.length +
    windows.length +
    curtains.length +
    columns.length +
    fences.length +
    customForms.length
  const detailIssues: string[] = []
  if (walls.length >= 4 && detailElements < 2) {
    detailIssues.push(
      'Envelope reads as unfinished massing; add articulated openings, glazing, structural columns, balustrades, or shading details.',
    )
  }

  // 5. Material gate
  const materialIssues: string[] = []
  const defaultFloorWarnings = engineFindings.filter((f) => /default.*finish/i.test(f))
  for (const w of defaultFloorWarnings) {
    materialIssues.push(w)
  }
  const distinctMaterials = new Set<string>()
  for (const n of nodes) {
    if ('materialPreset' in n && typeof n.materialPreset === 'string' && n.materialPreset) {
      distinctMaterials.add(n.materialPreset)
    }
    if ('color' in n && typeof n.color === 'string' && n.color) distinctMaterials.add(n.color)
    if ('finish' in n && typeof n.finish === 'string' && n.finish) distinctMaterials.add(n.finish)
  }
  if (walls.length >= 3 && distinctMaterials.size === 0) {
    materialIssues.push(
      'Assign coordinated architectural material finishes rather than relying on bare defaults.',
    )
  }

  // 6. Presentation & landscape advisory gate (non-blocking if outdoor site missing unless exterior requested)
  const presentationAdvisories: string[] = []
  if (
    /courtyard|garden|landscape|tree|villa|pavilion|gallery|exterior/i.test(command) &&
    treesAndPlants.length === 0
  ) {
    presentationAdvisories.push(
      'Consider adding contextual courtyard or site planting to ground exterior views.',
    )
  }
  const visualList = [...new Set(visualObservations.map((v) => v.trim()).filter(Boolean))]

  // 7. Consistency gate (single authoritative scene graph + task reconciliation)
  const consistencyIssues: string[] = []
  if (nodes.length === 0 || levels.length === 0) {
    consistencyIssues.push('Authoritative scene graph has no active level hierarchy.')
  }
  const unfinishedPlanTasks =
    spec?.plan.tasks.filter(
      (t) =>
        (t.status === 'pending' || t.status === 'in_progress') &&
        t.tool !== 'verify_scene' &&
        t.tool !== 'answer',
    ) ?? []
  if (unfinishedPlanTasks.length > 0 && nodes.length > 0) {
    consistencyIssues.push(
      `${unfinishedPlanTasks.length} planned task(s) remain incomplete (${unfinishedPlanTasks
        .slice(0, 3)
        .map((t) => t.title)
        .join(', ')}).`,
    )
  }

  const unresolvedTechnical = [...new Set([...geometryIssues, ...engineFindings])]
  const gates: QualityGateResult[] = [
    {
      id: 'intent',
      label: 'Intent',
      passed: intentIssues.length === 0,
      summary:
        intentIssues[0] ?? 'Requested programme, enclosures, and architectural elements present.',
      blocking: true,
    },
    {
      id: 'geometry',
      label: 'Geometry',
      passed: geometryIssues.length === 0,
      summary:
        geometryIssues[0] ?? 'Valid native nodes, openings, levels, and stair connectivity checks.',
      blocking: true,
    },
    {
      id: 'composition',
      label: 'Composition',
      passed: compositionIssues.length === 0,
      summary: compositionIssues[0] ?? 'Solid-void articulation and planned custom forms present.',
      blocking: true,
    },
    {
      id: 'detail',
      label: 'Detailing',
      passed: detailIssues.length === 0,
      summary: detailIssues[0] ?? `${detailElements} architectural detailing elements present.`,
      blocking: true,
    },
    {
      id: 'material',
      label: 'Materials',
      passed: materialIssues.length === 0,
      summary: materialIssues[0] ?? 'Architectural materials and finishes assigned.',
      blocking: false,
    },
    {
      id: 'presentation',
      label: 'Context & Framing',
      passed: presentationAdvisories.length === 0 && visualList.length === 0,
      summary:
        visualList[0] ??
        presentationAdvisories[0] ??
        'Visual frame checks clear (does not assert aesthetic quality).',
      blocking: visualList.length > 0,
    },
    {
      id: 'consistency',
      label: 'Multi-View Model',
      passed: consistencyIssues.length === 0,
      summary:
        consistencyIssues[0] ?? 'Single authoritative scene graph across all camera viewpoints.',
      blocking: true,
    },
  ]

  const blockingIssues = gates.filter((g) => !g.passed && g.blocking).flatMap((g) => [g.summary])
  const advisories = gates.filter((g) => !g.passed && !g.blocking).map((g) => g.summary)
  return {
    gates,
    passed: blockingIssues.length === 0,
    blockingIssues,
    advisories,
    unresolvedTechnical,
    visualObservations: visualList,
  }
}
