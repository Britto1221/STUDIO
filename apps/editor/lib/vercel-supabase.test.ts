import { afterEach, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  ensurePascalPostgresSchema,
  PostgresSceneStore,
  shouldUsePostgresStorage,
} from '@pascal-app/mcp/storage'
import type { Sql } from 'postgres'
import { gateRequest } from '../proxy'
import { canAccessScene } from './scene-access'
import {
  issueSupabaseSession,
  resolveAuthMode,
  resolveSupabaseAuthConfig,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  sessionPrincipal,
  sessionUser,
} from './self-host-auth'
import { queryPgUsageRows, status, streamJsonWithKeepalive } from './studio-provider'

const OLD_ENV = { ...process.env }

const SUPABASE_ENV: NodeJS.ProcessEnv = {
  ...process.env,
  POSTGRES_PRISMA_URL: 'postgres://postgres:pw@db.example.supabase.co:6543/postgres?pgbouncer=true',
  SUPABASE_URL: 'https://proj.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  SUPABASE_JWT_SECRET: 'super-secret-jwt-key-for-tests-only',
}

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in OLD_ENV)) delete process.env[key]
  }
  Object.assign(process.env, OLD_ENV)
})

test('shouldUsePostgresStorage respects local SQLite overrides over Postgres env', () => {
  expect(shouldUsePostgresStorage(SUPABASE_ENV)).toBe(true)
  expect(shouldUsePostgresStorage({ ...SUPABASE_ENV, PASCAL_DB_PATH: '/tmp/test.db' })).toBe(false)
  expect(shouldUsePostgresStorage({ ...SUPABASE_ENV, PASCAL_DATA_DIR: '/tmp/pascal' })).toBe(false)
})

test('Supabase auth mode activates on network host and verifies signed user sessions', () => {
  const req = new Request('https://studio.vercel.app/', {
    headers: { host: 'studio.vercel.app' },
  })
  expect(resolveAuthMode(req, SUPABASE_ENV)).toBe('supabase')
  expect(resolveAuthMode(req, { ...SUPABASE_ENV, PASCAL_ADMIN_PASSWORD: 'admin' })).toBe('password')

  const config = resolveSupabaseAuthConfig(SUPABASE_ENV)
  expect(config?.url).toBe('https://proj.supabase.co')

  const token = issueSupabaseSession(
    { id: 'user-uuid-1', email: 'architect@example.com' },
    SUPABASE_ENV,
  )
  const authedReq = new Request('https://studio.vercel.app/', {
    headers: {
      host: 'studio.vercel.app',
      cookie: `${SESSION_COOKIE}=${token}`,
    },
  })
  expect(sessionUser(authedReq, SUPABASE_ENV)).toEqual({
    id: 'user-uuid-1',
    email: 'architect@example.com',
  })
  expect(sessionPrincipal(authedReq, SUPABASE_ENV)).toBe('user-uuid-1')

  const tamperedReq = new Request('https://studio.vercel.app/', {
    headers: {
      host: 'studio.vercel.app',
      cookie: `${SESSION_COOKIE}=${token}x`,
    },
  })
  expect(sessionPrincipal(tamperedReq, SUPABASE_ENV)).toBeNull()
})

test('proxy gate enforces Supabase login while leaving signup, callback, and embeds open', () => {
  Object.assign(process.env, SUPABASE_ENV)
  delete process.env.PASCAL_ADMIN_PASSWORD
  delete process.env.PASCAL_AUTH

  const anonPage = gateRequest(
    new Request('https://studio.vercel.app/project/villa-1', {
      headers: { host: 'studio.vercel.app' },
    }),
  )
  expect(anonPage?.status).toBe(307)
  expect(anonPage?.headers.get('location')).toBe(
    'https://studio.vercel.app/login?next=%2Fproject%2Fvilla-1',
  )

  const anonApi = gateRequest(
    new Request('https://studio.vercel.app/api/studio', {
      headers: { host: 'studio.vercel.app' },
    }),
  )
  expect(anonApi?.status).toBe(401)

  expect(
    gateRequest(
      new Request('https://studio.vercel.app/api/auth/signup', {
        headers: { host: 'studio.vercel.app' },
      }),
    ),
  ).toBeNull()
  expect(
    gateRequest(
      new Request('https://studio.vercel.app/auth/callback', {
        headers: { host: 'studio.vercel.app' },
      }),
    ),
  ).toBeNull()
  expect(
    gateRequest(
      new Request('https://studio.vercel.app/embed/villa-1', {
        headers: { host: 'studio.vercel.app' },
      }),
    ),
  ).toBeNull()

  const token = issueSupabaseSession({ id: 'user-a', email: 'a@example.com' }, SUPABASE_ENV)
  expect(
    gateRequest(
      new Request('https://studio.vercel.app/project/villa-1', {
        headers: { host: 'studio.vercel.app', cookie: `${SESSION_COOKIE}=${token}` },
      }),
    ),
  ).toBeNull()
})

