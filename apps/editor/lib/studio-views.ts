import {
  type CameraPose,
  emitter,
  getSceneDocument,
  randomId,
  type SnapshotCapturedEvent,
  type SnapshotCaptureFailedEvent,
  type ThumbnailGenerateEvent,
} from '@pascal-app/core'
import { type SceneViewInput, sceneViewPlan } from '@pascal-app/core/agent-operations'
import type { SceneSnapshot } from '@pascal-app/core/runtime'

const face = {
  front: 'street',
  rear: 'back',
  left: 'left',
  right: 'right',
  top: 'above',
  isometric: 'street-right',
  aerial: 'street-left',
  section: 'street',
  'section perspective': 'street',
} as const
export type View = keyof typeof face | 'current' | 'plan' | 'interior' | 'exploded'
export const views = Object.keys(face) as View[]
export function localViews(text: string): View[] | null {
  const command = text
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, '')
    .replace(/^(?:please )?(?:give|show|render|export|generate|download|view)(?: me)? /, '')
    .replace(/^(?:the|a) /, '')
    .replace(/ (?:view|side|elevation|image)$/, '')
  if (/^(?:all (?:four |4 )?|four |4 )elevations$/.test(command)) return views.slice(0, 4)
  if (command === 'all views') return views
  if (['current', 'this camera angle', 'current camera'].includes(command)) return ['current']
  if (['plan', 'interior', 'exploded'].includes(command)) return [command as View]
  if (command === 'sectional perspective') return ['section perspective']
  if (command === 'axonometric') return ['isometric']
  const name = command === 'back' ? 'rear' : command
  return Object.hasOwn(face, name) ? [name as View] : null
}
export function frame(
  doc: SceneSnapshot,
  name: View,
  print = false,
  camera?: CameraPose | null,
  selection?: { buildingId?: string | null; levelId?: string | null; zoneId?: string | null },
  front = 'street',
) {
  const perspective = name === 'aerial' || name === 'section perspective'
  const input: SceneViewInput = {
    from: name in face ? face[name as keyof typeof face] : 'street-right',
    projection: perspective ? 'perspective' : 'orthographic',
    elevation:
      name === 'aerial'
        ? 48
        : name === 'isometric'
          ? 35.26439
          : name === 'section perspective'
            ? 12
            : 0,
  }
  const compass = ['north', 'east', 'south', 'west'] as const
  const index = compass.findIndex((x) => x === front)
  const turn = { front: 0, rear: 2, left: 1, right: 3 }
  if (index >= 0 && Object.hasOwn(turn, name))
    input.from = compass[(index + turn[name as keyof typeof turn]) % 4]
  if (name === 'plan' || name === 'interior') {
    if (name === 'interior' && !selection?.zoneId) throw Error('Select a room zone first')
    const levels = Object.values(doc.nodes).filter(
      (n) => n.type === 'level' && (!selection?.buildingId || n.parentId === selection.buildingId),
    )
    const levelId =
      selection?.levelId ??
      levels.find((n) => n.type === 'level' && n.level === 0)?.id ??
      levels[0]?.id
    if (!levelId) throw Error('Select a level first')
    input.interior = name === 'plan' ? { levelId } : { zoneId: selection!.zoneId! }
    input.from = name === 'plan' ? 'above' : 'street-right'
    if (name === 'interior') {
      input.elevation = 36
      input.projection = 'perspective'
    }
  }
  if (name === 'exploded') {
    input.presentation = { mode: 'exploded' }
    input.elevation = 36
  }
  const { pose, size, interior, presentation } = sceneViewPlan(
    doc.nodes,
    name === 'current' ? { camera: 'current' } : input,
    { currentCamera: camera ? { ...camera, aspect: 1.6 } : undefined },
  )
  const { position, target } = pose
  const distance = Math.hypot(position[0] - target[0], position[2] - target[2])
  const normal: [number, number, number] = [
    (target[0] - position[0]) / distance,
    0,
    (target[2] - position[2]) / distance,
  ]
  return {
    ...(pose.projection === 'orthographic'
      ? { ortho: { ...pose, viewWidth: pose.viewWidth * (name === 'current' ? 1 : 1.14) } }
      : { perspective: pose }),
    ...(name.startsWith('section')
      ? { clip: [{ normal, constant: -normal[0] * target[0] - normal[2] * target[2] }] }
      : {}),
    standardSize: print ? size : { w: 1280, h: 800 },
    ...(interior ? { interior } : { presentation: presentation ?? { mode: 'stacked' as const } }),
    lightFace: true,
    edges: 'soft' as const,
    supersample: print ? 1.5 : 1,
    hideTypes:
      perspective || name === 'current' ? [] : ['terrain', 'tree', 'hedge', 'planting', 'lawn'],
  }
}
export function capture(
  doc: SceneSnapshot,
  projectId: string,
  name: View,
  signal: AbortSignal,
  print = false,
  camera?: CameraPose | null,
  selection?: { buildingId?: string | null; levelId?: string | null; zoneId?: string | null },
  front = 'street',
) {
  const requestId = randomId(32)
  const event: ThumbnailGenerateEvent = {
    ...frame(doc, name, print, camera, selection, front),
    projectId,
    requestId,
    ephemeral: true,
    captureMode: 'standard',
  }
  return new Promise<Blob>((resolve, reject) => {
    const finish = (error?: string, blob?: Blob) => {
      clearTimeout(timeout)
      signal.removeEventListener('abort', cancel)
      emitter.off('snapshot:captured', done)
      emitter.off('snapshot:capture-failed', fail)
      if (error || !blob) reject(Error(error ?? 'Missing frame'))
      else if (JSON.stringify(getSceneDocument()) !== JSON.stringify(doc))
        reject(Error('Scene changed during capture'))
      else resolve(blob)
    }
    const done = (e: SnapshotCapturedEvent) => {
      if (e.requestId === requestId) finish(undefined, e.blob)
    }
    const fail = (e: SnapshotCaptureFailedEvent) => {
      if (e.requestId === requestId) finish(e.error)
    }
    const cancel = () => finish('Cancelled')
    const timeout = setTimeout(
      () => finish('No frame received. Open the 3D viewport and try again.'),
      125000,
    )
    signal.addEventListener('abort', cancel, { once: true })
    emitter.on('snapshot:captured', done)
    emitter.on('snapshot:capture-failed', fail)
    emitter.emit('camera-controls:generate-thumbnail', event)
  })
}
