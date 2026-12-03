import type { TaskMode, Transform } from "@/lib/vision/schemas";
import { canvasToBlob, imgToCanvas, makeCanvas, type Img } from "./ops";
import { prepareWithoutOpenCV, withSketchBase, type StructuralImages } from "./opencv-structural";
import { runPipelineAsync } from "./pipeline";
import type { StructuralRequest, StructuralResponse } from "./structural.worker";
import type { FingerprintRequest, FingerprintResponse } from "./sketch.worker";
import { suggestStructuralReferences, type ImageKind, type StructuralEvidence, type StructuralRole } from "./structural-plan";

export type PreparedAsset = {
  role: StructuralRole | "annotated" | "constraint_map" | "mask_editable" | "mask_protected" | "depth_map" | "styled_plan";
  blob: Blob;
  width: number;
  height: number;
};

export async function decodeReference(file: Blob, maxEdge = 1600): Promise<Img> {
  const source = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, maxEdge / Math.max(source.width, source.height));
    const width = Math.max(1, Math.round(source.width * scale));
    const height = Math.max(1, Math.round(source.height * scale));
    const canvas = makeCanvas(width, height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = "high";
    context.drawImage(source, 0, 0, width, height);
    return context.getImageData(0, 0, width, height);
  } finally {
    source.close();
  }
}

export async function runStructuralImages(image: Img, roles: StructuralRole[], signal?: AbortSignal, detectPlanRegions = false, removeRuledLines = true): Promise<StructuralImages> {
  if (!roles.length) return { outputs: [], evidence: { source: "canvas", references: [] } };
  try {
    signal?.throwIfAborted();
    return await new Promise<StructuralImages>((resolve, reject) => {
      const worker = new Worker(new URL("./structural.worker.ts", import.meta.url), { type: "module" });
      const abort = () => {
        finish();
        reject(signal?.reason);
      };
      const timer = setTimeout(() => {
        finish();
        reject(new Error("Could not load structural processing."));
      }, 25_000);
      function finish() {
        worker.terminate();
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
      }
      signal?.addEventListener("abort", abort, { once: true });
      worker.onmessage = ({ data }: MessageEvent<StructuralResponse>) => {
        finish();
        if ("error" in data) reject(new Error(data.error));
        else resolve(data);
      };
      worker.onerror = () => {
        finish();
        reject(new Error("Image processing is unavailable."));
      };
      const transferable = { width: image.width, height: image.height, data: image.data.slice() };
      const request: StructuralRequest = { image: transferable, roles, detectPlanRegions, removeRuledLines };
      try {
        worker.postMessage(request, [transferable.data.buffer]);
      } catch (error) {
        finish();
        reject(error);
      }
    });
  } catch {
    signal?.throwIfAborted();
    return withSketchBase(image, roles, removeRuledLines, prepareWithoutOpenCV);
  }
}

export async function prepareStructuralReferences(
  file: Blob,
  options: { imageKind: ImageKind; mode?: TaskMode; transforms?: Transform[]; signal?: AbortSignal },
): Promise<{ assets: PreparedAsset[]; evidence: StructuralEvidence }> {
  const { imageKind, mode, transforms = [], signal } = options;
  const roles = suggestStructuralReferences(imageKind, mode);
  signal?.throwIfAborted();
  if (!roles.length && !transforms.length) return { assets: [], evidence: { source: "canvas", references: [] } };
  const transformed = await runPipelineAsync(await decodeReference(file), transforms);
  return prepareStructuralPixels(transformed, roles, transforms.length > 0, signal);
}

export async function prepareStructuralPixels(
  transformed: Img,
  roles: StructuralRole[],
  includeEdited: boolean,
  signal?: AbortSignal,
  detectPlanRegions = false,
  removeRuledLines = true,
): Promise<{ assets: PreparedAsset[]; evidence: StructuralEvidence; planRegions?: Uint8Array }> {
  const { outputs, evidence, planRegions } = await runStructuralImages(transformed, roles, signal, detectPlanRegions, removeRuledLines);
  if (includeEdited && !outputs.some(({ role }) => role === "cleaned" || role === "sketch_clean")) {
    outputs.unshift({ role: "cleaned", image: transformed });
    evidence.references.unshift("cleaned");
  }
  signal?.throwIfAborted();
  const assets = await Promise.all(outputs.map(async ({ role, image }) => ({
    role,
    blob: await canvasToBlob(imgToCanvas(image)),
    width: image.width,
    height: image.height,
  })));
  signal?.throwIfAborted();
  return { assets, evidence, planRegions };
}

/** Perceptual fingerprint of a reference's drawing, computed locally in a worker. */
export async function fingerprintReference(file: Blob, signal?: AbortSignal): Promise<string[]> {
  const image = await decodeReference(file, 1000);
  signal?.throwIfAborted();
  return new Promise<string[]>((resolve, reject) => {
    const worker = new Worker(new URL("./sketch.worker.ts", import.meta.url), { type: "module" });
    const finish = () => { worker.terminate(); signal?.removeEventListener("abort", abort); };
    const abort = () => { finish(); reject(signal?.reason); };
    signal?.addEventListener("abort", abort, { once: true });
    worker.onmessage = ({ data }: MessageEvent<FingerprintResponse>) => {
      finish();
      if ("error" in data) reject(new Error(data.error));
      else resolve(data.print);
    };
    worker.onerror = () => { finish(); reject(new Error("Image comparison is unavailable.")); };
    const request: FingerprintRequest = { image };
    worker.postMessage(request, [image.data.buffer]);
  });
}
