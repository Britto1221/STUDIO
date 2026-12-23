export type StillRenderSamples = 16 | 32 | 64;
export type StillRenderLighting = "model" | "daylight" | "overcast" | "interior";
export type StillRenderSize = "auto" | "compact";

export type StillRenderProgress = {
  stage: "preparing" | "building" | "compiling" | "rendering" | "denoising";
  progress: number | null;
  samples?: number;
};

/** Budget of active path slots for the pinned tracer; lower it on constrained devices. */
export function stillRenderFrameBudget(input: { coarsePointer: boolean; memoryGb?: number }) {
  const constrained = input.coarsePointer || (input.memoryGb != null && input.memoryGb <= 4);
  return constrained ? 65_536 : 250_000;
}

/** Render at the device's output target using the viewport's aspect ratio. */
export function stillRenderDimensions(input: {
  width: number;
  height: number;
  samples: StillRenderSamples;
  size?: StillRenderSize;
  coarsePointer: boolean;
  memoryGb?: number;
  maxTextureDimension?: number;
}) {
  const hasViewport = Number.isFinite(input.width) && input.width > 0 && Number.isFinite(input.height) && input.height > 0;
  const width = hasViewport ? input.width : 1024;
  const height = hasViewport ? input.height : 576;
  const constrained = input.coarsePointer || (input.memoryGb != null && input.memoryGb <= 4);
  const autoEdge = constrained
    ? input.samples === 64 ? 1536 : 1280
    : input.samples === 64 ? 2560 : input.samples === 32 ? 1920 : 1280;
  const preferredEdge = input.size === "compact" ? 1280 : autoEdge;
  const edge = Math.max(2, Math.min(preferredEdge, input.maxTextureDimension ?? Infinity, hasViewport ? Infinity : 1024));
  const scale = edge / Math.max(width, height);
  const even = (value: number) => Math.max(2, Math.floor((value * scale) / 2) * 2);
  return { width: even(width), height: even(height) };
}
