'use client'
import type { CameraPose } from '@pascal-app/core'
import {
  applySceneOperationPatch,
  computeSceneBoundsXZ,
  emitter,
  getSceneDocument,
  randomId,
  sha256Hex,
  useScene,
} from '@pascal-app/core'
import {
  SidebarNestedButton,
  showSidebarPanel,
  subscribeCameraPose,
  useEditor,
} from '@pascal-app/editor'
import {
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  ListTree,
  Paperclip,
  Pencil,
  Plus,
  Puzzle,
} from 'lucide-react'
import { createPortal } from 'react-dom'
import {
  assets,
  type Book,
  backup,
  blankBook,
  download,
  files,
  inspectImage,
  pages,
  region,
  restore,
  studioRootKey,
  type Usage,
} from '@/lib/studio-storage'
import { Measure } from './studio-measure'
import './studio.css'
import { useViewer } from '@pascal-app/viewer'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@pascal-app/viewer/ui'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import {
  detectWebGpuSupport,
  STILL_LENS_OPTIONS,
  STILL_LIGHTING_MODES,
  STILL_PRESENTATION_STYLES,
  type StillCameraLens,
  type StillPresentationStyle,
  type StillRenderLighting,
  type StillRenderSamples,
  type StillRenderSize,
} from '@/lib/geometry/still-render'
import { formatStageError, prepare, READ_ONLY_TOOLS, stage } from '@/lib/studio-engine'
import { forms, type StudioFormInput } from '@/lib/studio-forms'
import {
  advancePlanTasks,
  evaluateQualityGates,
  type PersistedArchitecturalSpec,
  type QualityEvaluation,
  summarizePlanContext,
} from '@/lib/studio-plan'
import { capture, localViews, type View, views } from '@/lib/studio-views'

const FORM_PRESETS = [
  ['', 'Custom color / PBR'],
  ['library:concrete-plaster', 'Architectural Plaster'],
  ['library:concrete-raw', 'Board-Formed Concrete'],
  ['library:flooring-travertine001', 'Travertine Stone'],
  ['library:flooring-wallstone1', 'Cut Ashlar Stone'],
  ['library:wood-woodfine1', 'Warm Fine Timber'],
  ['library:wood-wood018', 'Natural Oak Timber'],
  ['library:metal-bronze', 'Brushed Architectural Bronze'],
  ['library:metal-steel', 'Patina Structural Steel'],
  ['library:preset-glass', 'Architectural Glazing'],
] as const

function FormParamInspector({
  nodeId,
  onApplied,
  onError,
}: {
  nodeId: string
  onApplied: (msg: string) => void
  onError: (msg: string) => void
}) {
  const node = useScene((s) => s.nodes[nodeId as never])
  const parsed =
    node?.type === 'imported-mesh' && node.metadata?.studioForm
      ? forms.safeParse(node.metadata.studioForm)
      : null
  const [draft, setDraft] = useState<StudioFormInput | null>(parsed?.success ? parsed.data : null)
  const storedJson = parsed?.success ? JSON.stringify(parsed.data) : ''
  useEffect(() => {
    setDraft(parsed?.success ? parsed.data : null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeId, storedJson])

  if (!node || node.type !== 'imported-mesh' || !draft) return null

  const apply = (next: StudioFormInput) => {
    try {
      const proposal = prepare(
        getSceneDocument(),
        node.parentId,
        {
          tool: 'architectural_form',
          input: { ...next, nodeId: node.id, levelId: node.parentId ?? next.levelId },
          message: `Updated ${next.name} parameters`,
          more: false,
        },
        randomId(12),
      )
      if (
        proposal.patch &&
        !applySceneOperationPatch(proposal.patch, { undoable: true, localEdit: true })
      ) {
        onError('Finish current edit before applying form parameters.')
        return
      }
      onApplied(`Updated ${next.name} (${node.id})`)
    } catch (err) {
      onError(formatStageError('architectural_form', err).summary)
    }
  }

  const base = draft.base
  const rotY = draft.rotationDegrees?.[1] ?? 0
  const posY = draft.position?.[1] ?? 0

  return (
    <details open className="studio-run" data-testid="custom-form-params">
      <summary>
        <strong>Form · {draft.name}</strong> {base.kind}
        {draft.array
          ? 'count' in draft.array
            ? ` · ${draft.array.kind} (${draft.array.count})`
            : ` · grid (${draft.array.cols}×${draft.array.rows})`
          : ''}
        <ChevronDown size={12} />
      </summary>
      <div style={{ display: 'grid', gap: '6px', paddingTop: '6px' }}>
        <label>
          Material Preset
          <select
            aria-label="Form Material Preset"
            value={draft.materialPreset ?? ''}
            onChange={(e) => {
              const next = {
                ...draft,
                materialPreset: e.target.value || undefined,
              }
              setDraft(next)
              apply(next)
            }}
          >
            {FORM_PRESETS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="studio-row">
          <label>
            Color
            <input
              aria-label="Form Color"
              type="color"
              value={draft.color}
              onChange={(e) => setDraft({ ...draft, color: e.target.value })}
            />
          </label>
          <label>
            Roughness
            <input
              aria-label="Form Roughness"
              type="number"
              min="0"
              max="1"
              step="0.05"
              value={draft.roughness ?? 0.65}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  roughness: Math.max(0, Math.min(1, Number(e.target.value) || 0)),
                })
              }
            />
          </label>
          <label>
            Metalness
            <input
              aria-label="Form Metalness"
              type="number"
              min="0"
              max="1"
              step="0.05"
              value={draft.metalness ?? 0.05}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  metalness: Math.max(0, Math.min(1, Number(e.target.value) || 0)),
                })
              }
            />
          </label>
        </div>
        {base.kind === 'extrude' && (
          <>
            <div className="studio-row">
              <label>
                Height (m)
                <input
                  aria-label="Form Height"
                  type="number"
                  min="0.1"
                  step="0.2"
                  value={base.height}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      base: { ...base, height: Math.max(0.1, Number(e.target.value) || 1) },
                    })
                  }
                />
              </label>
              <label>
                Twist (°)
                <input
                  aria-label="Form Twist"
                  type="number"
                  step="5"
                  value={base.twistDegrees ?? 0}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      base: { ...base, twistDegrees: Number(e.target.value) || 0 },
                    })
                  }
                />
              </label>
            </div>
            <div className="studio-row">
              <label>
                Taper
                <input
                  aria-label="Form Taper"
                  type="number"
                  min="0.1"
                  max="3"
                  step="0.05"
                  value={Array.isArray(base.taper) ? base.taper[0] : (base.taper ?? 1)}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      base: { ...base, taper: Math.max(0.1, Number(e.target.value) || 1) },
                    })
                  }
                />
              </label>
              <label>
                Bevel (m)
                <input
                  aria-label="Form Bevel"
                  type="number"
                  min="0"
                  max="1"
                  step="0.02"
                  value={base.bevel ?? 0}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      base: {
                        ...base,
                        bevel: Math.max(0, Math.min(1, Number(e.target.value) || 0)),
                      },
                    })
                  }
                />
              </label>
            </div>
          </>
        )}
        {base.kind === 'sweep' && (
          <div className="studio-row">
            <label>
              End Scale
              <input
                aria-label="Sweep End Scale"
                type="number"
                min="0.1"
                max="4"
                step="0.05"
                value={Array.isArray(base.endScale) ? base.endScale[0] : (base.endScale ?? 1)}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    base: { ...base, endScale: Math.max(0.1, Number(e.target.value) || 1) },
                  })
                }
              />
            </label>
            <label>
              Twist (°)
              <input
                aria-label="Sweep Twist"
                type="number"
                step="5"
                value={base.twistDegrees ?? 0}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    base: { ...base, twistDegrees: Number(e.target.value) || 0 },
                  })
                }
              />
            </label>
          </div>
        )}
        {base.kind === 'loft' && (
          <label>
            <input
              type="checkbox"
              checked={Boolean(base.smooth)}
              onChange={(e) => setDraft({ ...draft, base: { ...base, smooth: e.target.checked } })}
            />{' '}
            Smooth Catmull-Rom loft
          </label>
        )}
        {base.kind === 'revolve' && (
          <label>
            Revolve Angle (°)
            <input
              aria-label="Revolve Angle"
              type="number"
              min="15"
              max="360"
              step="15"
              value={base.angleDegrees}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  base: {
                    ...base,
                    angleDegrees: Math.max(15, Math.min(360, Number(e.target.value) || 360)),
                  },
                })
              }
            />
          </label>
        )}
        <div className="studio-row">
          <label>
            Bend (°)
            <input
              aria-label="Form Bend"
              type="number"
              min="-180"
              max="180"
              step="5"
              value={base.bendDegrees ?? 0}
              onChange={(e) => {
                const val = Number(e.target.value) || 0
                setDraft({
                  ...draft,
                  base: {
                    ...base,
                    bendDegrees: val === 0 ? undefined : Math.max(-180, Math.min(180, val)),
                  },
                })
              }}
            />
          </label>
          <label>
            Bend Axis
            <select
              aria-label="Form Bend Axis"
              value={base.bendAxis ?? 'y'}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  base: { ...base, bendAxis: e.target.value as 'x' | 'y' | 'z' },
                })
              }
            >
              <option value="x">X axis</option>
              <option value="y">Y axis</option>
              <option value="z">Z axis</option>
            </select>
          </label>
          {draft.array && 'count' in draft.array && (
            <label>
              Array Count
              <input
                aria-label="Array Count"
                type="number"
                min="2"
                max="64"
                step="1"
                value={draft.array.count}
                onChange={(e) => {
                  const count = Math.max(2, Math.min(64, Math.round(Number(e.target.value) || 2)))
                  setDraft({
                    ...draft,
                    array: { ...draft.array!, count } as StudioFormInput['array'],
                  })
                }}
              />
            </label>
          )}
        </div>
        <div className="studio-row">
          <label>
            Elevation Y (m)
            <input
              aria-label="Form Elevation"
              type="number"
              step="0.1"
              value={posY}
              onChange={(e) => {
                const [px, , pz] = draft.position ?? [0, 0, 0]
                setDraft({ ...draft, position: [px, Number(e.target.value) || 0, pz] })
              }}
            />
          </label>
          <label>
            Rotate Y (°)
            <input
              aria-label="Form Rotation Y"
              type="number"
              step="5"
              value={rotY}
              onChange={(e) => {
                const [rx, , rz] = draft.rotationDegrees ?? [0, 0, 0]
                setDraft({ ...draft, rotationDegrees: [rx, Number(e.target.value) || 0, rz] })
              }}
            />
          </label>
        </div>
        <button onClick={() => apply(draft)}>Apply form parameters</button>
      </div>
    </details>
  )
}

