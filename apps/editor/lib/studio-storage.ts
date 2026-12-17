export function assetStore() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('studio-local', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('assets')
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
  })
}
export async function assets<T>(key: string, value?: T) {
  const db = await assetStore()
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction('assets', value === undefined ? 'readonly' : 'readwrite')
    const store = tx.objectStore('assets')
    const op = value === undefined ? store.get(key) : store.put(value, key)
    tx.oncomplete = () => {
      db.close()
      resolve(value === undefined ? op.result : value)
    }
    tx.onabort = () => {
      db.close()
      reject(tx.error)
    }
  })
}

import { z } from 'zod'
import { architecturalPlanSchema } from './studio-plan'

export function studioRootKey(sceneId: string, ownerId?: string | null): string {
  if (!ownerId || ownerId === 'admin' || ownerId === 'local') {
    return `studio:${sceneId}`
  }
  const safeOwner = ownerId.replace(/[^A-Za-z0-9_-]/g, '_')
  return `studio:u:${safeOwner}:${sceneId}`
}

const point = z.tuple([z.number(), z.number(), z.number()])
const bookSchema = z.object({
  entries: z.array(
    z.object({
      category: z.string(),
      text: z.string(),
      done: z.boolean(),
      revision: z.string().optional(),
    }),
  ),
  cameras: z.array(
    z.object({
      name: z.string(),
      pose: z.object({
        position: point,
        target: point,
        projection: z.enum(['perspective', 'orthographic']),
        viewWidth: z.number().positive().optional(),
        fov: z.number().positive().optional(),
      }),
    }),
  ),
  locked: z.array(z.string()),
  front: z.enum(['street', 'north', 'south', 'west', 'east']),
  share: z.boolean(),
  units: z.enum(['metric', 'imperial']),
  favorites: z.array(z.string()),
  description: z.string(),
  archived: z.boolean(),
})
export type Book = z.infer<typeof bookSchema>
export const blankBook: Book = {
  entries: [],
  cameras: [],
  locked: [],
  front: 'street',
  share: false,
  units: 'metric',
  favorites: [],
  description: '',
  archived: false,
}
export type Usage = {
  configured: boolean
  model: string
  monthly: number | null
  month: number
  records: {
    id: string
    status: string
    usd: number | null
    held: number
    tokensIn: number
    tokensOut: number
    thinkingTokens: number
    cached: number
  }[]
}
export async function keys(root: string) {
  const db = await assetStore()
  return new Promise<string[]>((resolve, reject) => {
    const op = db.transaction('assets').objectStore('assets').getAllKeys()
    op.onsuccess = () => {
      db.close()
      resolve(
        op.result
          .map(String)
          .filter((k) => k === root || k.startsWith(root + ':'))
          .filter((k) => !k.includes(':pending')),
      )
    }
    op.onerror = () => reject(op.error)
  })
}
export async function files(root: string) {
  return (await keys(root)).filter(
    (k) =>
      k.startsWith(root + ':file:') ||
      k.startsWith(root + ':render:') ||
      /\.(png|jpeg|webp)$/i.test(k),
  )
}
export function region(crop: string, w: number, h: number): [number, number, number, number] {
  if (crop === 'Full page') return [0, 0, w, h]
  return [crop.includes('right') ? w / 2 : 0, crop.includes('Bottom') ? h / 2 : 0, w / 2, h / 2]
}
export async function pages(file: File, crop: string) {
  const pdf = await import('pdfjs-dist')
  pdf.GlobalWorkerOptions.workerSrc = '/api/studio/pdf-worker'
  const task = pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    maxImageSize: 32000000,
    stopAtErrors: true,
  })
  try {
    const doc = await task.promise
    const list = prompt(
      'Choose up to six pages from 1 to ' + doc.numPages + ' separated by commas',
      '1',
    )
    if (!list) return []
    const nums = [...new Set(list.split(',').map(Number))]
    if (nums.length > 6 || nums.some((n) => !Number.isInteger(n) || n < 1 || n > doc.numPages))
      throw Error('Invalid page selection')
    const images: string[] = []
    for (const n of nums) {
      const page = await doc.getPage(n)
      const initial = page.getViewport({ scale: 1 })
      const scale = (crop === 'Full page' ? 2600 : 5200) / Math.max(initial.width, initial.height)
      const viewport = page.getViewport({ scale })
      const [x, y, w, h] = region(crop, viewport.width, viewport.height)
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      await page.render({ canvas, viewport, transform: [1, 0, 0, 1, -x, -y] }).promise
      const url = canvas.toDataURL('image/jpeg', 0.91)
      if (url.length > 1900000) throw Error('Choose a smaller drawing region')
      images.push(url)
      page.cleanup()
    }
    return images
  } finally {
    await task.destroy()
  }
}
export async function inspectImage(blob: Blob) {
  const image = await createImageBitmap(blob)
  try {
    const c = document.createElement('canvas')
    c.width = 96
    c.height = 60
    const ctx = c.getContext('2d')!
    ctx.drawImage(image, 0, 0, 96, 60)
    const data = ctx.getImageData(0, 0, 96, 60).data
    let clipped = 0,
      dark = 0,
      edges = 0
    let min = 255,
      max = 0,
      changes = 0
    for (let i = 4; i < data.length; i += 4) {
      const light = (data[i]! + data[i + 1]! + data[i + 2]!) / 3
      if (light >= 252) clipped++
      if (light < 6) dark++
      if (
        i % 384 > 0 &&
        Math.abs(data[i]! - data[i - 4]!) > 20 &&
        (i % 384 < 12 || i % 384 > 370 || i < 768 || i > data.length - 768)
      )
        edges++
      min = Math.min(min, data[i]!)
      max = Math.max(max, data[i]!)
      if (Math.abs(data[i]! - data[i - 4]!) > 12) changes++
    }
    if (max - min < 10 || changes < 12)
      throw Error('Very little detail in the captured frame. Check visibility and camera.')
    const issues = []
    if (clipped > 1728) issues.push('Bright clipping across over 30% of the frame')
    if (dark > 1728) issues.push('Deep shadows across over 30% of the frame')
    if (edges > 42) issues.push('Strong detail at the frame edge. Check framing')
    const p = document.createElement('canvas')
    const scale = Math.min(640 / Math.max(1, image.width), 400 / Math.max(1, image.height), 1)
    p.width = Math.max(96, Math.round(image.width * scale))
    p.height = Math.max(60, Math.round(image.height * scale))
    p.getContext('2d')!.drawImage(image, 0, 0, p.width, p.height)
    return { issues, preview: p.toDataURL('image/jpeg', 0.85) }
  } finally {
    image.close()
  }
}
export function download(file: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
async function encode(value: Blob) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(value)
  })
}
const journal = z.object({
  history: z.array(z.string()),
  request: z.string(),
  progress: z.string(),
  completed: z.array(z.string()),
})
const pack = z.object({
  format: z.literal('Studio/1'),
  name: z.string().max(200),
  graph: z
    .object({ nodes: z.record(z.string(), z.unknown()), rootNodeIds: z.array(z.string()) })
    .passthrough(),
  items: z.array(z.tuple([z.string(), z.unknown()])).max(2000),
})
export const persistedSpecSchema = z.strictObject({
  plan: architecturalPlanSchema,
  sceneRevision: z.string().max(128),
  updatedAt: z.string().max(64),
})

