import { z } from 'zod'
export const reading = z.strictObject({
  source: z.number().int().min(0).max(5),
  view: z.enum(['plan', 'roof', 'section', 'front', 'rear', 'left', 'right', 'schedule']),
  key: z
    .string()
    .trim()
    .min(1)
    .max(48)
    .describe('Same key for the same dimension or relationship across drawings'),
  reading: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .describe('Metres as decimal text, or a location such as east'),
  precision: z.number().min(0).max(0.1).optional().describe('Rounding increment in metres'),
})
export function reconcile(readings: z.infer<typeof reading>[]) {
  const conflicts = new Set<string>()
  for (const [i, a] of readings.entries()) {
    for (const b of readings.slice(i + 1)) {
      if (
        a.key.toLowerCase() !== b.key.toLowerCase() ||
        a.reading.toLowerCase() === b.reading.toLowerCase()
      )
        continue
      if (
        [a, b].every((r) => /^-?\d+(?:\.\d+)?$/.test(r.reading)) &&
        Math.abs(Number(a.reading) - Number(b.reading)) <=
          ((a.precision ?? 0) + (b.precision ?? 0)) / 2 + 1e-9
      )
        continue
      conflicts.add(
        `${a.key}: ${a.source + 1}/${a.view} ${a.reading} vs ${b.source + 1}/${b.view} ${b.reading}`,
      )
      if (conflicts.size === 24) return [...conflicts]
    }
  }
  return [...conflicts]
}
