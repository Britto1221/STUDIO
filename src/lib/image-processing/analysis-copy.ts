/**
 * Downscaled JPEG copy for Gemini analysis. EXIF orientation is applied; the original blob is
 * never modified. Coordinates returned by analysis are normalised, so they apply to the original.
 */
export async function makeAnalysisCopy(file: Blob, maxEdge = 1600): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const k = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * k));
    const height = Math.max(1, Math.round(bitmap.height * k));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; // JPEG has no alpha: flatten transparent PNGs onto paper white
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode analysis copy"))), "image/jpeg", 0.85),
    );
    return { blob, width, height };
  } finally {
    bitmap.close();
  }
}
