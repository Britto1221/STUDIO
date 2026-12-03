import type { Transform } from "@/lib/vision/schemas";
import { runPipeline } from "./ops";

export type PipelineRequest = { id: number; data: ArrayBuffer; width: number; height: number; transforms: Transform[] };
export type PipelineResponse =
  | { id: number; data: ArrayBuffer; width: number; height: number }
  | { id: number; error: string };

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<PipelineRequest>) => void) | null;
  postMessage(message: PipelineResponse, transfer?: Transferable[]): void;
};

ctx.onmessage = (e) => {
  const { id, data, width, height, transforms } = e.data;
  try {
    const out = runPipeline({ data: new Uint8ClampedArray(data), width, height }, transforms);
    const buf = out.data.buffer as ArrayBuffer;
    ctx.postMessage({ id, data: buf, width: out.width, height: out.height }, [buf]);
  } catch (err) {
    ctx.postMessage({ id, error: err instanceof Error ? err.message : "Processing failed" });
  }
};
