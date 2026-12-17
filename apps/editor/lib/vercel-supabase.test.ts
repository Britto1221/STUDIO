import { afterEach, expect, test } from 'bun:test'
import { PostgresSceneStore, shouldUsePostgresStorage } from '@pascal-app/mcp/storage'
import type { Sql } from 'postgres'
import { gateRequest } from '../proxy'
import { canAccessScene } from './scene-access'
import {
  issueSupabaseSession,
  resolveAuthMode,
  resolveSupabaseAuthConfig,
  SESSION_COOKIE,
  sessionPrincipal,
  sessionUser,
} from './self-host-auth'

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
