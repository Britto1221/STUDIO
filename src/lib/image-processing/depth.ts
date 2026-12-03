import type { PreparedAsset } from "./structural";

export type DepthStage = { stage: "loading" | "estimating" | "fallback"; progress?: number };
export type DepthWorkerResponse =
  | DepthStage
  | { stage: "done"; blob: Blob; width: number; height: number; device: "webgpu" | "wasm"; elapsedMs: number }
  | { stage: "error"; message: string };

export function canEstimateDepth() {
  return typeof Worker !== "undefined" &&
    typeof WebAssembly !== "undefined" &&
    typeof OffscreenCanvas !== "undefined" &&
    typeof createImageBitmap !== "undefined";
}

let active = false;

export async function estimateDepth(
  file: Blob,
  signal: AbortSignal,
  onProgress: (progress: DepthStage) => void,
): Promise<{ asset: PreparedAsset; device: "webgpu" | "wasm"; elapsedMs: number }> {
  signal.throwIfAborted();
  if (!canEstimateDepth()) throw new Error("Local depth estimation is unavailable in this browser.");
  if (active) throw new Error("A depth estimate is already running.");
  active = true;
  try {
    const result = await new Promise<Extract<DepthWorkerResponse, { stage: "done" }>>((resolve, reject) => {
      const worker = new Worker(new URL("./depth.worker.ts", import.meta.url), { type: "module" });
      const cancel = () => {
        finish();
        reject(signal.reason);
      };
      const deadline = setTimeout(() => {
        finish();
        reject(new Error("Depth estimation timed out."));
      }, 5 * 60_000);
      function finish() {
        worker.terminate();
        clearTimeout(deadline);
        signal.removeEventListener("abort", cancel);
      }
      worker.onmessage = ({ data }: MessageEvent<DepthWorkerResponse>) => {
        if (data.stage === "error" || data.stage === "done") {
          finish();
          if (data.stage === "error") reject(new Error(data.message));
          else resolve(data);
        } else {
          onProgress(data);
        }
      };
      worker.onerror = () => {
        finish();
        reject(new Error("The local depth worker could not start."));
      };
      signal.addEventListener("abort", cancel, { once: true });
      try {
        worker.postMessage(file);
      } catch (error) {
        finish();
        reject(error);
      }
    });
    return {
      asset: { role: "depth_map", blob: result.blob, width: result.width, height: result.height },
      device: result.device,
      elapsedMs: result.elapsedMs,
    };
  } finally {
    active = false;
  }
}