test('canAccessScene isolates user-owned scenes in multi-user Supabase mode', () => {
  const tokenA = issueSupabaseSession({ id: 'user-a', email: 'a@example.com' }, SUPABASE_ENV)
  const tokenB = issueSupabaseSession({ id: 'user-b', email: 'b@example.com' }, SUPABASE_ENV)
  const reqA = new Request('https://studio.vercel.app/api/scenes/s1', {
    headers: { host: 'studio.vercel.app', cookie: `${SESSION_COOKIE}=${tokenA}` },
  })
  const reqB = new Request('https://studio.vercel.app/api/scenes/s1', {
    headers: { host: 'studio.vercel.app', cookie: `${SESSION_COOKIE}=${tokenB}` },
  })

  expect(canAccessScene({ ownerId: 'user-a' }, reqA, SUPABASE_ENV)).toBe(true)
  expect(canAccessScene({ ownerId: 'user-a' }, reqB, SUPABASE_ENV)).toBe(false)
  expect(canAccessScene({ ownerId: null }, reqA, SUPABASE_ENV)).toBe(false)
})

test('PostgresSceneStore save, load, and ownerId listing round-trip against SQL executor', async () => {
  const scenes = new Map<string, Record<string, unknown>>()
  const runSql = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const query = strings.join('?').replace(/\s+/g, ' ').trim()
    if (query.startsWith('CREATE TABLE') || query.startsWith('CREATE INDEX')) {
      return Promise.resolve([])
    }
    if (query.includes('FROM pascal_scenes WHERE id = ?')) {
      const id = String(values[0])
      const row = scenes.get(id)
      return Promise.resolve(row ? [row] : [])
    }
    if (query.startsWith('INSERT INTO pascal_scenes')) {
      const [
        id,
        name,
        project_id,
        owner_id,
        thumbnail_url,
        version,
        created_at,
        updated_at,
        size_bytes,
        node_count,
        graph_json,
      ] = values
      scenes.set(String(id), {
        id,
        name,
        project_id,
        owner_id,
        thumbnail_url,
        version,
        created_at,
        updated_at,
        size_bytes,
        node_count,
        graph_json,
      })
      return Promise.resolve([])
    }
    if (query.startsWith('INSERT INTO pascal_scene_revisions')) {
      return Promise.resolve([])
    }
    if (query.includes('FROM pascal_scenes WHERE owner_id = ?')) {
      const ownerId = String(values[0])
      return Promise.resolve([...scenes.values()].filter((r) => r.owner_id === ownerId))
    }
    return Promise.resolve([])
  }
  const fakeSql = Object.assign(runSql, {
    begin: async (fn: (tx: unknown) => Promise<unknown>) => fn(fakeSql),
  }) as unknown as Sql

  const store = new PostgresSceneStore({ sql: fakeSql })
  expect(store.backend).toBe('supabase')

  const saved = await store.save({
    id: 'house-one',
    name: 'House One',
    ownerId: 'user-a',
    graph: {
      rootNodeIds: ['n1'],
      nodes: { n1: { id: 'n1', type: 'site', children: [] } },
    } as never,
  })
  expect(saved.id).toBe('house-one')
  expect(saved.ownerId).toBe('user-a')
  expect(saved.version).toBe(1)

  const loaded = await store.load('house-one')
  expect(loaded?.name).toBe('House One')
  expect(loaded?.graph.rootNodeIds).toEqual(['n1'])

  const listedA = await store.list({ ownerId: 'user-a' })
  const listedB = await store.list({ ownerId: 'user-b' })
  expect(listedA.map((s) => s.id)).toEqual(['house-one'])
  expect(listedB).toEqual([])
})

test('queryPgUsageRows avoids untyped nullable Postgres parameters (42P18)', async () => {
  const queries: Array<{ query: string; values: unknown[] }> = []
  const runSql = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const query = strings.join('?').replace(/\s+/g, ' ').trim()
    queries.push({ query, values })
    if (query.includes('IS NOT NULL') && values.some((v) => v === null || v === undefined)) {
      throw new Error('ERROR: could not determine data type of parameter (42P18)')
    }
    return Promise.resolve([])
  }
  const fakeSql = runSql as unknown as Sql

  expect(await queryPgUsageRows(fakeSql, 'house-one', '2026-12')).toEqual([])
  expect(await queryPgUsageRows(fakeSql, 'house-one', '2026-12', 'run123')).toEqual([])
  expect(queries).toHaveLength(2)
  expect(queries[0]!.values).not.toContain(null)
  expect(queries[0]!.values).not.toContain(undefined)
})

