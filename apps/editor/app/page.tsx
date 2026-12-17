import { LogOut, Settings } from 'lucide-react'
import { headers } from 'next/headers'
import Link from 'next/link'
import { AppHeader, AppShell, ICON_BUTTON, PascalMark } from '@/components/app-shell'
import { CreateProjectButton } from '@/components/create-project-button'
import type { SceneCardData } from '@/components/scene-card'
import { StudioProjects } from '@/components/studio-projects'
import { getServerComponentAuth } from '@/lib/scene-access'
import { getSceneOperations } from '@/lib/scene-store-server'
import { sceneThumbnailUrls } from '@/lib/scene-thumbnails'

export const dynamic = 'force-dynamic'

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

async function fetchScenes(ownerId?: string): Promise<SceneCardData[]> {
  const operations = await getSceneOperations()
  const scenes = await operations.listScenes({ ownerId, limit: 50, includeGraphHash: false })
  const missingIds = scenes.filter((scene) => !scene.thumbnailUrl).map((scene) => scene.id)
  const resolvedThumbs =
    missingIds.length > 0 ? await sceneThumbnailUrls(missingIds) : new Map<string, string>()
  return scenes.map((scene) => ({
    id: scene.id,
    name: scene.name,
    version: scene.version,
    nodeCount: scene.nodeCount,
    thumbnailUrl: scene.thumbnailUrl ?? resolvedThumbs.get(scene.id) ?? null,
    updatedAt: scene.updatedAt,
    updatedLabel: dateFormat.format(new Date(scene.updatedAt)),
  }))
}

/** `Project #n`: one past the highest number still in use, never below the count. */
function nextProjectNumber(names: string[]): number {
  const highest = names.reduce((max, name) => {
    const match = /^Project #(\d+)$/.exec(name.trim())
    return match ? Math.max(max, Number(match[1])) : max
  }, 0)
  return Math.max(highest, names.length) + 1
}

export default async function HomePage() {
  const { mode, user } = getServerComponentAuth(await headers(), '/')
  const ownerId = mode === 'supabase' ? (user?.id ?? '__anonymous__') : undefined
  const scenes = await fetchScenes(ownerId)
  const nextNumber = nextProjectNumber(scenes.map((scene) => scene.name))

  return (
    <AppShell>
      <AppHeader>
        <CreateProjectButton nextNumber={nextNumber} />
        <Link
          aria-label="Settings"
          className={ICON_BUTTON}
          href="/settings"
          prefetch={false}
          title="Settings"
        >
          <Settings className="h-4 w-4" />
        </Link>
        {(mode === 'supabase' || mode === 'password') && user && (
          <form action="/api/auth/logout" method="post">
            <button
              aria-label="Sign out"
              className={ICON_BUTTON}
              title={`Sign out (${user.email})`}
              type="submit"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </form>
        )}
      </AppHeader>

      <main className="mx-auto max-w-6xl px-6 py-10">
        {scenes.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-4 py-32 text-center">
            <PascalMark className="h-10 w-10" />
            <p className="max-w-xs text-muted-foreground text-sm">
              Your projects live here. Start one to begin designing.
            </p>
            <CreateProjectButton nextNumber={nextNumber} />
          </div>
        ) : (
          <>
            <h1 className="mb-6 font-semibold text-lg">Projects</h1>
          </>
        )}
        <StudioProjects ownerId={mode === 'supabase' ? user?.id : undefined} scenes={scenes} />
      </main>
    </AppShell>
  )
}
