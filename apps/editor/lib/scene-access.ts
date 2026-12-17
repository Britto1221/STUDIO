import { timingSafeEqual } from 'node:crypto'
import type { SceneMeta } from '@pascal-app/mcp/storage/types'
import {
  type AuthMode,
  resolveAuthMode,
  resolveSupabaseAuthConfig,
  type SessionUser,
  sessionPrincipal,
  sessionUser,
} from './self-host-auth'

export function isMultiUserSupabaseMode(
  request?: Request,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (request) return resolveAuthMode(request, env) === 'supabase'
  return (
    !env.PASCAL_ADMIN_PASSWORD &&
    env.PASCAL_AUTH !== 'proxy' &&
    Boolean(resolveSupabaseAuthConfig(env))
  )
}

export function buildServerComponentRequest(headerStore: Headers, pathname = '/'): Request {
  const host = headerStore.get('x-forwarded-host') ?? headerStore.get('host') ?? 'localhost'
  const proto = headerStore.get('x-forwarded-proto') ?? 'http'
  return new Request(`${proto}://${host}${pathname}`, { headers: headerStore })
}

export function getServerComponentAuth(
  headerStore: Headers,
  pathname = '/',
  env: NodeJS.ProcessEnv = process.env,
): { mode: AuthMode; user: SessionUser | null; request: Request } {
  const request = buildServerComponentRequest(headerStore, pathname)
  return {
    mode: resolveAuthMode(request, env),
    user: sessionUser(request, env),
    request,
  }
}

function hasValidSceneBearerToken(request: Request, env: NodeJS.ProcessEnv): boolean {
  const configured = env.PASCAL_SCENE_API_TOKEN
  if (!configured) return false
  const auth = request.headers.get('authorization')
  const bearer = auth?.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : null
  const supplied = bearer ?? request.headers.get('x-pascal-scene-token')
  if (!supplied) return false
  const a = Buffer.from(supplied)
  const b = Buffer.from(configured)
  return a.length === b.length && timingSafeEqual(a, b)
}

export function canAccessScene(
  scene: Pick<SceneMeta, 'ownerId'>,
  request: Request,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (!isMultiUserSupabaseMode(request, env)) return true
  const userId = sessionPrincipal(request, env)
  if (userId) return scene.ownerId === userId
  if (hasValidSceneBearerToken(request, env)) return scene.ownerId === null
  return false
}
