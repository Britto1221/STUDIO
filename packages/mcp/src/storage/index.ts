import { shouldUsePostgresStorage } from './postgres-client'
import type { SceneStore } from './types'

export * from './disk-artifact-store'
export * from './postgres-client'
export * from './postgres-scene-store'
export * from './slug'
export * from './sqlite-scene-store'
export * from './types'

/**
 * Factory for Pascal's scene store.
 *
 * Uses local SQLite by default (`~/.pascal/data/pascal.db`, `PASCAL_DATA_DIR`,
 * or `PASCAL_DB_PATH`). When no local database override is set and Postgres
 * connection variables are present (for example on Vercel), selects the
 * Postgres/Supabase store automatically.
 */
export async function createSceneStore(env: NodeJS.ProcessEnv = process.env): Promise<SceneStore> {
  if (shouldUsePostgresStorage(env)) {
    const mod = await import('./postgres-scene-store')
    return new mod.PostgresSceneStore({ env })
  }
  const mod = await import('./sqlite-scene-store')
  return new mod.SqliteSceneStore({ env })
}
