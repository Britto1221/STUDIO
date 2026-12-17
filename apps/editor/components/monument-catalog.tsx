'use client'

import { activateCatalogItem, useEditor } from '@pascal-app/editor'
import { Landmark } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Box3, Vector3 } from 'three'
import { monumentAssetPath, prepareMonument } from '@/lib/monuments/assets'
import catalog from '@/lib/monuments/catalog.json'

type Monument = (typeof catalog)[number]

export function MonumentCatalog({ search }: { search: string }) {
  const [loading, setLoading] = useState<string>()
  const [error, setError] = useState('')
  const request = useRef(0)
  const selected = useEditor((state) => state.selectedItem?.src)
  useEffect(
    () => () => {
      request.current++
    },
    [],
  )
  const keyword = search.trim().toLowerCase()
  const matches = catalog.filter(({ name, place, state }) =>
    [name, place, state].some((value) => value.toLowerCase().includes(keyword)),
  )

  async function select(monument: Monument) {
    const attempt = ++request.current
    setLoading(monument.id)
    setError('')
    try {
      const model = await prepareMonument(monument.id)
      if (request.current !== attempt) return
      const size = new Box3().setFromObject(model).getSize(new Vector3())
      activateCatalogItem({
        id: 'monument-' + monument.id,
        category: 'monuments',
        name: monument.name,
        src: monumentAssetPath(monument.id),
        thumbnail: '',
        dimensions: [size.x, size.y, size.z],
      })
    } catch {
      if (request.current === attempt) setError('Could not load ' + monument.name + '.')
    } finally {
      if (request.current === attempt) setLoading(undefined)
    }
  }

  return (
    <div className="flex flex-col gap-1">
      {error && (
        <p role="alert" className="px-2 text-xs text-destructive">
          {error}
        </p>
      )}
      {!matches.length && (
        <p className="px-2 text-xs text-muted-foreground">No monuments match your search.</p>
      )}
      {matches.map((monument) => (
        <button
          aria-pressed={selected === monumentAssetPath(monument.id)}
          className="flex min-h-10 w-full items-center gap-2 rounded-xl px-2 text-left text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground aria-pressed:bg-sidebar-accent aria-pressed:text-foreground"
          disabled={loading !== undefined}
          key={monument.id}
          onClick={() => void select(monument)}
          type="button"
        >
          <Landmark aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 py-1">
            <span className="block text-[13px] font-medium">{monument.name}</span>
            <span className="block text-xs">
              {loading === monument.id ? 'Loading model…' : monument.place}
            </span>
          </span>
        </button>
      ))}
      <div className="flex flex-wrap gap-2 px-2 py-2 text-xs text-muted-foreground">
        <a
          className="underline"
          href="https://github.com/amananandrai/monuments-of-india/tree/367d134e375ae20100b2e9b9c0726a014dfe02b4"
          rel="noreferrer"
          target="_blank"
        >
          Monuments of India
        </a>
        <a className="underline" href="/licenses/monuments-of-india.txt">
          MIT license
        </a>
      </div>
    </div>
  )
}
