import cv from "@techstark/opencv-js";
import { processOpenCV, prepareWithoutOpenCV, withSketchBase, type StructuralImages } from "./opencv-structural";
import type { Img } from "./ops";
import { inferPlanRegions } from "./plan-style";
import type { StructuralRole } from "./structural-plan";

export type StructuralRequest = { image: Img; roles: StructuralRole[]; detectPlanRegions?: boolean; removeRuledLines?: boolean };
export type StructuralResponse = StructuralImages | { error: string };

const ctx = self as unknown as {
  onmessage: ((event: MessageEvent<StructuralRequest>) => void) | null;
  postMessage(result: StructuralResponse, transfer?: Transferable[]): void;
};

ctx.onmessage = async ({ data: { image, roles, detectPlanRegions, removeRuledLines = true } }) => {
  try {
    let result: StructuralImages;
    try {
      // The runtime is loaded only when a dedicated structural worker starts.
      const runtime = cv as typeof cv & { then(ready: () => void): void; onAbort?: () => void };
      await new Promise<void>((resolve, reject) => {
        runtime.onAbort = () => reject(new Error("OpenCV could not start."));
        // The Emscripten module passes itself to the callback; resolve without it.
        runtime.then(() => resolve());
      });
      result = withSketchBase(image, roles, removeRuledLines, (base, rest) => processOpenCV(cv, base, rest));
    } catch {
      result = withSketchBase(image, roles, removeRuledLines, prepareWithoutOpenCV);
    }
    const linework = detectPlanRegions && result.outputs.find(({ role }) => role === "line_art")?.image;
    if (linework) result.planRegions = inferPlanRegions(image, linework);
    const buffers = result.outputs.map(({ image }) => image.data.buffer as ArrayBuffer);
    if (result.planRegions) buffers.push(result.planRegions.buffer as ArrayBuffer);
    ctx.postMessage(result, buffers);
  } catch {
    ctx.postMessage({ error: "Could not prepare the structural reference." });
  }
};
