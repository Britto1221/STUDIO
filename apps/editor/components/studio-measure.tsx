import { useState } from 'react'
import {
  currentFields,
  type Fields,
  FORMS,
  fieldInitial,
  fieldUnit,
  runCalculator,
  type UnitSystem,
} from '@/lib/calc/forms'
import type { Book } from '@/lib/studio-storage'
export function Measure({
  book,
  save,
  add,
}: {
  book: Book
  save: (b: Book) => void
  add: (text: string, group: string) => void
}) {
  const [slug, choose] = useState('scale-convert')
  const [stored, set] = useState<Fields>({})
  const [saved, mark] = useState(false)
  const units = book.units
  const fav = book.favorites.includes(slug)
  const out = runCalculator(slug, stored, units)
  function reset() {
    set({})
    mark(false)
  }
  return (
    <>
      <h3>Measure</h3>
      <select
        aria-label="Calculator"
        value={slug}
        onChange={(e) => {
          choose(e.target.value)
          reset()
        }}
      >
        {Object.keys(FORMS)
          .sort((a, b) => Number(book.favorites.includes(b)) - Number(book.favorites.includes(a)))
          .map((k) => (
            <option key={k} value={k}>
              {book.favorites.includes(k) ? '★ ' : ''}
              {k.replaceAll('-', ' ')}
            </option>
          ))}
      </select>
      <div className="studio-row">
        <select
          value={units}
          aria-label="Units"
          onChange={(e) => {
            save({ ...book, units: e.target.value as UnitSystem })
            reset()
          }}
        >
          <option>metric</option>
          <option>imperial</option>
        </select>
        <button
          onClick={() =>
            save({
              ...book,
              favorites: fav ? book.favorites.filter((x) => x !== slug) : [slug, ...book.favorites],
            })
          }
        >
          {fav ? 'Unstar' : 'Star'}
        </button>
      </div>
      {currentFields(FORMS[slug]!, stored, units).map((f) => {
        const props = {
          value: stored[f.key] ?? fieldInitial(f, units),
          onChange: (e: { target: { value: string } }) => {
            set({ ...stored, [f.key]: e.target.value })
            mark(false)
          },
        }
        return (
          <label key={f.key}>
            {f.label} {fieldUnit(f, units) ?? ('suffix' in f ? f.suffix : '')}
            {f.type === 'choice' ? (
              <select {...props}>
                {f.options.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            ) : f.type === 'number' ? (
              <input {...props} inputMode="decimal" />
            ) : (
              <textarea {...props} placeholder={f.hint} />
            )}
            <small>{f.hint}</small>
          </label>
        )
      })}
      {out.ok ? (
        <article>
          <strong>{out.result.summary}</strong>
          {out.result.values.map((v) => (
            <p key={v.label}>
              {v.label} · {v.value} {v.unit}
            </p>
          ))}
          {out.result.diagram && (
            <img
              alt="Calculation diagram"
              src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(out.result.diagram)}
            />
          )}
          {out.result.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
          <details>
            <summary>Steps</summary>
            {out.result.steps.join('\n')}
          </details>
          <button
            disabled={saved}
            onClick={() => {
              add(
                [slug, out.result.summary, ...out.result.steps, ...out.result.warnings].join('\n'),
                'Calculations',
              )
              mark(true)
            }}
          >
            {saved ? 'Saved' : 'Save to workspace'}
          </button>
        </article>
      ) : (
        <p>{out.errors.join('\n')}</p>
      )}
    </>
  )
}
