/** Tiny SVG builder for calculator diagrams. Model units in, pixels out; strokes stay 1.5px. */
type Pt = [number, number]
type Tone = 'ink' | 'accent' | 'clay' | 'faint'
const col = (t: Tone = 'ink') =>
  ({
    ink: 'currentColor',
    accent: 'var(--accent)',
    clay: 'var(--clay)',
    faint: 'var(--line-strong)',
  })[t]
const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const n = (x: number) => Number(x.toFixed(3))

export type Draw = {
  line(a: Pt, b: Pt, o?: { tone?: Tone; dash?: boolean }): void
  rect(
    x: number,
    y: number,
    w: number,
    h: number,
    o?: { tone?: Tone; fill?: number; dash?: boolean },
  ): void
  poly(pts: Pt[], o?: { tone?: Tone; fill?: number; dash?: boolean }): void
  circle(cx: number, cy: number, r: number, o?: { tone?: Tone; fill?: number }): void
  text(
    x: number,
    y: number,
    s: string,
    o?: { anchor?: 'start' | 'middle' | 'end'; tone?: Tone; size?: number },
  ): void
}

export function svg(
  bounds: { x0: number; y0: number; x1: number; y1: number },
  label: string,
  build: (d: Draw) => void,
  W = 560,
  maxH = 340,
  pad = 30,
): string {
  const dx = Math.max(bounds.x1 - bounds.x0, 1e-9)
  const dy = Math.max(bounds.y1 - bounds.y0, 1e-9)
  const s = Math.min((W - 2 * pad) / dx, (maxH - 2 * pad) / dy)
  const H = dy * s + 2 * pad
  const inset = (W - dx * s) / 2
  const x = (value: number) => n(inset + (value - bounds.x0) * s)
  const y = (value: number) => n(pad + (value - bounds.y0) * s)
  const out: string[] = []
  const stroke = (t?: Tone, dash?: boolean) =>
    `stroke="${col(t)}" stroke-width="1.5" vector-effect="non-scaling-stroke"${dash ? ' stroke-dasharray="5 4"' : ''} stroke-linejoin="round"`
  const fill = (t?: Tone, f?: number) =>
    f ? `fill="${col(t)}" fill-opacity="${f}"` : 'fill="none"'
  const d: Draw = {
    line: (a, b, o) =>
      out.push(
        `<line x1="${x(a[0])}" y1="${y(a[1])}" x2="${x(b[0])}" y2="${y(b[1])}" ${stroke(o?.tone, o?.dash)}/>`,
      ),
    rect: (left, top, w, h, o) =>
      out.push(
        `<rect x="${x(left)}" y="${y(top)}" width="${n(w * s)}" height="${n(h * s)}" ${fill(o?.tone, o?.fill)} ${stroke(o?.tone, o?.dash)}/>`,
      ),
    poly: (pts, o) =>
      out.push(
        `<polygon points="${pts.map((p) => `${x(p[0])},${y(p[1])}`).join(' ')}" ${fill(o?.tone, o?.fill)} ${stroke(o?.tone, o?.dash)}/>`,
      ),
    circle: (cx, cy, r, o) =>
      out.push(
        `<circle cx="${x(cx)}" cy="${y(cy)}" r="${n(r * s)}" ${fill(o?.tone, o?.fill)} ${stroke(o?.tone)}/>`,
      ),
    text: (left, top, t, o) =>
      out.push(
        `<text x="${x(left)}" y="${y(top)}" font-size="${o?.size ?? 11}" text-anchor="${o?.anchor ?? 'middle'}" fill="${col(o?.tone)}" font-family="inherit">${esc(t)}</text>`,
      ),
  }
  build(d)
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${n(H)}" role="img" aria-label="${esc(label)}" class="h-auto w-full max-w-[560px]">` +
    `${out.join('')}</svg>`
  )
}
