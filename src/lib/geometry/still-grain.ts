const difference = (pixels: Uint8ClampedArray, a: number, b: number) => Math.max(
  Math.abs(pixels[a] - pixels[b]), Math.abs(pixels[a + 1] - pixels[b + 1]), Math.abs(pixels[a + 2] - pixels[b + 2]),
);

/** Replace isolated hot or dark samples only when nearby pixels agree on a different colour. */
function removeSpeckles(pixels: Uint8ClampedArray, width: number, height: number) {
  const cleaned = pixels.slice();
  const nearby: number[] = [];
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const centre = 4 * (y * width + x);
    nearby.length = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      nearby.push(centre + 4 * (dy * width + dx));
    }
    // A matching neighbour is evidence of a line, corner or other real detail.
    if (nearby.some((index) => pixels[index + 3] !== pixels[centre + 3] || difference(pixels, index, centre) < 24)) continue;
    let closest = centre, agreement = 0;
    for (const candidate of nearby) {
      let votes = 0;
      for (const sample of nearby) if (difference(pixels, candidate, sample) <= 20) votes += 1;
      if (votes > agreement) { agreement = votes; closest = candidate; }
    }
    if (agreement >= 6) cleaned.set(pixels.subarray(closest, closest + 3), centre);
  }
  return cleaned;
}

/** A display-space bilateral filter guided by colour and alpha after rejecting isolated outlier samples. */
export function reduceStillGrain(input: Uint8ClampedArray, width: number, height: number) {
  const pixels = removeSpeckles(input, width, height);
  const first = bilateral(pixels, width, height, 1);
  // A second, dilated pass attenuates low-frequency clusters without sampling across glass edges.
  return bilateral(first, width, height, 2);
}

function bilateral(pixels: Uint8ClampedArray, width: number, height: number, step: number) {
  const output = new Uint8ClampedArray(pixels.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const centre = 4 * (y * width + x);
    // Estimate noise from the quieter of two opposing neighbours. A continuous
    // frame or roof edge has at least one quiet direction, unlike indirect-light grain.
    let range = step === 1 ? 48 : 29;
    if (x > 0 && y > 0 && x + 1 < width && y + 1 < height) {
      const stride = width * 4;
      const contrast = (step: number) => Math.max(difference(pixels, centre, centre - step), difference(pixels, centre, centre + step));
      const noise = Math.min(contrast(4), contrast(stride), contrast(stride - 4), contrast(stride + 4));
      // Cap the range so high-contrast silhouettes cannot be blended across.
      if (noise < 72) range += Math.min(40, noise * 1.5);
    }
    let r = 0, g = 0, b = 0, total = 0;
    for (let dy = -2; dy <= 2; dy++) {
      if (y + dy * step < 0 || y + dy * step >= height) continue;
      for (let dx = -2; dx <= 2; dx++) {
        if (x + dx * step < 0 || x + dx * step >= width) continue;
        const middle = centre + 4 * (dy * width + dx);
        if (step === 2 && (pixels[middle + 3] !== pixels[centre + 3] || difference(pixels, centre, middle) > range)) continue;
        const sample = centre + (middle - centre) * step;
        if (pixels[sample + 3] !== pixels[centre + 3]) continue;
        const ramp = Math.max(0, 1 - difference(pixels, centre, sample) / range);
        const weight = ramp * ramp / (1 + dx * dx + dy * dy);
        r += pixels[sample] * weight;
        g += pixels[sample + 1] * weight;
        b += pixels[sample + 2] * weight;
        total += weight;
      }
    }
    output[centre] = r / total;
    output[centre + 1] = g / total;
    output[centre + 2] = b / total;
    output[centre + 3] = pixels[centre + 3];
  }
  return output;
}
