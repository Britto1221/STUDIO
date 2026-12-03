import type { Transform } from "@/lib/vision/schemas";
import { runPipeline, type Img } from "./ops";
import type { PipelineRequest, PipelineResponse } from "./worker";

let worker: Worker | null | undefined;
let nextId = 1;
const pending = new Map<number, { resolve: (img: Img) => void; reject: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<PipelineResponse>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if ("error" in e.data) p.reject(new Error(e.data.error));
      else p.resolve({ data: new Uint8ClampedArray(e.data.data), width: e.data.width, height: e.data.height });
    };
    worker.onerror = () => {
      // Worker failed to boot or crashed: fail pending jobs and fall back to in-thread processing.
      for (const p of pending.values()) p.reject(new Error("Image worker stopped"));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  } catch {
    worker = null;
  }
  return worker;
}

/**
 * Run the transform pipeline off the main thread. The input buffer is copied, never detached.
 * Falls back to in-thread processing (after yielding a frame) when workers are unavailable.
 */
export async function runPipelineAsync(img: Img, transforms: Transform[]): Promise<Img> {
  if (transforms.length === 0) return img;
  const w = typeof Worker === "undefined" ? null : getWorker();
  if (!w) {
    await new Promise((r) => setTimeout(r, 0));
    return runPipeline(img, transforms);
  }
  const id = nextId++;
  const data = img.data.slice().buffer as ArrayBuffer;
  const req: PipelineRequest = { id, data, width: img.width, height: img.height, transforms };
  try {
    return await new Promise<Img>((resolve, reject) => {
      pending.set(id, { resolve, reject });
      w.postMessage(req, [data]);
    });
  } catch (e) {
    if (worker === null) return runPipeline(img, transforms);
    throw e;
  }
}
