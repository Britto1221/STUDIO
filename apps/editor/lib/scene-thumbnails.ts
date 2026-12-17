import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import {
  ensurePascalPostgresSchema,
  getPostgresClient,
  resolveDefaultDatabasePath,
  resolvePostgresUrl,
  shouldUsePostgresStorage,
} from '@pascal-app/mcp/storage'

const SCENE_ID = /^[A-Za-z0-9_-]{1,64}$/

async function pgDb() {
  const sql = getPostgresClient()
  await ensurePascalPostgresSchema(sql, resolvePostgresUrl() ?? 'default')
  return sql
}

export function thumbnailFile(id: string): string {
  if (!SCENE_ID.test(id)) throw new Error('Invalid scene id')
  return join(
    dirname(/*turbopackIgnore: true*/ resolveDefaultDatabasePath()),
    'thumbnails',
    `${id}.webp`,
  )
}

export async function writeSceneThumbnail(id: string, bytes: Uint8Array): Promise<void> {
  if (!SCENE_ID.test(id)) throw new Error('Invalid scene id')
  if (shouldUsePostgresStorage()) {
    const sql = await pgDb()
    const nowMs = Date.now()
    const buf = Buffer.from(bytes)
    await sql`
      INSERT INTO pascal_thumbnails (scene_id, content, updated_at_ms)
      VALUES (${id}, ${buf}, ${nowMs})
      ON CONFLICT (scene_id) DO UPDATE
        SET content = EXCLUDED.content,
            updated_at_ms = EXCLUDED.updated_at_ms
    `
    return
  }
  const file = thumbnailFile(id)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, bytes)
}

export async function readSceneThumbnail(id: string): Promise<Uint8Array | null> {
  if (!SCENE_ID.test(id)) throw new Error('Invalid scene id')
  if (shouldUsePostgresStorage()) {
    const sql = await pgDb()
    const rows = await sql<Array<{ content: Uint8Array | Buffer }>>`
      SELECT content FROM pascal_thumbnails WHERE scene_id = ${id}
    `
    const content = rows[0]?.content
    return content ? new Uint8Array(content) : null
  }
  try {
    return await readFile(thumbnailFile(id))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

export async function sceneThumbnailUrl(id: string): Promise<string | null> {
  if (!SCENE_ID.test(id)) throw new Error('Invalid scene id')
  if (shouldUsePostgresStorage()) {
    const sql = await pgDb()
    const rows = await sql<Array<{ updated_at_ms: string | number }>>`
      SELECT updated_at_ms FROM pascal_thumbnails WHERE scene_id = ${id}
    `
    const updatedAtMs = rows[0]?.updated_at_ms
    return updatedAtMs !== undefined ? `/api/scenes/${id}/thumbnail?t=${updatedAtMs}` : null
  }
  try {
    const { mtimeMs } = await stat(thumbnailFile(id))
    return `/api/scenes/${id}/thumbnail?t=${mtimeMs}`
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

export async function sceneThumbnailUrls(ids: readonly string[]): Promise<Map<string, string>> {
  const urls = new Map<string, string>()
  const validIds = ids.filter((id) => SCENE_ID.test(id))
  if (validIds.length === 0) return urls

  if (shouldUsePostgresStorage()) {
    const sql = await pgDb()
    const rows = await sql<Array<{ scene_id: string; updated_at_ms: string | number }>>`
      SELECT scene_id, updated_at_ms
        FROM pascal_thumbnails
       WHERE scene_id = ANY(${validIds})
    `
    for (const row of rows) {
      if (row.updated_at_ms !== undefined && row.updated_at_ms !== null) {
        urls.set(row.scene_id, `/api/scenes/${row.scene_id}/thumbnail?t=${row.updated_at_ms}`)
      }
    }
    return urls
  }

  await Promise.all(
    validIds.map(async (id) => {
      const url = await sceneThumbnailUrl(id)
      if (url) urls.set(id, url)
    }),
  )
  return urls
}

export async function deleteSceneThumbnail(id: string): Promise<void> {
  if (!SCENE_ID.test(id)) throw new Error('Invalid scene id')
  if (shouldUsePostgresStorage()) {
    const sql = await pgDb()
    await sql`DELETE FROM pascal_thumbnails WHERE scene_id = ${id}`
    return
  }
  await rm(thumbnailFile(id), { force: true })
}
