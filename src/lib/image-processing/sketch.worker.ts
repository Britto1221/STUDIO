import type { Img } from "./ops";
import { prepareSketchPhoto, sketchFingerprint } from "./sketch";

export type FingerprintRequest = { image: Img };
export type FingerprintResponse = { print: string[] } | { error: string };

const ctx = self as unknown as {
  onmessage: ((event: MessageEvent<FingerprintRequest>) => void) | null;
  postMessage(result: FingerprintResponse): void;
};

ctx.onmessage = ({ data: { image } }) => {
  try {
    ctx.postMessage({ print: sketchFingerprint(prepareSketchPhoto(image).image) });
  } catch {
    ctx.postMessage({ error: "Could not compare this reference." });
  }
};
