import type { SceneGraph } from '@pascal-app/editor'
import { headers } from 'next/headers'
import Link from 'next/link'
import { cache } from 'react'
import { AppCard, PRIMARY_PILL } from '@/components/app-shell'
import { SceneLoader, type SceneMeta } from '@/components/scene-loader'
import {
  buildServerComponentRequest,
  canAccessScene,
  getServerComponentAuth,
} from '@/lib/scene-access'
import { getSceneOperations } from '@/lib/scene-store-server'
import { cn } from '@/lib/utils'

export const dynamic = 'force-dynamic'

interface SceneWithGraph extends SceneMeta {
  graph: SceneGraph
}

const fetchScene = cache(async (id: string): Promise<SceneWithGraph | null> => {
  const request = buildServerComponentRequest(await headers(), `/project/${id}`)
  const operations = await getSceneOperations()
  const scene = (await operations.loadStoredScene(id)) as SceneWithGraph | null
  if (!scene || !canAccessScene(scene, request)) return null
  return scene
})

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const scene = await fetchScene((await params).id)
  return { title: scene ? scene.name + ' · Studio' : 'Project not found · Studio' }
}

export default async function ScenePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [scene, { mode, user }] = await Promise.all([
    fetchScene(id),
    headers().then((h) => getServerComponentAuth(h, `/project/${id}`)),
  ])

  if (!scene) {
    return (
      <AppCard>
        <h1 className="mt-6 font-semibold text-lg">Project not found</h1>
        <p className="mt-1 text-muted-foreground text-sm">
          There is no project with id <code className="font-mono">{id}</code> on this editor.
        </p>
        <Link className={cn(PRIMARY_PILL, 'mt-5')} href="/">
          All projects
        </Link>
      </AppCard>
    )
  }

  const { graph, ...meta } = scene
  return (
    <SceneLoader
      initialScene={graph}
      meta={meta}
      studioOwnerId={mode === 'supabase' ? (user?.id ?? null) : null}
    />
  )
}
