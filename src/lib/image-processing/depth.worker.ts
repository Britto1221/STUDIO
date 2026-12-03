import type { DepthWorkerResponse } from "./depth";
import { DEPTH_MODEL, DEPTH_REVISION } from "./depth-model";

const ctx = self as unknown as {
  onmessage: ((event: MessageEvent<Blob>) => void) | null;
  postMessage(message: DepthWorkerResponse): void;
};

async function hasWebGPU() {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  try {
    return Boolean(await gpu?.requestAdapter());
  } catch {
    return false;
  }
}

ctx.onmessage = async ({ data: file }) => {
  const start = performance.now();
  ctx.postMessage({ stage: "loading" });
  try {
    const { env, pipeline, RawImage } = await import("@huggingface/transformers");
    env.allowLocalModels = false;
    env.allowRemoteModels = true;
    env.remoteHost = "https://huggingface.co/";
    env.useBrowserCache = typeof caches !== "undefined";
    env.useWasmCache = env.useBrowserCache;
    const wasm = env.backends.onnx.wasm;
    if (wasm) {
      wasm.numThreads = 1;
      wasm.proxy = false;
    }

    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 768 / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    try {
      if (!context) throw new Error("Canvas is unavailable.");
      context.fillStyle = "#fff";
      context.fillRect(0, 0, width, height);
      context.drawImage(bitmap, 0, 0, width, height);
    } finally {
      bitmap.close();
    }
    const image = new RawImage(context.getImageData(0, 0, width, height).data, width, height, 4);

    async function run(device: "webgpu" | "wasm") {
      const estimator = await pipeline("depth-estimation", DEPTH_MODEL, {
        revision: DEPTH_REVISION,
        device,
        dtype: "q4",
        use_external_data_format: true,
        progress_callback: (event) => {
          if (event.status === "progress_total") {
            ctx.postMessage({ stage: "loading", progress: Math.round(event.progress) });
          }
        },
      });
      try {
        ctx.postMessage({ stage: "estimating" });
        const { depth, predicted_depth } = await estimator(image);
        predicted_depth.dispose();
        return depth;
      } finally {
        await estimator.dispose();
      }
    }

    let device: "webgpu" | "wasm" = (await hasWebGPU()) ? "webgpu" : "wasm";
    const depth = await run(device).catch(async (error) => {
      if (device === "wasm") throw error;
      device = "wasm";
      ctx.postMessage({ stage: "fallback" });
      return run(device);
    });
    const pixels = context.createImageData(width, height);
    for (let i = 0; i < depth.data.length; i++) {
      pixels.data.fill(depth.data[i], i * 4, i * 4 + 3);
      pixels.data[i * 4 + 3] = 255;
    }
    context.putImageData(pixels, 0, 0);
    const blob = await canvas.convertToBlob({ type: "image/png" });
    ctx.postMessage({ stage: "done", blob, width, height, device, elapsedMs: Math.round(performance.now() - start) });
  } catch {
    ctx.postMessage({ stage: "error", message: "This browser could not estimate depth. You can continue preparing your references." });
  }
};