export function parseRestoreEntries(
  items: readonly (readonly [string, unknown])[],
): [string, unknown][] {
  return items.map(([suffix, value]): [string, unknown] => {
    if (suffix === ':book')
      return [suffix, { ...bookSchema.parse(value), share: false, archived: false }]
    if (suffix === ':threads')
      return [suffix, z.array(z.string().regex(/^[a-z0-9]+$/)).parse(value)]
    if (/^(?::chat:[a-z0-9]+)?$/.test(suffix)) return [suffix, journal.parse(value)]
    if (/^(?::chat:[a-z0-9]+)?:spec$/.test(suffix))
      return [suffix, persistedSpecSchema.parse(value)]
    if (/^(?::chat:[a-z0-9]+)?:images$/.test(suffix))
      return [
        suffix,
        z
          .array(z.string().regex(/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/))
          .max(6)
          .parse(value),
      ]
    if (
      /^:(?:file:|render:|[^:]+\.(?:png|jpeg|webp))/.test(suffix) &&
      typeof value === 'string' &&
      /^data:[\w.+/-]*;base64,[a-zA-Z0-9+/=]+$/.test(value)
    ) {
      const [header, body] = value.split(',')
      return [
        suffix,
        new Blob([Uint8Array.from(atob(body!), (c) => c.charCodeAt(0))], {
          type: header!.slice(5, -7),
        }),
      ]
    }
    throw Error('Invalid project attachment')
  })
}

export async function backup(
  root: string,
  name: string,
  duplicate = false,
  ownerId?: string | null,
) {
  const { getSceneDocument } = await import('@pascal-app/core')
  const graph = getSceneDocument()
  const items = []
  for (const k of await keys(root)) {
    const data = await assets(k)
    items.push([k.slice(root.length), data instanceof Blob ? await encode(data) : data])
  }
  const bundle = { format: 'Studio/1', name, graph, items }
  if (duplicate) return restore(bundle, ownerId)
  const file = new Blob([JSON.stringify(bundle)], { type: 'application/json' })
  if (file.size > 120000000) throw Error('Package exceeds the 120 MB local limit')
  download(file, name + '.studio.json')
}

export async function restore(input: unknown, ownerId?: string | null) {
  const data = pack.parse(input)
  const entries = parseRestoreEntries(data.items)
  const response = await fetch('/api/scenes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: (data.name + ' · Copy').slice(0, 200), graph: data.graph }),
  })
  if (!response.ok) throw Error('Studio rejected the project (' + response.status + ')')
  const { id } = await response.json()
  const targetRoot = studioRootKey(id, ownerId)
  const db = await assetStore()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('assets', 'readwrite')
    for (const [suffix, value] of entries) tx.objectStore('assets').put(value, targetRoot + suffix)
    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    tx.onabort = () => reject(Error('Scene copied but attachments could not be stored'))
  })
  location.assign('/project/' + encodeURIComponent(id))
}
