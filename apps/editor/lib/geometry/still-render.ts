export type StillRenderSamples = 16 | 32 | 64
export type StillRenderLighting =
  | 'model'
  | 'daylight'
  | 'morning'
  | 'golden-hour'
  | 'overcast'
  | 'evening'
  | 'night'
  | 'interior'
  | 'studio'
export type StillRenderSize = 'auto' | 'compact'
export type StillPresentationStyle = 'realistic' | 'clay' | 'miniature'
export type StillCameraLens = 'viewport' | '24' | '35' | '50'

export const STILL_PRESENTATION_STYLES: readonly { id: StillPresentationStyle; label: string }[] = [
  { id: 'realistic', label: 'Realistic PBR' },
  { id: 'clay', label: 'White clay model' },
  { id: 'miniature', label: 'Architectural miniature' },
] as const

export const STILL_LENS_OPTIONS: readonly { id: StillCameraLens; label: string; fov?: number }[] = [
  { id: 'viewport', label: 'Match viewport' },
  { id: '24', label: '24 mm Wide exterior', fov: 53 },
  { id: '35', label: '35 mm Architectural', fov: 38 },
  { id: '50', label: '50 mm Detail / Massing', fov: 27 },
] as const

export const STILL_LIGHTING_MODES: readonly { id: StillRenderLighting; label: string }[] = [
  { id: 'daylight', label: 'Natural daylight' },
  { id: 'morning', label: 'Morning sunlight' },
  { id: 'golden-hour', label: 'Golden hour' },
  { id: 'overcast', label: 'Soft overcast' },
  { id: 'evening', label: 'Evening twilight' },
  { id: 'night', label: 'Night illumination' },
  { id: 'interior', label: 'Interior illumination' },
  { id: 'studio', label: 'Architectural studio' },
  { id: 'model', label: 'Match viewport' },
] as const

export type StillRenderProgress = {
  stage: 'preparing' | 'building' | 'compiling' | 'rendering' | 'denoising'
  progress: number | null
  samples?: number
}

export function detectWebGpuSupport(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'gpu' in navigator &&
    Boolean((navigator as Navigator & { gpu?: unknown }).gpu)
  )
}

/** Budget of active path slots for the pinned tracer; lower it on constrained devices. */
export function stillRenderFrameBudget(input: { coarsePointer: boolean; memoryGb?: number }) {
  const constrained = input.coarsePointer || (input.memoryGb != null && input.memoryGb <= 4)
  return constrained ? 65_536 : 250_000
}

/** Render at the device's output target using the viewport's aspect ratio. */
export function stillRenderDimensions(input: {
  width: number
  height: number
  samples: StillRenderSamples
  size?: StillRenderSize
  coarsePointer: boolean
  memoryGb?: number
  maxTextureDimension?: number
}) {
  const hasViewport =
    Number.isFinite(input.width) &&
    input.width > 0 &&
    Number.isFinite(input.height) &&
    input.height > 0
  const width = hasViewport ? input.width : 1024
  const height = hasViewport ? input.height : 576
  const constrained = input.coarsePointer || (input.memoryGb != null && input.memoryGb <= 4)
  const autoEdge = constrained
    ? input.samples === 64
      ? 1536
      : 1280
    : input.samples === 64
      ? 2560
      : input.samples === 32
        ? 1920
        : 1280
  const preferredEdge = input.size === 'compact' ? 1280 : autoEdge
  const edge = Math.max(
    2,
    Math.min(preferredEdge, input.maxTextureDimension ?? Infinity, hasViewport ? Infinity : 1024),
  )
  const scale = edge / Math.max(width, height)
  const even = (value: number) => Math.max(2, Math.floor((value * scale) / 2) * 2)
  return { width: even(width), height: even(height) }
}
