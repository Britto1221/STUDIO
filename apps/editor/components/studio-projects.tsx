'use client'
import { useEffect, useState } from 'react'
import { assets, type Book, blankBook, restore } from '@/lib/studio-storage'
import { SceneCard, type SceneCardData } from './scene-card'
export function StudioProjects({ scenes }: { scenes: SceneCardData[] }) {
  const [query, filter] = useState('')
  const [archive, toggle] = useState(false)
  const [books, set] = useState<Record<string, Book>>({})
  const [error, report] = useState('')
  useEffect(() => {
    Promise.all(
      scenes.map(
        async (s) => [s.id, (await assets<Book>('studio:' + s.id + ':book')) ?? blankBook] as const,
      ),
    )
      .then((pairs) => set(Object.fromEntries(pairs)))
      .catch((e) => report(String(e)))
  }, [scenes])
  const shown = scenes.filter(
    (s) =>
      Boolean(books[s.id]?.archived) === archive &&
      (s.name + ' ' + (books[s.id]?.description ?? '')).toLowerCase().includes(query.toLowerCase()),
  )
  return (
    <>
      <div className="my-5 flex flex-wrap items-center gap-4 text-sm">
        <input
          className="rounded-md border px-3 py-2"
          type="search"
          placeholder="Search projects"
          value={query}
          onChange={(e) => filter(e.target.value)}
        />
        <button onClick={() => toggle(!archive)}>{archive ? 'Active projects' : 'Archive'}</button>
        <label className="cursor-pointer">
          Import backup
          <input
            className="sr-only"
            type="file"
            accept=".json"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              try {
                if (f.size > 120000000) throw Error('120 MB limit')
                await restore(JSON.parse(await f.text()))
              } catch (e) {
                report(String(e))
              }
            }}
          />
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {shown.map((scene) => (
          <li key={scene.id}>
            <ul>
              <SceneCard scene={scene} />
            </ul>
            <p className="my-1 line-clamp-2 text-sm">{books[scene.id]?.description}</p>
            <button
              className="text-muted-foreground text-xs"
              disabled={!books[scene.id]}
              onClick={async () => {
                const k = 'studio:' + scene.id + ':book'
                try {
                  const next = { ...((await assets<Book>(k)) ?? blankBook), archived: !archive }
                  await assets(k, next)
                  set({ ...books, [scene.id]: next })
                } catch (e) {
                  report(String(e))
                }
              }}
            >
              {archive ? 'Restore project' : 'Archive project'}
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
