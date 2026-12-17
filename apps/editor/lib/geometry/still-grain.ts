const difference = (pixels: Uint8ClampedArray, a: number, b: number) =>
  Math.max(
    Math.abs(pixels[a]! - pixels[b]!),
    Math.abs(pixels[a + 1]! - pixels[b + 1]!),
    Math.abs(pixels[a + 2]! - pixels[b + 2]!),
  )

const luminance = (pixels: Uint8ClampedArray, i: number) =>
  0.2126 * pixels[i]! + 0.7152 * pixels[i + 1]! + 0.0722 * pixels[i + 2]!

/** Replace isolated hot/dark firefly samples only when nearby pixels agree on a different colour. */
function removeSpeckles(pixels: Uint8ClampedArray, width: number, height: number) {
  const cleaned = pixels.slice()
  const nearby: number[] = []
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const centre = 4 * (y * width + x)
      nearby.length = 0
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue
          nearby.push(centre + 4 * (dy * width + dx))
        }
      }
      // A matching neighbour is evidence of a 1px mullion, railing, or corner detail.
      if (
        nearby.some(
          (index) =>
            pixels[index + 3]! !== pixels[centre + 3]! || difference(pixels, index, centre) < 22,
        )
      ) {
        continue
      }
      let agreement = 0
      for (const candidate of nearby) {
        let votes = 0
        for (const sample of nearby) {
          if (difference(pixels, candidate, sample) <= 44) votes += 1
        }
        if (votes > agreement) agreement = votes
      }
      if (agreement >= 5) {
        const rs = nearby.map((i) => pixels[i]!).sort((a, b) => a - b)
        const gs = nearby.map((i) => pixels[i + 1]!).sort((a, b) => a - b)
        const bs = nearby.map((i) => pixels[i + 2]!).sort((a, b) => a - b)
        cleaned[centre] = rs[4]!
        cleaned[centre + 1] = gs[4]!
        cleaned[centre + 2] = bs[4]!
      }
    }
  }
  return cleaned
}

/**
 * Edge-preserving multi-scale bilateral denoiser for path-traced architectural stills.
 * Rejects isolated Monte Carlo fireflies, then runs progressively dilated edge-aware passes
 * while tightening across high-gradient structural edges (window frames, mullions, railings).
 */
export function reduceStillGrain(input: Uint8ClampedArray, width: number, height: number) {
  const pixels = removeSpeckles(input, width, height)
  const pass1 = bilateral(pixels, width, height, 1)
  const pass2 = bilateral(pass1, width, height, 2)
  return bilateral(pass2, width, height, 3)
}

function bilateral(pixels: Uint8ClampedArray, width: number, height: number, step: number) {
  const output = new Uint8ClampedArray(pixels.length)
  const stride = width * 4
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const centre = 4 * (y * width + x)
      // Estimate local noise floor from the quietest opposing pair (edges have at least one quiet axis).
      let range = step === 1 ? 44 : step === 2 ? 28 : 18
      if (x > 0 && y > 0 && x + 1 < width && y + 1 < height) {
        const contrast = (offset: number) =>
          Math.max(
            difference(pixels, centre, centre - offset),
            difference(pixels, centre, centre + offset),
          )
        const quiet = Math.min(
          contrast(4),
          contrast(stride),
          contrast(stride - 4),
          contrast(stride + 4),
        )
        // Protect sharp architectural lines where luminance jumps strongly across every axis.
        const maxJump = Math.max(
          Math.abs(luminance(pixels, centre) - luminance(pixels, centre - 4)),
          Math.abs(luminance(pixels, centre) - luminance(pixels, centre + 4)),
          Math.abs(luminance(pixels, centre) - luminance(pixels, centre - stride)),
          Math.abs(luminance(pixels, centre) - luminance(pixels, centre + stride)),
        )
        if (quiet < 64 && maxJump < 90) {
          range += Math.min(36, quiet * 1.35)
        } else if (maxJump >= 90) {
          range = Math.min(range, 16)
        }
      }
      let r = 0
      let g = 0
      let b = 0
      let total = 0
      for (let dy = -2; dy <= 2; dy++) {
        const sy = y + dy * step
        if (sy < 0 || sy >= height) continue
        for (let dx = -2; dx <= 2; dx++) {
          const sx = x + dx * step
          if (sx < 0 || sx >= width) continue
          const middle = centre + 4 * (dy * width + dx)
          if (
            step >= 2 &&
            (pixels[middle + 3]! !== pixels[centre + 3]! ||
              difference(pixels, centre, middle) > range)
          ) {
            continue
          }
          const sample = 4 * (sy * width + sx)
          if (pixels[sample + 3]! !== pixels[centre + 3]!) continue
          const ramp = Math.max(0, 1 - difference(pixels, centre, sample) / range)
          if (ramp <= 0) continue
          const weight = (ramp * ramp) / (1 + dx * dx + dy * dy)
          r += pixels[sample]! * weight
          g += pixels[sample + 1]! * weight
          b += pixels[sample + 2]! * weight
          total += weight
        }
      }
      if (total > 0) {
        output[centre] = r / total
        output[centre + 1] = g / total
        output[centre + 2] = b / total
      } else {
        output[centre] = pixels[centre]!
        output[centre + 1] = pixels[centre + 1]!
        output[centre + 2] = pixels[centre + 2]!
      }
      output[centre + 3] = pixels[centre + 3]!
    }
  }
  return output
}
