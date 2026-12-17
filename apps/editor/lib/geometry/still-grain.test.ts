import { describe, expect, test } from 'bun:test'
import { Color, MeshPhysicalMaterial, MeshStandardMaterial } from 'three'
import { reduceStillGrain, reduceStillGrainAsync } from './still-grain'
import { cloneStillPbr } from './still-scene'

describe('reduceStillGrain', () => {
  test('reduces flat-surface Monte Carlo noise while preserving high-contrast architectural edges', () => {
    const width = 24
    const height = 24
    const pixels = new Uint8ClampedArray(width * height * 4)

    // Left half: noisy concrete (~140 +/- 25), Right half: bright sky (~235 +/- 5), sharp edge at x=12
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = 4 * (y * width + x)
        const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453
        const noise = ((hash - Math.floor(hash)) * 2 - 1) * (x < 12 ? 20 : 5)
        const base = x < 12 ? 140 : 235
        pixels[idx] = Math.max(0, Math.min(255, Math.round(base + noise)))
        pixels[idx + 1] = Math.max(0, Math.min(255, Math.round(base + noise)))
        pixels[idx + 2] = Math.max(0, Math.min(255, Math.round(base + noise)))
        pixels[idx + 3] = 255
      }
    }

    // Inject an isolated hot firefly on the flat concrete side and a 1px dark mullion bar on the sky side
    const fireflyIdx = 4 * (6 * width + 5)
    pixels[fireflyIdx] = 255
    pixels[fireflyIdx + 1] = 255
    pixels[fireflyIdx + 2] = 255

    for (let y = 4; y < 20; y++) {
      const mullionIdx = 4 * (y * width + 18)
      pixels[mullionIdx] = 35
      pixels[mullionIdx + 1] = 35
      pixels[mullionIdx + 2] = 35
    }

    const denoised = reduceStillGrain(pixels, width, height)

    // Firefly is suppressed back near ~140
    expect(denoised[fireflyIdx]!).toBeLessThan(175)

    // Flat noise variance on left side decreases significantly
    let rawVar = 0
    let denoisedVar = 0
    for (let y = 2; y < 10; y++) {
      for (let x = 2; x < 9; x++) {
        if (x === 5 && y === 6) continue
        const idx = 4 * (y * width + x)
        rawVar += Math.abs(pixels[idx]! - 140)
        denoisedVar += Math.abs(denoised[idx]! - 140)
      }
    }
    expect(denoisedVar).toBeLessThan(rawVar * 0.45)

    // High-contrast vertical edge at x=11 vs x=12 stays crisp
    const edgeLeft = denoised[4 * (12 * width + 11)]!
    const edgeRight = denoised[4 * (12 * width + 12)]!
    expect(edgeRight - edgeLeft).toBeGreaterThan(60)

    // 1px dark mullion at x=18 stays dark (not washed out to sky)
    expect(denoised[4 * (12 * width + 18)]!).toBeLessThan(120)
  })

  test('reduceStillGrainAsync matches synchronous output and respects AbortSignal', async () => {
    const width = 16
    const height = 16
    const pixels = new Uint8ClampedArray(width * height * 4).fill(180)
    pixels[4 * (5 * width + 5)] = 255
    pixels[4 * (5 * width + 5) + 1] = 255
    pixels[4 * (5 * width + 5) + 2] = 255

    const syncOut = reduceStillGrain(pixels, width, height)
    const asyncOut = await reduceStillGrainAsync(pixels, width, height)
    expect(Array.from(asyncOut)).toEqual(Array.from(syncOut))

    const controller = new AbortController()
    controller.abort()
    await expect(reduceStillGrainAsync(pixels, width, height, controller.signal)).rejects.toThrow(
      /cancelled/i,
    )
  })
})

describe('cloneStillPbr', () => {
  test('converts glazing into dielectric physical glass and preserves standard material properties', () => {
    const windowMat = new MeshStandardMaterial({
      color: new Color('#9bd4e4'),
      transparent: true,
      opacity: 0.32,
      roughness: 0.08,
    })
    const glass = cloneStillPbr(windowMat)
    expect(glass).toBeInstanceOf(MeshPhysicalMaterial)
    const phys = glass as MeshPhysicalMaterial
    expect(phys.transmission).toBeGreaterThanOrEqual(0.88)
    expect(phys.transparent).toBe(false)
    expect(phys.ior).toBeGreaterThan(1.4)

    const timber = new MeshStandardMaterial({
      color: new Color('#8b5a2b'),
      roughness: 0.65,
      metalness: 0.02,
    })
    const clonedTimber = cloneStillPbr(timber) as MeshStandardMaterial
    expect(clonedTimber).toBeInstanceOf(MeshStandardMaterial)
    expect(clonedTimber.roughness).toBeCloseTo(0.65, 4)
    expect(clonedTimber.color.getHexString()).toBe('8b5a2b')
  })
})