test('ensurePascalPostgresSchema short-circuits DDL on warm-ready schema and PostgresSceneStore skips graph_json when includeGraphHash is false', async () => {
  const ddlQueries: string[] = []
  const readySql = ((strings: TemplateStringsArray) => {
    const query = strings.join('?').replace(/\s+/g, ' ').trim()
    ddlQueries.push(query)
    if (query.includes('to_regclass')) {
      return Promise.resolve([{ ready: true }])
    }
    return Promise.resolve([])
  }) as unknown as Sql

  await ensurePascalPostgresSchema(readySql, `ready-check-${Date.now()}`)
  expect(ddlQueries).toHaveLength(1)
  expect(ddlQueries[0]).toContain('to_regclass')

  const listQueries: string[] = []
  const listSql = Object.assign(
    (strings: TemplateStringsArray) => {
      const query = strings.join('?').replace(/\s+/g, ' ').trim()
      listQueries.push(query)
      if (query.includes('to_regclass')) {
        return Promise.resolve([{ ready: true }])
      }
      if (query.startsWith('SELECT id, name, project_id')) {
        return Promise.resolve([
          {
            id: 'proj-1',
            name: ' Villa ',
            project_id: 'proj-1',
            owner_id: 'user-a',
            thumbnail_url: null,
            version: 2,
            created_at: '2026-12-17T00:00:00.000Z',
            updated_at: '2026-12-17T00:00:00.000Z',
            size_bytes: 512,
            node_count: 4,
          },
        ])
      }
      return Promise.resolve([])
    },
    { begin: async (fn: (tx: unknown) => Promise<unknown>) => fn(listSql) },
  ) as unknown as Sql

  const store = new PostgresSceneStore({ sql: listSql })
  const summary = await store.list({ ownerId: 'user-a', includeGraphHash: false, limit: 25 })
  expect(summary).toHaveLength(1)
  expect(summary[0]!.graphHash).toBeUndefined()
  const selectQuery = listQueries.find((q) => q.startsWith('SELECT id, name, project_id'))
  expect(selectQuery).toBeDefined()
  expect(selectQuery).not.toContain('graph_json')
})

test('expired Supabase session cookies are rejected cleanly for recovery redirect', () => {
  const pastMs = Date.now() - (SESSION_TTL_SECONDS + 120) * 1000
  const expiredToken = issueSupabaseSession(
    { id: 'user-expired', email: 'old@example.com' },
    SUPABASE_ENV,
    pastMs,
  )
  const req = new Request('https://studio.vercel.app/', {
    headers: {
      host: 'studio.vercel.app',
      cookie: `${SESSION_COOKIE}=${expiredToken}`,
    },
  })
  expect(sessionPrincipal(req, SUPABASE_ENV)).toBeNull()
  Object.assign(process.env, SUPABASE_ENV)
  delete process.env.PASCAL_ADMIN_PASSWORD
  delete process.env.PASCAL_AUTH
  const res = gateRequest(req)
  expect(res?.status).toBe(307)
  expect(res?.headers.get('location')).toBe('https://studio.vercel.app/login')
})

test('streamJsonWithKeepalive emits newline keepalives and resolves valid JSON on success and error', async () => {
  let cleaned = 0
  const okRes = streamJsonWithKeepalive(
    async () => {
      await new Promise((r) => setTimeout(r, 35))
      return { ok: true, meter: { usd: 0.001 } }
    },
    { error: 'fallback' },
    () => {
      cleaned++
    },
    10,
  )
  expect(okRes.status).toBe(200)
  expect(okRes.headers.get('content-type')).toContain('application/json')
  const okText = await okRes.text()
  expect(okText.startsWith('\n')).toBe(true)
  expect(JSON.parse(okText)).toEqual({ ok: true, meter: { usd: 0.001 } })
  expect(cleaned).toBe(1)

  const errRes = streamJsonWithKeepalive(
    async () => {
      await new Promise((r) => setTimeout(r, 25))
      throw new Error('upstream timeout')
    },
    { error: 'Request failed. Check usage ledger before retrying. Usage unknown.' },
    () => {
      cleaned++
    },
    10,
  )
  expect(await errRes.json()).toEqual({
    error: 'Request failed. Check usage ledger before retrying. Usage unknown.',
  })
  expect(cleaned).toBe(2)
})

test('status trims padded GEMINI_API_KEY and GEMINI_MODEL environment variables', async () => {
  const prevNodeEnv = process.env.NODE_ENV
  const tempDir = mkdtempSync(path.join(tmpdir(), 'studio-trim-'))
  ;(process.env as Record<string, string | undefined>).NODE_ENV = 'production'
  process.env.PASCAL_DATA_DIR = tempDir
  delete process.env.PASCAL_ADMIN_PASSWORD
  delete process.env.PASCAL_AUTH
  delete process.env.POSTGRES_PRISMA_URL
  process.env.GEMINI_API_KEY = '  test-key-with-whitespace \n'
  process.env.GEMINI_MODEL = ' gemini-4-hydrogen '
  process.env.STUDIO_SYNTHETIC_E2E = '0'
  try {
    const res = await status(
      new Request('http://127.0.0.1:3002/api/studio?scene=test', {
        headers: {
          host: '127.0.0.1:3002',
          origin: 'http://127.0.0.1:3002',
        },
      }),
    )
    expect(res.status).toBe(200)
    const json = (await res.json()) as { configured: boolean; model: string }
    expect(json.model).toBe('gemini-4-hydrogen')
    expect(json.configured).toBe(true)
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
    if (prevNodeEnv === undefined)
      delete (process.env as Record<string, string | undefined>).NODE_ENV
    else (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv
  }
})
