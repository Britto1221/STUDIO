import type { SessionUser, SupabaseAuthConfig } from './self-host-auth'

interface SupabaseAuthUserPayload {
  id?: unknown
  email?: unknown
}

interface SupabaseAuthPayload {
  access_token?: unknown
  user?: SupabaseAuthUserPayload | null
  error_description?: unknown
  msg?: unknown
  message?: unknown
}

function extractErrorMessage(payload: SupabaseAuthPayload | null, fallback: string): string {
  const msg = payload?.error_description ?? payload?.msg ?? payload?.message
  return typeof msg === 'string' && msg.trim() ? msg.trim() : fallback
}

function parseUser(user: SupabaseAuthUserPayload | null | undefined): SessionUser | null {
  if (!user || typeof user.id !== 'string' || !user.id) return null
  const email = typeof user.email === 'string' && user.email ? user.email : user.id
  return { id: user.id, email }
}

async function postSupabaseAuth(
  config: SupabaseAuthConfig,
  path: string,
  body: Record<string, unknown>,
): Promise<{ status: number; ok: boolean; data: SupabaseAuthPayload | null }> {
  const response = await fetch(`${config.url}/auth/v1${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: config.anonKey,
      Authorization: `Bearer ${config.anonKey}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  })
  const data = (await response.json().catch(() => null)) as SupabaseAuthPayload | null
  return { status: response.status, ok: response.ok, data }
}

export async function signInWithSupabasePassword(
  config: SupabaseAuthConfig,
  email: string,
  password: string,
): Promise<{ ok: true; user: SessionUser } | { ok: false; status: number; error: string }> {
  const { ok, status, data } = await postSupabaseAuth(config, '/token?grant_type=password', {
    email,
    password,
  })
  const user = parseUser(data?.user)
  if (!ok || typeof data?.access_token !== 'string' || !user) {
    return {
      ok: false,
      status: status >= 400 && status < 500 ? 401 : 502,
      error: extractErrorMessage(data, 'Invalid email or password'),
    }
  }
  return { ok: true, user }
}

export async function signUpWithSupabasePassword(
  config: SupabaseAuthConfig,
  email: string,
  password: string,
  redirectTo?: string,
): Promise<
  | { ok: true; signedIn: true; user: SessionUser }
  | { ok: true; signedIn: false; message: string }
  | { ok: false; status: number; error: string }
> {
  const { ok, status, data } = await postSupabaseAuth(config, '/signup', {
    email,
    password,
    ...(redirectTo ? { redirect_to: redirectTo } : {}),
  })
  const user = parseUser(data?.user)
  if (!ok || !user) {
    return {
      ok: false,
      status: status >= 400 && status < 500 ? 400 : 502,
      error: extractErrorMessage(data, 'Unable to create account'),
    }
  }
  if (typeof data?.access_token === 'string' && data.access_token.length > 0) {
    return { ok: true, signedIn: true, user }
  }
  return {
    ok: true,
    signedIn: false,
    message: 'Account created. Check your email to confirm your address, then sign in.',
  }
}

export async function verifySupabaseTokenHash(
  config: SupabaseAuthConfig,
  tokenHash: string,
  type: string,
): Promise<{ ok: true; user: SessionUser } | { ok: false; error: string }> {
  const { ok, data } = await postSupabaseAuth(config, '/verify', {
    token_hash: tokenHash,
    type,
  })
  const user = parseUser(data?.user)
  if (!ok || typeof data?.access_token !== 'string' || !user) {
    return { ok: false, error: extractErrorMessage(data, 'Invalid or expired verification link') }
  }
  return { ok: true, user }
}
