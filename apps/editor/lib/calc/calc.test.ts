import { describe, expect, test } from 'bun:test'
import {
  areaConvert,
  formatFeetInches,
  lengthConvert,
  parseFeetInches,
  volumeConvert,
} from './units'

describe('calculator units', () => {
  test('parses and formats architectural feet-and-inches cleanly', () => {
    const mm = parseFeetInches(`10'-6 1/2"`)
    expect(mm).toBeCloseTo(126.5 * 25.4, 4)
    expect(formatFeetInches(mm!, 16)).toBe(`10'-6 1/2"`)
  })

  test('converts length, area, and volume deterministically', () => {
    const len = lengthConvert({ from: 'm', value: 3 })
    expect(len.ok).toBe(true)
    if (len.ok) {
      expect(len.result.values.find((v) => v.label === 'mm')?.value).toBe(3000)
    }

    const area = areaConvert({ from: 'm2', value: 100 })
    expect(area.ok).toBe(true)
    if (area.ok) {
      expect(Number(area.result.values.find((v) => v.label === 'ft²')?.value)).toBeCloseTo(
        1076.391,
        2,
      )
    }

    const vol = volumeConvert({ from: 'm3', value: 2 })
    expect(vol.ok).toBe(true)
    if (vol.ok) {
      expect(vol.result.values.find((v) => v.label === 'litre')?.value).toBe(2000)
    }
  })
})
