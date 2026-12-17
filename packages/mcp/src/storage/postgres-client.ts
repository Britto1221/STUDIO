import postgres, { type Sql } from 'postgres'

const SCHEMA_KEY = Symbol.for('pascal.mcp.postgres.schema')
const CLIENT_KEY = Symbol.for('pascal.mcp.postgres.clients')

export function resolvePostgresUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const candidates = [
    env.POSTGRES_PRISMA_URL,
    env.POSTGRES_URL_NON_POOLING,
    env.POSTGRES_URL,
    env.DATABASE_URL,
  ]
  for (const raw of candidates) {
    const trimmed = raw?.trim()
    if (trimmed) return trimmed
  }
  return null
}

/**
 * Local file storage (`PASCAL_DB_PATH` / `PASCAL_DATA_DIR`) always wins when explicitly requested so
 * local desktop runs and SQLite test harnesses stay isolated from hosted database environment vars.
 */
export function shouldUsePostgresStorage(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.PASCAL_DB_PATH?.trim() || env.PASCAL_DATA_DIR?.trim()) return false
  return resolvePostgresUrl(env) !== null
}

function isLocalPostgresUrl(connectionUrl: string): boolean {
  try {
    const parsed = new URL(connectionUrl)
    const host = parsed.hostname.toLowerCase()
    if (parsed.searchParams.get('sslmode') === 'disable') return true
    return host === 'localhost' || host === '127.0.0.1' || host === '::1'
  } catch {
    return false
  }
}

export function getPostgresClient(env: NodeJS.ProcessEnv = process.env): Sql {
  const connectionUrl = resolvePostgresUrl(env)
  if (!connectionUrl) {
    throw new Error('Postgres connection string is not configured')
  }
  const g = globalThis as unknown as Record<PropertyKey, Map<string, Sql> | undefined>
  let clients = g[CLIENT_KEY]
  if (!clients) {
    clients = new Map()
    g[CLIENT_KEY] = clients
  }
  const existing = clients.get(connectionUrl)
  if (existing) return existing

  const local = isLocalPostgresUrl(connectionUrl)
  const sql = postgres(connectionUrl, {
    max: 4,
    idle_timeout: 20,
    connect_timeout: 15,
    prepare: false,
    ...(local ? {} : { ssl: 'require' }),
  })
  clients.set(connectionUrl, sql)
  return sql
}

