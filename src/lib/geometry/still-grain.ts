/** A light display-space bilateral filter for finished stills. Guide weights by colour and alpha discontinuities. */
export function reduceStillGrain(input: Uint8ClampedArray, width: number, height: number) {
  const output = new Uint8ClampedArray(input.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const centre = 4 * (y * width + x);
    let r = 0, g = 0, b = 0, total = 0;
    for (let dy = -1; dy <= 1; dy++) {
      if (y + dy < 0 || y + dy >= height) continue;
      for (let dx = -1; dx <= 1; dx++) {
        if (x + dx < 0 || x + dx >= width) continue;
        const sample = centre + 4 * (dy * width + dx);
        if (input[sample + 3] !== input[centre + 3]) continue;
        const difference = Math.max(Math.abs(input[centre] - input[sample]),
          Math.abs(input[centre + 1] - input[sample + 1]), Math.abs(input[centre + 2] - input[sample + 2]));
        const ramp = Math.max(0, 1 - difference / 48);
        const weight = ramp * ramp / (1 + dx * dx + dy * dy);
        r += input[sample] * weight;
        g += input[sample + 1] * weight;
        b += input[sample + 2] * weight;
        total += weight;
      }
    }
    output[centre] = r / total;
    output[centre + 1] = g / total;
    output[centre + 2] = b / total;
    output[centre + 3] = input[centre + 3];
  }
  return output;
}
