import {
  ensurePascalPostgresSchema,
  getPostgresClient,
  resolvePostgresUrl,
  shouldUsePostgresStorage,
} from '@pascal-app/mcp/storage'
import { z } from 'zod'
import { canAccessScene } from '@/lib/scene-access'
import { guardSceneApiRequest, sceneApiJson, sceneApiPreflight } from '@/lib/scene-api-security'
import { getSceneOperations } from '@/lib/scene-store-server'
import { persistedSpecSchema } from '@/lib/studio-storage'

export const dynamic = 'force-dynamic'

const SCENE_ID = /^[A-Za-z0-9_-]{1,64}$/

const pointSchema = z.tuple([z.number(), z.number(), z.number()])
const serverBookSchema = z.object({
  entries: z
    .array(
      z.object({
        category: z.string().max(80),
        text: z.string().max(4000),
        done: z.boolean(),
        revision: z.string().max(128).optional(),
      }),
    )
    .max(200),
  cameras: z
    .array(
      z.object({
        name: z.string().max(120),
        pose: z.object({
          position: pointSchema,
          target: pointSchema,
          projection: z.enum(['perspective', 'orthographic']),
          viewWidth: z.number().positive().optional(),
          fov: z.number().positive().optional(),
        }),
      }),
    )
    .max(60),
  locked: z.array(z.string().max(120)).max(500),
  front: z.enum(['street', 'north', 'south', 'west', 'east']),
  units: z.enum(['metric', 'imperial']),
  favorites: z.array(z.string().max(120)).max(100),
  description: z.string().max(4000),
  archived: z.boolean(),
})

const studioMetaSchema = z.strictObject({
  book: serverBookSchema.optional(),
  specs: z.record(z.string().regex(/^(?:main|[a-z0-9]{1,32})$/), persistedSpecSchema).optional(),
})

export function OPTIONS(request: Request) {
  return sceneApiPreflight(request)
}

async function pgDb() {
  const sql = getPostgresClient()
  await ensurePascalPostgresSchema(sql, resolvePostgresUrl() ?? 'default')
  const [schema] = await sql<Array<{ ready: boolean }>>`
    SELECT to_regclass('studio_project_meta') IS NOT NULL AS ready
  `
  return schema?.ready ? sql : null
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = guardSceneApiRequest(request)
  if (guard) return guard
  const { id } = await params
  if (!SCENE_ID.test(id)) return sceneApiJson(request, { error: 'invalid' }, { status: 400 })

  const operations = await getSceneOperations()
  const existing = await operations.loadStoredScene(id)
  if (!existing || !canAccessScene(existing, request)) {
    return sceneApiJson(request, { error: 'not_found' }, { status: 404 })
  }

  if (!shouldUsePostgresStorage()) {
    return sceneApiJson(request, { meta: null, backend: 'local' })
  }

  const sql = await pgDb()
  if (!sql) return sceneApiJson(request, { error: 'project_metadata_unavailable' }, { status: 503 })
  const rows = await sql<Array<{ meta_json: unknown }>>`
    SELECT meta_json FROM studio_project_meta WHERE scene_id = ${id}
  `
  return sceneApiJson(request, { meta: rows[0]?.meta_json ?? null, backend: 'postgres' })
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = guardSceneApiRequest(request)
  if (guard) return guard
  const { id } = await params
  if (!SCENE_ID.test(id)) return sceneApiJson(request, { error: 'invalid' }, { status: 400 })

  const parsed = studioMetaSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return sceneApiJson(request, { error: 'invalid_request' }, { status: 400 })
  }

  const operations = await getSceneOperations()
  const existing = await operations.loadStoredScene(id)
  if (!existing || !canAccessScene(existing, request)) {
    return sceneApiJson(request, { error: 'not_found' }, { status: 404 })
  }

  if (!shouldUsePostgresStorage()) {
    return sceneApiJson(request, { ok: true, backend: 'local' })
  }

  const sql = await pgDb()
  if (!sql) return sceneApiJson(request, { error: 'project_metadata_unavailable' }, { status: 503 })
  const currentRows = await sql<Array<{ meta_json: Record<string, unknown> }>>`
    SELECT meta_json FROM studio_project_meta WHERE scene_id = ${id}
  `
  const merged = {
    ...(currentRows[0]?.meta_json ?? {}),
    ...(parsed.data.book !== undefined ? { book: parsed.data.book } : {}),
    ...(parsed.data.specs !== undefined
      ? {
          specs: {
            ...((currentRows[0]?.meta_json?.specs as Record<string, unknown> | undefined) ?? {}),
            ...parsed.data.specs,
          },
        }
      : {}),
  }

  await sql`
    INSERT INTO studio_project_meta (scene_id, owner_id, meta_json, updated_at)
    VALUES (${id}, ${existing.ownerId}, ${sql.json(merged as never)}, NOW())
    ON CONFLICT (scene_id) DO UPDATE
      SET owner_id = EXCLUDED.owner_id,
          meta_json = EXCLUDED.meta_json,
          updated_at = NOW()
  `
  return sceneApiJson(request, { ok: true, backend: 'postgres' })
}