export function ensurePascalPostgresSchema(sql: Sql, cacheKey = 'default'): Promise<void> {
  const g = globalThis as unknown as Record<PropertyKey, Map<string, Promise<void>> | undefined>
  let cache = g[SCHEMA_KEY]
  if (!cache) {
    cache = new Map()
    g[SCHEMA_KEY] = cache
  }
  const existing = cache.get(cacheKey)
  if (existing) return existing

  const promise = (async () => {
    // PostgreSQL requires CREATE even for no-op IF NOT EXISTS statements.
    // Existing restricted runtimes can use the core schema before project metadata is provisioned.
    const [schema] = await sql<Array<{ ready: boolean }>>`
      SELECT bool_and(to_regclass(name) IS NOT NULL)
        AND (
          to_regclass('studio_project_meta') IS NOT NULL
          OR NOT has_schema_privilege(current_schema(), 'CREATE')
        ) AS ready
      FROM (VALUES
        ('pascal_scenes'),
        ('pascal_scene_revisions'),
        ('pascal_scene_events'),
        ('pascal_artifacts'),
        ('pascal_thumbnails'),
        ('pascal_shares'),
        ('studio_ai_settings'),
        ('studio_ai_ledger'),
        ('idx_pascal_scenes_owner_updated'),
        ('idx_pascal_scenes_project_updated'),
        ('idx_pascal_scene_events_scene'),
        ('idx_pascal_shares_hashes'),
        ('idx_studio_ai_ledger_user_date'),
        ('idx_studio_ai_ledger_scene_date')
      ) AS required(name)
    `
    if (schema?.ready) return

    await sql`
      CREATE TABLE IF NOT EXISTS pascal_scenes (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        project_id TEXT,
        owner_id TEXT,
        thumbnail_url TEXT,
        version INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        node_count INTEGER NOT NULL,
        graph_json TEXT NOT NULL
      )
    `
    await sql`
      CREATE INDEX IF NOT EXISTS idx_pascal_scenes_owner_updated
        ON pascal_scenes (owner_id, updated_at DESC, id ASC)
    `
    await sql`
      CREATE INDEX IF NOT EXISTS idx_pascal_scenes_project_updated
        ON pascal_scenes (project_id, updated_at DESC, id ASC)
    `
    await sql`
      CREATE TABLE IF NOT EXISTS pascal_scene_revisions (
        id BIGSERIAL PRIMARY KEY,
        scene_id TEXT NOT NULL REFERENCES pascal_scenes(id) ON DELETE CASCADE,
        version INTEGER NOT NULL,
        graph_json TEXT NOT NULL,
        author_kind TEXT NOT NULL,
        author_id TEXT,
        created_at TEXT NOT NULL,
        UNIQUE (scene_id, version)
      )
    `
    await sql`
      CREATE TABLE IF NOT EXISTS pascal_scene_events (
        event_id BIGSERIAL PRIMARY KEY,
        scene_id TEXT NOT NULL REFERENCES pascal_scenes(id) ON DELETE CASCADE,
        version INTEGER NOT NULL,
        kind TEXT NOT NULL,
        created_at TEXT NOT NULL,
        graph_json TEXT NOT NULL
      )
    `
    await sql`
      CREATE INDEX IF NOT EXISTS idx_pascal_scene_events_scene
        ON pascal_scene_events (scene_id, event_id ASC)
    `
    await sql`
      CREATE TABLE IF NOT EXISTS pascal_artifacts (
        sha256 TEXT PRIMARY KEY,
        content BYTEA NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `
    await sql`
      CREATE TABLE IF NOT EXISTS pascal_thumbnails (
        scene_id TEXT PRIMARY KEY REFERENCES pascal_scenes(id) ON DELETE CASCADE,
        content BYTEA NOT NULL,
        updated_at_ms BIGINT NOT NULL
      )
    `
    await sql`
      CREATE TABLE IF NOT EXISTS pascal_shares (
        scene_id TEXT PRIMARY KEY REFERENCES pascal_scenes(id) ON DELETE CASCADE,
        version INTEGER NOT NULL DEFAULT 0,
        artifact_hashes JSONB NOT NULL DEFAULT '[]'::jsonb,
        shared_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `
    await sql`
      CREATE INDEX IF NOT EXISTS idx_pascal_shares_hashes
        ON pascal_shares USING GIN (artifact_hashes)
    `
    await sql`
      CREATE TABLE IF NOT EXISTS studio_ai_settings (
        scope TEXT PRIMARY KEY,
        monthly_limit DOUBLE PRECISION,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `
    await sql`
      CREATE TABLE IF NOT EXISTS studio_ai_ledger (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        scene_id TEXT NOT NULL,
        run_id TEXT,
        digest TEXT NOT NULL,
        model TEXT NOT NULL,
        status TEXT NOT NULL,
        reserve_usd DOUBLE PRECISION NOT NULL,
        tokens_in INTEGER,
        tokens_out INTEGER,
        thinking_tokens INTEGER,
        cached_tokens INTEGER,
        usd DOUBLE PRECISION,
        reply_json JSONB,
        usage_json JSONB,
        created_at TEXT NOT NULL
      )
    `
    await sql`
      CREATE INDEX IF NOT EXISTS idx_studio_ai_ledger_user_date
        ON studio_ai_ledger (user_id, created_at DESC)
    `
    await sql`
      CREATE INDEX IF NOT EXISTS idx_studio_ai_ledger_scene_date
        ON studio_ai_ledger (scene_id, created_at DESC)
    `
    await sql`
      CREATE TABLE IF NOT EXISTS studio_project_meta (
        scene_id TEXT PRIMARY KEY REFERENCES pascal_scenes(id) ON DELETE CASCADE,
        owner_id TEXT,
        meta_json JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `
  })().catch((err) => {
    cache?.delete(cacheKey)
    throw err
  })

  cache.set(cacheKey, promise)
  return promise
}
