'use client'
import { useEffect, useState } from 'react'
import { assets, type Book, blankBook, studioRootKey } from '@/lib/studio-storage'
import { SceneCard, type SceneCardData } from './scene-card'

export function StudioProjects({
  scenes,
  ownerId,
}: {
  scenes: SceneCardData[]
  ownerId?: string | null
}) {
  const [query, filter] = useState('')
  const [archive, toggle] = useState(false)
  const [books, set] = useState<Record<string, Book>>({})
  const [error, report] = useState('')

  useEffect(() => {
    Promise.all(
      scenes.map(
        async (s) =>
          [
            s.id,
            (await assets<Book>(`${studioRootKey(s.id, ownerId)}:book`)) ?? blankBook,
          ] as const,
      ),
    )
      .then((pairs) => set(Object.fromEntries(pairs)))
      .catch((e) => report(String(e)))
  }, [scenes, ownerId])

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
        <button onClick={() => toggle(!archive)} type="button">
          {archive ? 'Active projects' : 'Archive'}
        </button>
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
                const { restore } = await import('@/lib/studio-storage')
                await restore(JSON.parse(await f.text()), ownerId)
              } catch (err) {
                report(String(err))
              }
            }}
          />
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {shown.map((scene) => (
          <SceneCard
            footer={
              <>
                <p className="my-1 line-clamp-2 text-sm">{books[scene.id]?.description}</p>
                <button
                  className="text-muted-foreground text-xs"
                  disabled={!books[scene.id]}
                  onClick={async () => {
                    const k = `${studioRootKey(scene.id, ownerId)}:book`
                    try {
                      const next = { ...((await assets<Book>(k)) ?? blankBook), archived: !archive }
                      await assets(k, next)
                      set({ ...books, [scene.id]: next })
                    } catch (err) {
                      report(String(err))
                    }
                  }}
                  type="button"
                >
                  {archive ? 'Restore project' : 'Archive project'}
                </button>
              </>
            }
            key={scene.id}
            scene={scene}
          />
        ))}
      </ul>
    </>
  )
}