async function printSheets(frames: { name: string; url: string }[], title: string) {
  const popup = window.open('', '_blank')
  if (!popup) throw Error('Allow the print window for Studio')
  popup.opener = null
  const doc = popup.document
  doc.title = title
  const style = doc.createElement('style')
  style.textContent =
    '@page{size:A3 landscape;margin:12mm}body{margin:0;font:16px system-ui}section{break-inside:avoid;break-after:page}section:last-child{break-after:auto}img{width:100%;height:240mm;object-fit:contain}header{border-top:1px solid;padding:8px;display:flex;justify-content:space-between}'
  doc.head.append(style)
  await Promise.all(
    frames.map(async (f) => {
      const sheet = doc.createElement('section'),
        img = doc.createElement('img'),
        label = doc.createElement('header')
      img.src = f.url
      label.textContent = title + '  /  ' + f.name + '  ·  NTS'
      sheet.append(img, label)
      doc.body.append(sheet)
      await img.decode()
    }),
  )
  popup.print()
}
async function reference(file: File, crop: string) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 12000000)
    throw Error('Choose JPEG, PNG or WebP up to 12 MB each.')
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const [x, y, w, h] = region(crop, bitmap.width, bitmap.height)
    const scale = Math.min(1, 2400 / Math.max(w, h))
    canvas.width = Math.round(w * scale)
    canvas.height = Math.round(h * scale)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, x, y, w, h, 0, 0, canvas.width, canvas.height)
    const url = canvas.toDataURL('image/jpeg', 0.88)
    if (url.length > 1900000) throw Error('Crop this reference before uploading.')
    return url
  } finally {
    bitmap.close()
  }
}
function context() {
  const doc = getSceneDocument()
  const selection = useViewer.getState().selection
  const activeLevelId = selection.levelId
  const nodes = Object.values(doc.nodes)
    .sort(
      (a, b) =>
        Number(selection.selectedIds.includes(b.id)) - Number(selection.selectedIds.includes(a.id)),
    )
    .map((node) =>
      Object.fromEntries(
        Object.entries(node).filter(([k]) =>
          [
            'id',
            'name',
            'type',
            'parentId',
            'start',
            'end',
            'position',
            'height',
            'width',
            'level',
            'polygon',
            'curveOffset',
            'rotation',
            'thickness',
            'roofType',
            'elevation',
            'shape',
            'material',
            'materialPreset',
            'materials',
            'children',
            'radius',
            'sillHeight',
          ].includes(k),
        ),
      ),
    )
  return {
    doc,
    activeLevelId,
    scene: JSON.stringify({
      selection,
      activeLevelId,
      selectedForms: selection.selectedIds
        .map((id) => doc.nodes[id]?.metadata?.studioForm)
        .filter(Boolean),
      materials: Object.keys(doc.materials ?? {}),
      nodes,
    }).slice(0, 49000),
  }
}
type Journal = { history: string[]; request: string; progress: string; completed: string[] }
const empty: Journal = { history: [], request: '', progress: '', completed: [] }
export function ChatGlyph() {
  return (
    <svg aria-hidden="true" className="studio-chat-icon" width="18" height="18" viewBox="0 0 20 20">
      <defs>
        <linearGradient id="studio-chat-fill" x1="0%" y1="0%" x2="80%" y2="100%">
          <stop stopColor="#c0bdfe" />
          <stop offset="1" stopColor="#8581d4" />
        </linearGradient>
      </defs>
      <path
        fill="url(#studio-chat-fill)"
        d="M2.4 6.4C2.4 3.7 4.2 2.5 6.4 2.8L14 4c2.1.3 3.6 2 3.6 4.2v4.2c0 2.3-1.6 3.7-3.9 3.4l-5-.8-3.4 2.1.4-2.7c-2-.4-3.3-1.8-3.3-4z"
      />
      {[6.5, 10, 13.5].map((x, i) => (
        <circle key={x} cx={x} cy={8.4 + i * 0.5} r="1.1" fill="#373660" />
      ))}
    </svg>
  )
}
function StudioMark() {
  return <img alt="" className="studio-door" src="/studio-mark.svg" />
}
export const StudioContext = createContext({
  sceneId: '',
  name: '',
  projectId: '',
  ownerId: null as string | null,
  blocked: false,
  action: null as HTMLDivElement | null,
  nested: null as HTMLDivElement | null,
})
export function StudioShortcut() {
  const active = useEditor((state) => state.activeSidebarPanel)
  useEffect(() => {
    if (active === 'studio-files' || active === 'studio-capture') {
      window.dispatchEvent(
        new CustomEvent('studio-open', { detail: active === 'studio-files' ? 'Library' : 'Views' }),
      )
      showSidebarPanel('studio')
    }
  }, [active])
  return null
}
export function StudioPanel() {
  const {
    sceneId,
    name: projectName,
    projectId,
    ownerId,
    blocked,
    action,
    nested,
  } = useContext(StudioContext)
  useEffect(() => {
    document.title = projectName + ' · Studio'
  }, [projectName])
  const [tab, setTab] = useState('Chat')
  const [menu, setMenu] = useState(false)
  const [options, setOptions] = useState(false)
  const [titles, setTitles] = useState<Record<string, string>>({})
  const fileInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const open = (e: Event) => {
      setTab((e as CustomEvent<string>).detail)
      setMenu(false)
    }
    window.addEventListener('studio-open', open)
    return () => window.removeEventListener('studio-open', open)
  }, [])
  const [book, setBook] = useState<Book>(blankBook)
  const [ready, setReady] = useState(false)
  const [crop, setCrop] = useState('Full page')
  const [busyFile, setBusyFile] = useState(false)
  const [mode, setMode] = useState('Reconstruct')
  const [usage, setUsage] = useState<Usage>()
  const [thread, setThread] = useState('main')
  const [threads, setThreads] = useState<string[]>(['main'])
  const [library, setLibrary] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [category, setCategory] = useState('Notes')
  const [viewName, setViewName] = useState('')
  const camera = useRef<CameraPose | null>(null)
  const root = studioRootKey(sceneId, ownerId)
  const syncServerMeta = (patch: {
    book?: Omit<Book, 'share'>
    specs?: Record<string, PersistedArchitecturalSpec>
  }) => {
    void fetch(`/api/scenes/${encodeURIComponent(sceneId)}/studio-meta`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).catch(() => {})
  }
  useEffect(
    () =>
      subscribeCameraPose((pose) => {
        camera.current = pose
      }),
    [],
  )
  const saveBook = (next: Book) => {
    setBook(next)
    void assets(root + ':book', next).catch(() => setActivity('Workspace save failed'))
    const { share: _share, ...serverBook } = next
    syncServerMeta({ book: serverBook })
  }
  function refresh() {
    void files(root)
      .then(setLibrary)
      .catch(() => setActivity('Library unavailable'))
    void fetch('/api/studio?scene=' + encodeURIComponent(sceneId))
      .then((response) => {
        if (!response.ok) throw Error('Usage unavailable')
        return response.json()
      })
      .then(setUsage)
      .catch(() => setUsage(undefined))
  }
  useEffect(() => {
    let active = true
    refresh()
    Promise.all([
      assets<Book>(root + ':book'),
      assets<string[]>(root + ':threads'),
      fetch(`/api/scenes/${encodeURIComponent(sceneId)}/studio-meta`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([saved, list, remote]) => {
        if (!active) return
        const remoteBook = remote?.meta?.book as Omit<Book, 'share'> | undefined
        if (saved) {
          setBook(saved)
        } else if (remoteBook) {
          const hydratedBook: Book = { ...blankBook, ...remoteBook, share: false }
          setBook(hydratedBook)
          void assets(root + ':book', hydratedBook)
        } else {
          setBook(blankBook)
        }
        if (list?.length) {
          setThreads(list)
          setThread(list[0]!)
        }
        setReady(true)
      })
      .catch(() => setActivity('Project storage unavailable'))
    return () => {
      active = false
    }
  }, [root])

  const [text, setText] = useState('')
  const [activity, setActivity] = useState('')
  const [images, setImages] = useState<string[]>([])
  const [journal, setJournal] = useState<Journal>(empty)
  const [busy, setBusy] = useState(false)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  useEffect(() => {
    if (!busy) return
    const startedAt = Date.now()
    const timer = setInterval(
      () => setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000)),
      1000,
    )
    return () => clearInterval(timer)
  }, [busy])
  const [lighting, setLighting] = useState<StillRenderLighting>('daylight')
  const [presentationStyle, setPresentationStyle] = useState<StillPresentationStyle>('realistic')
  const [lens, setLens] = useState<StillCameraLens>('viewport')
  const [stillSamples, setStillSamples] = useState<StillRenderSamples>(32)
  const [stillSize, setStillSize] = useState<StillRenderSize>('auto')
  const [denoiseStill, setDenoiseStill] = useState(true)
  const [archSpec, setArchSpec] = useState<PersistedArchitecturalSpec | null>(null)
  const [qualityEval, setQualityEval] = useState<QualityEvaluation | null>(null)
  const [webGpuReady, setWebGpuReady] = useState<boolean | null>(null)
  const [print, setPrint] = useState(false)
  const [frames, setFrames] = useState<{ name: string; url: string }[]>([])
  useEffect(() => {
    setWebGpuReady(detectWebGpuSupport())
  }, [])
  const abort = useRef<AbortController | null>(null)
  const urls = useRef<string[]>([])
  const key = thread === 'main' ? root : root + ':chat:' + thread
  const unsafe = useRef(blocked)
  useEffect(() => {
    unsafe.current = blocked
    if (blocked) abort.current?.abort()
  }, [blocked])
  useEffect(() => {
    let mounted = true
    const links = urls.current
    Promise.all([
      assets<Journal>(key),
      assets<string[]>(key + ':images'),
      assets<PersistedArchitecturalSpec>(key + ':spec'),
      fetch(`/api/scenes/${encodeURIComponent(sceneId)}/studio-meta`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([saved, refs, savedSpec, remote]) => {
        if (mounted) {
          setJournal(saved ?? empty)
          setImages(refs ?? [])
          const remoteSpec = remote?.meta?.specs?.[thread] as PersistedArchitecturalSpec | undefined
          const activeSpec = savedSpec ?? remoteSpec ?? null
          setArchSpec(activeSpec)
          if (!savedSpec && remoteSpec) void assets(key + ':spec', remoteSpec)
          setQualityEval(null)
        }
      })
      .catch(() => setActivity('Browser storage unavailable'))
    return () => {
      mounted = false
      abort.current?.abort()
      for (const url of links) URL.revokeObjectURL(url)
    }
  }, [key])
  async function presentation() {
    if (abort.current) return
    const control = new AbortController()
    abort.current = control
    setElapsedSeconds(0)
    setBusy(true)
    let disposeSource: (() => void) | undefined
    try {
      const { renderStillOnDevice } = await import('@/lib/geometry/still-renderer')
      let loader:
        | Promise<{
            scene: import('three').Scene
            camera: import('three').Camera
            dispose: () => void
          }>
        | undefined
      window.dispatchEvent(
        new CustomEvent('studio:still-source', {
          detail: {
            receive: (
              promise: Promise<{
                scene: import('three').Scene
                camera: import('three').Camera
                dispose: () => void
              }>,
            ) => {
              loader = promise
            },
          },
        }),
      )
      if (!loader) throw Error('Open the 3D viewport first')
      setActivity('Preparing architectural scene…')
      const source = await loader
      disposeSource = source.dispose
      control.signal.throwIfAborted()
      const revision = JSON.stringify(getSceneDocument())
      const nav = navigator as Navigator & { deviceMemory?: number }
      const result = await renderStillOnDevice({
        sourceScene: source.scene,
        sourceCamera: source.camera,
        canvas: document.createElement('canvas'),
        width: window.innerWidth || 1440,
        height: window.innerHeight || 900,
        samples: stillSamples,
        size: stillSize,
        lighting,
        presentationStyle,
        lens,
        denoise: denoiseStill,
        coarsePointer: window.matchMedia('(pointer: coarse)').matches,
        memoryGb: nav.deviceMemory,
        signal: control.signal,
        onProgress: (p) =>
          setActivity(p.stage + (p.samples !== undefined ? ` · ${p.samples}/${stillSamples}` : '')),
      })
      if (revision !== JSON.stringify(getSceneDocument()))
        throw Error('Scene changed while tracing')
      await inspectImage(result.blob)
      const name = 'presentation-' + lighting + '-' + stillSamples + 'spp-' + Date.now() + '.png'
      await assets(root + ':render:' + name, result.blob)
      const url = URL.createObjectURL(result.blob)
      urls.current.push(url)
      setFrames((prev) => [{ name, url }, ...prev])
      download(result.blob, name)
      setActivity(
        result.mode === 'pbr-webgl'
          ? `Saved WebGL PBR presentation (${result.width}×${result.height} · WebGPU adapter unavailable on this device)`
          : result.mode === 'pbr'
            ? `Saved WebGPU PBR presentation (${result.width}×${result.height} · path tracer unsupported on this GPU)`
            : (result.denoised
                ? 'Saved denoised path-traced presentation'
                : 'Saved path-traced presentation') +
              ` (${result.width}×${result.height}, ${result.samples} spp)`,
      )
      refresh()
    } catch (e) {
      setActivity(control.signal.aborted ? 'Presentation render cancelled' : String(e))
    } finally {
      disposeSource?.()
      abort.current = null
      setBusy(false)
    }
  }
  async function render(names: View[], signal: AbortSignal) {
    const doc = getSceneDocument()
    const revision = (await sha256Hex(new TextEncoder().encode(JSON.stringify(doc)))).slice(0, 16)
    for (const url of urls.current) URL.revokeObjectURL(url)
    urls.current.length = 0
    setFrames([])
    const issues: string[] = []
    let preview: string | undefined
    for (const name of names) {
      signal.throwIfAborted()
      setActivity('Rendering ' + name + ' · ' + revision)
      const blob = await capture(
        doc,
        projectId,
        name,
        signal,
        print,
        camera.current,
        useViewer.getState().selection,
        book.front,
      )
      signal.throwIfAborted()
      const url = URL.createObjectURL(blob)
      urls.current.push(url)
      const filename =
        name + '-' + revision + (print ? '-print' : '') + '.' + blob.type.split('/')[1]
      await assets(root + ':render:' + filename, blob)
      const frame = await inspectImage(blob)
      preview = frame.preview
      for (const issue of frame.issues) issues.push(names.length > 1 ? `${name}: ${issue}` : issue)
      setFrames((prev) => [...prev, { name: filename, url }])
    }
    refresh()
    setActivity(
      'Ready to download · ' + revision + (issues.length ? ' · ' + issues.join(' · ') : ''),
    )
    return { issues, preview }
  }
  async function run(command: string, resume = false) {
    if (abort.current || !command.trim()) return
    const control = new AbortController()
    abort.current = control
    const signal = control.signal
    setElapsedSeconds(0)
    setBusy(true)
    setActivity('Preparing your design…')
    let state = resume
      ? journal
      : {
          history: [...journal.history, 'You · ' + command],
          request: command,
          progress: '',
          completed: [] as string[],
        }
    async function record(message: string, progress: string) {
      state = {
        ...state,
        history: [...state.history, message].slice(-40),
        progress: (state.progress + '\n' + progress).slice(-12000),
      }
      setJournal(state)
      await assets(key, state)
    }
    try {
      const names = localViews(command)
      if (names) {
        await render(names, signal)
        return
      }
      if (/^(?:show|export|render|view|download|capture)\b/i.test(command.trim()))
        throw Error('Choose a supported local view above. No Gemini call made.')
      if (unsafe.current) throw Error('Resolve the save error before editing.')
      const runId = randomId(32)
      setText('')
      await record(
        resume ? 'Continuing unfinished work' : 'Starting · ' + images.length + ' references',
        '',
      )
      let transportRetries = 0
      let schemaRetries = 0
      let visualRepairs = 0
      let changed = false
      let lastFindings: string[] = []
      let reviewImage: string | undefined
      let reviewDoc: string | undefined
      let currentSpec = archSpec
      for (let i = 0; i < 6; i++) {
        signal.throwIfAborted()
        const { doc, activeLevelId, scene: summary } = context()
        if (reviewDoc && reviewDoc !== JSON.stringify(doc))
          throw Error('Scene changed during review. Inspect again before correction.')
        const attachments = reviewImage ? [...images, reviewImage] : images
        const selected = JSON.stringify(useViewer.getState().selection)
        const revision = await sha256Hex(new TextEncoder().encode(JSON.stringify(doc)))
        const scene = JSON.stringify({
          mode,
          revision,
          plan: summarizePlanContext(currentSpec),
          protectedIds: book.locked,
          brief: book.share
            ? book.entries
                .filter((e) => !e.done)
                .slice(0, 18)
                .map((e) => [e.category, e.text.slice(0, 260)])
            : [],
          summary: summary.slice(0, 36500),
        }).slice(0, 49900)
        const pendingKey = key + ':pending'
        const previous =
          resume && i === 0
            ? await assets<{ id: string; signature: string }>(pendingKey)
            : undefined
        const signature = await sha256Hex(
          new TextEncoder().encode(JSON.stringify([command, scene, attachments])),
        )
        const id = previous?.signature === signature ? previous.id : randomId(32)
        const progress =
          previous?.signature === signature
            ? ((await assets<string>(pendingKey + ':progress')) ?? '')
            : (state.history.slice(-6).join('\n').slice(-2200) + '\n' + state.progress).slice(
                -14800,
              )
        await assets(pendingKey + ':progress', progress)
        await assets(pendingKey, { signature, id })
        signal.throwIfAborted()
        setActivity((usage?.model ?? 'AI') + ' · generating stage ' + (i + 1) + ' of 6…')
        let response: Response
        try {
          response = await fetch('/api/studio', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-studio-keepalive': '1',
            },
            signal,
            body: JSON.stringify({
              id,
              request: command,
              scene,
              images: attachments,
              progress,
              sceneId,
              runId,
            }),
          })
        } catch (fetchError) {
          signal.throwIfAborted()
          if (fetchError instanceof TypeError) {
            throw Error(
              'Network connection dropped while waiting for Gemini. Check Settings usage ledger before retrying.',
            )
          }
          throw fetchError
        }
        let body: {
          stage?: unknown
          meter?: {
            model: string
            tokensIn: number | null
            tokensOut: number | null
            thinkingTokens: number | null
            usd: number | null
          }
          error?: string
        }
        try {
          body = await response.json()
        } catch {
          signal.throwIfAborted()
          throw Error(
            'Incomplete response from Studio server (HTTP ' +
              response.status +
              '). Check Settings usage ledger before retrying.',
          )
        }
        signal.throwIfAborted()
        if (body.meter) await assets(pendingKey, null)
        if (body.meter)
          await record(
            body.meter.model +
              ' · ' +
              (body.meter.tokensIn ?? '?') +
              ' in / ' +
              (body.meter.tokensOut ?? '?') +
              ' out / ' +
              (body.meter.thinkingTokens ?? '?') +
              ' thinking · ' +
              (body.meter.usd === null ? 'cost unknown' : '~$' + body.meter.usd),
            '',
          )
        if (body.error) {
          if (body.error === 'Truncated stage' && transportRetries++ < 1) {
            await record(body.error, 'No changes. Truncated. Use a smaller stage.')
            continue
          }
          throw Error(body.error)
        }
        setActivity('Validating stage ' + (i + 1) + ' of 6…')
        const step = stage.parse(body.stage)
        if (step.tool === 'answer') {
          state = { ...state, request: '' }
          await record(step.message, step.message)
          if (mode === 'Inspect') {
            let inspectFindings = lastFindings
            if (inspectFindings.length === 0) {
              try {
                const verifyCheck = prepare(
                  getSceneDocument(),
                  activeLevelId,
                  { tool: 'verify_scene', input: {}, message: '', more: false },
                  randomId(32),
                )
                inspectFindings = verifyCheck.findings
              } catch {
                // Keep empty findings if model itself threw on verify_scene
              }
            }
            const evalRes = evaluateQualityGates(
              getSceneDocument(),
              currentSpec,
              command,
              inspectFindings,
            )
            setQualityEval(evalRes)
          }
          setActivity('Awaiting input')
          return
        }
        if (mode === 'Inspect' && !READ_ONLY_TOOLS.has(step.tool)) {
          await record(
            `Inspect mode blocked geometry mutation (${step.tool}).`,
            `Blocked mutating tool ${step.tool} because mode is Inspect. Respond with verify_scene or answer.`,
          )
          if (schemaRetries++ < 1) continue
          throw Error(`Inspect mode cannot execute mutating stage ${step.tool}.`)
        }
        const fingerprint = JSON.stringify([step.tool, step.input])
        if (state.completed.includes(fingerprint)) throw Error('Duplicate stage stopped')
        if (
          JSON.stringify(doc) !== JSON.stringify(getSceneDocument()) ||
          selected !== JSON.stringify(useViewer.getState().selection)
        )
          throw Error('Scene changed. Continue from the current model.')
        signal.throwIfAborted()
        let proposal: ReturnType<typeof prepare> | undefined
        try {
          if (step.readings?.some((r) => r.source >= images.length))
            throw Error('Reading cites an absent reference')
          if (
            images.length > 1 &&
            mode === 'Reconstruct' &&
            step.tool === 'author_scene' &&
            new Set(step.readings?.map((r) => r.source)).size < images.length
          )
            throw Error('Provide dimension readings from every drawing before construction')
          proposal = prepare(doc, activeLevelId, step, id)
          if (
            proposal.patch &&
            [...proposal.patch.nodeDeletes, ...proposal.patch.nodeUpdates].some((n) =>
              book.locked.includes('node' in n ? n.node.id : n.id),
            )
          )
            throw Error('Protected geometry would change. Select a different target.')
        } catch (error) {
          const { summary, detail } = formatStageError(step.tool, error)
          const isEnvTool = [
            'add_tree',
            'add_hedge',
            'add_planting',
            'add_site_surface',
            'add_rock',
          ].includes(step.tool)
          await record(
            summary + '\nDetails: ' + detail,
            'Rejected ' + detail + ' Correct this stage only.',
          )
          if (detail.includes('Conflicting drawings')) throw Error(summary)
          if (schemaRetries++ < 2) {
            setActivity('Correcting ' + step.tool + '…')
            continue
          }
          if (isEnvTool && changed) {
            await record(
              `Skipped optional ${step.tool} adjustment; architectural model retained.`,
              '',
            )
          } else {
            throw Error(summary)
          }
        }
        signal.throwIfAborted()
        if (proposal) {
          setActivity(`Applying ${step.tool.replaceAll('_', ' ')} · stage ${i + 1} of 6…`)
          if (
            proposal.patch &&
            !applySceneOperationPatch(proposal.patch, { undoable: true, localEdit: true })
          )
            throw Error(
              'Studio did not accept this patch. Finish the current edit before continuing.',
            )
          if (proposal.patch && step.tool === 'author_scene') {
            useEditor.getState().setPhase('building')
            const viewer = useViewer.getState()
            viewer.setWallMode('up')
            viewer.setLevelMode('stacked')
            const bounds = computeSceneBoundsXZ(getSceneDocument().nodes)
            if (bounds) emitter.emit('camera-controls:fit-scene', { bounds })
          }
          if (proposal.patch) {
            await new Promise<void>((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
            )
          }
          lastFindings = proposal.findings
          if (
            step.tool === 'plan_architecture' &&
            'plan' in proposal.result &&
            proposal.result.plan
          ) {
            const nextSpec: PersistedArchitecturalSpec = {
              plan: proposal.result.plan as PersistedArchitecturalSpec['plan'],
              sceneRevision: revision,
              updatedAt: new Date().toISOString(),
            }
            currentSpec = nextSpec
            setArchSpec(nextSpec)
            await assets(key + ':spec', nextSpec)
            syncServerMeta({ specs: { [thread]: nextSpec } })
            const dir = nextSpec.plan.presentationDirection
            if (dir?.lighting && STILL_LIGHTING_MODES.some((m) => m.id === dir.lighting)) {
              setLighting(dir.lighting as StillRenderLighting)
            }
            if (dir?.style && STILL_PRESENTATION_STYLES.some((s) => s.id === dir.style)) {
              setPresentationStyle(dir.style as StillPresentationStyle)
            }
          } else if (currentSpec) {
            const resObj = proposal.result as Record<string, unknown>
            const extractIds = (obj: Record<string, unknown> | undefined) => {
              if (!obj) return []
              const out: string[] = []
              if (typeof obj.id === 'string') out.push(obj.id)
              if (Array.isArray(obj.ids)) {
                for (const x of obj.ids) if (typeof x === 'string') out.push(x)
              }
              return out
            }
            const patchIds = proposal.patch
              ? [
                  ...proposal.patch.nodeCreates.map((c) => c.node.id),
                  ...proposal.patch.nodeUpdates.map((u) => u.id),
                ]
              : []
            const producedIds = [...new Set([...extractIds(resObj), ...patchIds])]
            const rawCalls = Array.isArray(resObj.calls)
              ? (resObj.calls as Array<{
                  tool?: unknown
                  status?: unknown
                  result?: Record<string, unknown>
                }>)
              : undefined
            const subCalls = rawCalls
              ?.filter(
                (c): c is { tool: string; status?: unknown; result?: Record<string, unknown> } =>
                  typeof c.tool === 'string',
              )
              .map((c) => ({
                tool: c.tool,
                ok: c.status !== 'refused',
                producedIds: extractIds(c.result),
              }))
            const postRev = await sha256Hex(
              new TextEncoder().encode(JSON.stringify(getSceneDocument())),
            )
            const nextSpec = advancePlanTasks(currentSpec, step.tool, producedIds, postRev, {
              ok: true,
              revisionChanged: Boolean(proposal.patch) || postRev !== revision,
              subCalls,
            })
            currentSpec = nextSpec
            setArchSpec(nextSpec)
            await assets(key + ':spec', nextSpec)
            syncServerMeta({ specs: { [thread]: nextSpec } })
          }
          state = { ...state, completed: [...state.completed, fingerprint] }
          await record(
            [
              step.message,
              ...(step.readings ?? []).map(
                (r) =>
                  'Reference ' +
                  (r.source + 1) +
                  ' · ' +
                  r.view +
                  ' · ' +
                  r.key +
                  ' = ' +
                  r.reading,
              ),
              ...proposal.findings
                .slice(0, 3)
                .map((message) => 'Review · ' + message.split(':')[0]),
            ].join('\n'),
            step.tool +
              ' completed. ' +
              step.message +
              ' ' +
              JSON.stringify(proposal.result).slice(0, 3500) +
              ' ' +
              JSON.stringify(proposal.inspection).slice(0, 1600),
          )
          changed ||= Boolean(proposal.patch)
        }
        if (!step.more) {
          if (changed) {
            try {
              setActivity('Inspecting the generated model…')
              const inspected = JSON.stringify(getSceneDocument())
              const review = await render(['front', 'isometric'], signal)
              const evalRes = evaluateQualityGates(
                getSceneDocument(),
                currentSpec,
                command,
                proposal?.findings ?? lastFindings,
                review?.issues ?? [],
              )
              setQualityEval(evalRes)
              const issues = [...evalRes.blockingIssues]
              const passedGates = evalRes.gates.filter((g) => g.passed).length
              await record(
                `Inspection · saved front & isometric views · Quality Gates ${passedGates}/${evalRes.gates.length}` +
                  (issues.length ? ' · ' + issues.slice(0, 3).join(' · ') : ' · passed'),
                evalRes.advisories.length ? 'Advisories: ' + evalRes.advisories.join(' ') : '',
              )
              if (issues.length && i < 5 && visualRepairs < 2) {
                visualRepairs++
                reviewDoc = inspected
                if (images.length < 6) reviewImage = review?.preview
                await record(
                  'Reviewing flagged details',
                  'Correct only confirmed Quality Gate deficiencies with a targeted native edit or architectural_form update. Preserve all protected and unaffected geometry. ' +
                    (reviewImage
                      ? 'Final attachment is current model inspection, not a reference. '
                      : '') +
                    issues.join(' ').slice(0, 1500),
                )
                continue
              }
            } catch (e) {
              signal.throwIfAborted()
              setActivity('Model applied. Inspection failed · ' + String(e))
              return
            }
          }
          state = { ...state, request: '' }
          setJournal(state)
          await assets(key, state)
          setActivity('Inspect the model and findings')
          return
        }
      }
      setActivity('Stage limit reached. Continue to resume.')
    } catch (e) {
      setActivity(
        signal.aborted
          ? 'Cancelled · completed stages retained'
          : e instanceof Error
            ? e.message
            : String(e),
      )
    } finally {
      refresh()
      abort.current = null
      setBusy(false)
    }
  }
  const selection = useViewer((v) => v.selection)
  const report = (e: unknown) => setActivity(String(e))
  async function attach(list: File[]) {
    setBusyFile(true)
    try {
      let refs = images
      for (const file of list) {
        const next =
          file.type === 'application/pdf' ? await pages(file, crop) : [await reference(file, crop)]
        if (!next.length) continue
        if (refs.length + next.length > 6) throw Error('Attach up to six images per conversation.')
        await assets(root + ':file:' + randomId(8) + '-' + file.name, file)
        refs = refs.concat(next)
        await assets(key + ':images', refs)
        setImages(refs)
      }
      refresh()
    } catch (e) {
      report(e)
    } finally {
      setBusyFile(false)
    }
  }
  function add(text: string, group = category) {
    saveBook({ ...book, entries: [{ category: group, text, done: false }, ...book.entries] })
    setDraft('')
  }
  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (tab === 'Chat' && scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight
  }, [journal, tab, frames])
  useEffect(() => {
    let mounted = true
    Promise.all(
      threads.map(async (id) => {
        const data =
          id === thread
            ? journal
            : await assets<Journal>(id === 'main' ? root : root + ':chat:' + id)
        return [
          id,
          data?.history.find((line) => line.startsWith('You · '))?.slice(6, 96) || 'New chat',
        ]
      }),
    )
      .then((pairs) => {
        if (mounted) setTitles(Object.fromEntries(pairs))
      })
      .catch(report)
    return () => {
      mounted = false
    }
  }, [threads, thread, journal, root])
  function choose(id: string) {
    showSidebarPanel('studio')
    setTab('Chat')
    setMenu(false)
    if (id === thread) return
    setThread(id)
    setText('')
    setFrames([])
    setActivity('')
    setJournal(empty)
    setImages([])
  }
  async function createThread() {
    const next = [randomId(16), ...threads]
    await assets(root + ':threads', next)
    setThreads(next)
    choose(next[0]!)
  }
  if (!ready) return <p>{activity || 'Opening Studio…'}</p>
  const failed = journal.history.filter((line) => /refused|truncated|failed/i.test(line)).length
  const title = titles[thread] || projectName
  return (
    <section className="studio">
      {action &&
        createPortal(
          <button
            className="studio-new"
            title="New chat"
            aria-label="New chat"
            disabled={busy || busyFile}
            onClick={() => createThread().catch(report)}
          >
            <Plus size={16} />
          </button>,
          action,
        )}
      {nested &&
        createPortal(
          threads.map((id) => (
            <SidebarNestedButton
              key={id}
              disabled={busy || busyFile}
              title={titles[id]}
              aria-current={thread === id ? 'page' : undefined}
              onClick={() => choose(id)}
            >
              {titles[id] ?? 'New chat'}
            </SidebarNestedButton>
          )),
          nested,
        )}
      <header>
        <strong title={title}>{tab === 'Chat' ? title : tab}</strong>
        <button aria-label="Studio tools" aria-expanded={menu} onClick={() => setMenu(!menu)}>
          <Ellipsis size={17} />
        </button>
      </header>
      {menu && (
        <nav>
          {['Chat', 'Views', 'Measure', 'Workspace', 'Library', 'Settings'].map((t) => (
            <button
              key={t}
              aria-pressed={tab === t}
              onClick={() => {
                setTab(t)
                setMenu(false)
              }}
            >
              {t}
            </button>
          ))}
        </nav>
      )}
      <div
        ref={scroll}
        className={tab === 'Views' ? 'studio-scroll studio-views' : 'studio-scroll'}
      >
        {selection.selectedIds.length === 1 && (
          <FormParamInspector
            nodeId={selection.selectedIds[0]!}
            onApplied={(msg) => setActivity(msg)}
            onError={report}
          />
        )}
        {tab === 'Chat' && (
          <>
            {journal.history.length === 0 ? (
              <article>
                <h3>What are you designing?</h3>Describe a space or attach a plan. Select geometry
                in the editor to focus your changes.
              </article>
            ) : (
              <>
                <details className="studio-run">
                  <summary>
                    <span>
                      <StudioMark />
                    </span>
                    <strong>Architect · {mode}</strong> Run details <ChevronDown size={12} />
                  </summary>
                  <p>
                    {usage?.model} · {selection.selectedIds.length} selected · {images.length}{' '}
                    references
                  </p>
                </details>
                {archSpec && (
                  <details className="studio-run" data-testid="architectural-plan">
                    <summary>
                      <strong>Plan · {archSpec.plan.typology}</strong>{' '}
                      {archSpec.plan.tasks.filter((t) => t.status === 'done').length}/
                      {archSpec.plan.tasks.length} tasks <ChevronDown size={12} />
                    </summary>
                    <p>
                      {archSpec.plan.concept}
                      {'\n'}Language: {archSpec.plan.designLanguage}
                      {'\n'}Principles: {archSpec.plan.principles.join(', ')}
                    </p>
                    {archSpec.plan.tasks.map((task) => (
                      <p key={task.id}>
                        {task.status === 'done' ? '✓' : '○'} {task.title} ({task.tool})
                      </p>
                    ))}
                  </details>
                )}
                {qualityEval && (
                  <details className="studio-run" data-testid="quality-gates">
                    <summary>
                      <strong>
                        Quality Gates · {qualityEval.gates.filter((g) => g.passed).length}/
                        {qualityEval.gates.length}
                      </strong>{' '}
                      {qualityEval.passed ? 'passed' : 'needs review'} <ChevronDown size={12} />
                    </summary>
                    {qualityEval.gates.map((gate) => (
                      <p key={gate.id}>
                        {gate.passed ? '✓' : '✕'} {gate.label}: {gate.summary}
                      </p>
                    ))}
                  </details>
                )}
                <details open className="studio-activity">
                  <summary>
                    <ListTree size={16} />
                    <strong>Activity</strong>
                    {journal.history.length} steps {failed > 0 && <em>· {failed} failed</em>}
                    <ChevronDown size={14} />
                  </summary>
                  {journal.history.map((line, i) => {
                    const bad = /refused|truncated|failed|rejected/i.test(line)
                    const Icon = line.startsWith('You ·') || bad ? Pencil : BookOpen
                    const headline = line.split('\n')[0] ?? line
                    return (
                      <details key={i + line.slice(0, 12)} className="studio-step" data-error={bad}>
                        <summary>
                          <Icon size={16} />
                          <span>{headline}</span>
                          {bad ? <em>Issue</em> : <Check size={12} />}
                          <ChevronRight size={14} />
                        </summary>
                        <p>{line}</p>
                      </details>
                    )
                  })}
                </details>
                <p className="studio-answer">{(journal.history.at(-1) ?? '').split('\n')[0]}</p>
              </>
            )}
            {journal.request && !busy && (
              <button onClick={() => run(journal.request, true)}>Continue unfinished work</button>
            )}
          </>
        )}
        {tab === 'Views' && (
          <>
            <h3>Export from this model</h3>
            <label>
              Front orientation
              <select
                value={book.front}
                onChange={(e) => saveBook({ ...book, front: e.target.value as Book['front'] })}
              >
                {['street', 'north', 'south', 'east', 'west'].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <label>
              <input type="checkbox" checked={print} onChange={(e) => setPrint(e.target.checked)} />{' '}
              High resolution
            </label>
            <div className="studio-grid">
              {[
                ...views,
                'plan',
                'interior',
                'exploded',
                'current',
                'all elevations',
                'all views',
              ].map((v) => (
                <button key={v} disabled={busy} onClick={() => run('export ' + v)}>
                  {v}
                </button>
              ))}
            </div>
            {frames.length > 0 && (
              <button onClick={() => printSheets(frames, projectName).catch(report)}>
                Print sheets / Save PDF
              </button>
            )}
            <h3>Presentation · current camera</h3>
            <label>
              Lighting preset
              <select
                value={lighting}
                disabled={busy}
                onChange={(e) => setLighting(e.target.value as StillRenderLighting)}
              >
                {STILL_LIGHTING_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="studio-row">
              <label>
                Presentation style
                <select
                  aria-label="Presentation style"
                  value={presentationStyle}
                  disabled={busy}
                  onChange={(e) => setPresentationStyle(e.target.value as StillPresentationStyle)}
                >
                  {STILL_PRESENTATION_STYLES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Camera lens
                <select
                  aria-label="Camera lens"
                  value={lens}
                  disabled={busy}
                  onChange={(e) => setLens(e.target.value as StillCameraLens)}
                >
                  {STILL_LENS_OPTIONS.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="studio-row">
              <label>
                Samples
                <select
                  value={stillSamples}
                  disabled={busy}
                  onChange={(e) => setStillSamples(Number(e.target.value) as StillRenderSamples)}
                >
                  <option value={16}>16 (Quick)</option>
                  <option value={32}>32 (Balanced)</option>
                  <option value={64}>64 (Fine)</option>
                </select>
              </label>
              <label>
                Size
                <select
                  value={stillSize}
                  disabled={busy}
                  onChange={(e) => setStillSize(e.target.value as StillRenderSize)}
                >
                  <option value="auto">Auto (up to 2560px)</option>
                  <option value="compact">Compact (1280px)</option>
                </select>
              </label>
            </div>
            <label>
              <input
                type="checkbox"
                checked={denoiseStill}
                disabled={busy}
                onChange={(e) => setDenoiseStill(e.target.checked)}
              />{' '}
              Edge-preserving denoise
            </label>
            <button disabled={busy} onClick={() => void presentation()}>
              {webGpuReady === false
                ? 'Render PBR still · WebGL'
                : `Trace ${stillSamples} samples · WebGPU`}
            </button>
            <h3>Saved cameras</h3>
            <div className="studio-row">
              <input
                placeholder="Camera name"
                value={viewName}
                onChange={(e) => setViewName(e.target.value)}
              />
              <button
                onClick={() => {
                  const pose = camera.current
                  if (!pose) return report('Move the camera first')
                  saveBook({
                    ...book,
                    cameras: [
                      ...book.cameras,
                      { name: viewName || 'View ' + (book.cameras.length + 1), pose },
                    ],
                  })
                  setViewName('')
                }}
              >
                Save
              </button>
            </div>
            {book.cameras.map((c, i) => (
              <div key={i + c.name} className="studio-row">
                <button
                  onClick={() => emitter.emit('camera-controls:apply-pose', c.pose as CameraPose)}
                >
                  {c.name}
                </button>
                <button
                  onClick={() =>
                    saveBook({ ...book, cameras: book.cameras.filter((x) => x !== c) })
                  }
                >
                  Remove
                </button>
              </div>
            ))}
          </>
        )}
        {['Chat', 'Views'].includes(tab) &&
          frames.map((f) => (
            <a key={f.name} href={f.url} download={f.name}>
              <img alt={f.name} src={f.url} />
              Download {f.name}
            </a>
          ))}
        {tab === 'Measure' && <Measure book={book} save={saveBook} add={add} />}
        {tab === 'Workspace' && (
          <>
            <h3>Project brief</h3>
            <textarea
              placeholder="Project description"
              value={book.description}
              onChange={(e) => saveBook({ ...book, description: e.target.value })}
            />
            <label>
              <input
                type="checkbox"
                checked={book.share}
                onChange={(e) => saveBook({ ...book, share: e.target.checked })}
              />{' '}
              Include open entries in Gemini requests
            </label>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {[
                'Notes',
                'Tasks',
                'Milestones',
                'Faculty corrections',
                'Design requirements',
                'Specifications',
                'Decisions',
                'Deliverables',
              ].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <textarea
              value={draft}
              placeholder="Write an entry"
              onChange={(e) => setDraft(e.target.value)}
            />
            <button disabled={!draft.trim()} onClick={() => add(draft)}>
              Add entry
            </button>
            {book.entries.map((entry, i) => (
              <article key={i + entry.text}>
                <label>
                  <input
                    type="checkbox"
                    checked={entry.done}
                    onChange={() =>
                      saveBook({
                        ...book,
                        entries: book.entries.map((x) =>
                          x === entry ? { ...x, done: !x.done } : x,
                        ),
                      })
                    }
                  />
                  {entry.category}
                </label>
                <p>{entry.text}</p>
                <button
                  onClick={() =>
                    saveBook({ ...book, entries: book.entries.filter((x) => x !== entry) })
                  }
                >
                  Remove
                </button>
              </article>
            ))}
          </>
        )}
        {tab === 'Library' && (
          <>
            <h3>Project files</h3>
            <div className="studio-row">
              <button onClick={() => backup(root, projectName, false, ownerId).catch(report)}>
                Backup
              </button>
              <button
                disabled={busy || blocked}
                onClick={() => backup(root, projectName, true, ownerId).catch(report)}
              >
                Duplicate
              </button>
            </div>
            <label>
              Restore a copy
              <input
                type="file"
                accept=".json"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  try {
                    if (file.size > 120000000) throw Error('120 MB limit')
                    await restore(JSON.parse(await file.text()), ownerId)
                  } catch (e) {
                    report(e)
                  }
                }}
              />
            </label>
            <h3>References and captures</h3>
            {library.map((k) => (
              <div className="studio-row" key={k}>
                <button
                  onClick={async () => {
                    const file = await assets<Blob>(k)
                    if (file) download(file, k.split(':').pop()!)
                  }}
                >
                  {k.slice(root.length + 1)}
                </button>
                {k.startsWith(root + ':file:') && (
                  <button
                    disabled={busyFile || busy}
                    onClick={async () => {
                      const file = await assets<Blob>(k)
                      if (file)
                        await attach([new File([file], k.split(':').pop()!, { type: file.type })])
                      setTab('Chat')
                    }}
                  >
                    Attach
                  </button>
                )}
              </div>
            ))}
          </>
        )}
        {tab === 'Settings' && (
          <>
            <h3>Gemini connection</h3>
            <p>{usage?.configured ? usage.model : 'Disabled or unavailable'}</p>
            <h3>Project usage</h3>
            {usage && <p>Month including pending usage · ${usage.month.toFixed(6)}</p>}
            {usage?.records?.map((r) => (
              <p key={r.id}>
                {r.status} · {r.tokensIn} in ({r.cached} cached) · {r.tokensOut} out ·{' '}
                {r.thinkingTokens} thinking · {r.usd == null ? 'held $' + r.held : '~$' + r.usd}
              </p>
            ))}
            <h3>Geometry protection</h3>
            <button
              disabled={busy || !selection.selectedIds.length}
              onClick={() =>
                saveBook({
                  ...book,
                  locked: Array.from(new Set([...book.locked, ...selection.selectedIds])),
                })
              }
            >
              Protect selection from AI
            </button>
            <button disabled={busy} onClick={() => saveBook({ ...book, locked: [] })}>
              Release protected nodes ({book.locked.length})
            </button>
            <h3>Lighting</h3>
            <input
              aria-label="Time of day"
              type="range"
              min="0"
              max="1439"
              onChange={(e) => useViewer.getState().setTimeOfDayMinutes(Number(e.target.value))}
            />
            <div className="studio-grid">
              {(['clear', 'fair', 'cloudy', 'overcast'] as const).map((w) => (
                <button key={w} onClick={() => useViewer.getState().setWeather(w)}>
                  {w}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      <footer>
        {busy && <progress aria-label="Studio working" className="studio-progress" />}
        <div role="status">
          {blocked
            ? 'Editing paused · resolve save issue'
            : busyFile
              ? 'Reading reference…'
              : activity}
          {!blocked && !busyFile && /USD ceiling/i.test(activity) && (
            <>
              {' '}
              <button
                type="button"
                onClick={() => {
                  setTab('Settings')
                  setMenu(false)
                }}
              >
                Open Settings
              </button>
            </>
          )}
        </div>
        {busy && (
          <div className="studio-row">
            <span>{elapsedSeconds}s elapsed</span>
            <button onClick={() => abort.current?.abort()}>Cancel</button>
          </div>
        )}
        {tab === 'Chat' && !busy && (
          <div className="studio-compose">
            {options && (
              <div className="studio-row">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button aria-label="Intent" className="studio-intent" type="button">
                      {mode} <ChevronDown aria-hidden size={14} />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuRadioGroup value={mode} onValueChange={setMode}>
                      {['Reconstruct', 'Design', 'Refine', 'Inspect'].map((intent) => (
                        <DropdownMenuRadioItem key={intent} value={intent}>
                          {intent}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
                <select aria-label="Crop" value={crop} onChange={(e) => setCrop(e.target.value)}>
                  {['Full page', 'Top left', 'Top right', 'Bottom left', 'Bottom right'].map(
                    (m) => (
                      <option key={m}>{m}</option>
                    ),
                  )}
                </select>
              </div>
            )}
            <div className="studio-row">
              {images.map((src, i) => (
                <button
                  title="Detach image"
                  key={i + src.slice(-15)}
                  onClick={() => {
                    const refs = images.filter((_, j) => j !== i)
                    setImages(refs)
                    void assets(key + ':images', refs)
                  }}
                >
                  <img src={src} alt={'Detach ' + (i + 1)} />
                </button>
              ))}
            </div>
            <textarea
              aria-label="Message Studio"
              value={text}
              placeholder="Describe a change, or type / for views"
              onChange={(e) => {
                if (e.target.value === '/') {
                  setTab('Views')
                  return
                }
                setText(e.target.value)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !busyFile) {
                  e.preventDefault()
                  void run(text)
                }
              }}
            />
            <div className="studio-controls">
              <button title="Studio tools" aria-label="Open tools" onClick={() => setMenu(!menu)}>
                <Puzzle size={17} />
              </button>
              <input
                ref={fileInput}
                hidden
                disabled={busyFile}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => {
                  void attach(Array.from(e.target.files ?? []))
                  e.target.value = ''
                }}
              />
              <button
                aria-label="Attach"
                title={'Attach · ' + crop}
                onClick={() => fileInput.current?.click()}
              >
                <Paperclip size={17} />
              </button>
              <button
                className="studio-mode"
                aria-label="Architect options"
                onClick={() => setOptions(!options)}
              >
                <StudioMark />
                <strong>Architect</strong>
                <span>{mode}</span>
                <ChevronDown size={13} />
              </button>
              <button
                aria-label="Send"
                className="primary"
                disabled={!text.trim() || busyFile}
                onClick={() => run(text)}
              >
                <ArrowUp size={16} />
              </button>
            </div>
          </div>
        )}
      </footer>
    </section>
  )
}
