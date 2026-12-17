import { NextResponse } from 'next/server'
import {
  clearLoginFailures,
  issueSession,
  issueSupabaseSession,
  loginDeviceCookie,
  loginRetryAfter,
  loginThrottleKey,
  recordLoginFailure,
  resolveAuthMode,
  resolveSupabaseAuthConfig,
  SESSION_TTL_SECONDS,
  sessionCookie,
  verifyPassword,
} from '@/lib/self-host-auth'
import { signInWithSupabasePassword } from '@/lib/supabase-auth'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const mode = resolveAuthMode(request)
  if (mode !== 'password' && mode !== 'supabase') {
    return NextResponse.json({ error: 'password_not_configured' }, { status: 404 })
  }

  let body: { email?: unknown; password?: unknown }
  try {
    body = (await request.json()) as { email?: unknown; password?: unknown }
  } catch {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 })
  }
  if (typeof body.password !== 'string') {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 })
  }
  if (mode === 'supabase' && (typeof body.email !== 'string' || !body.email.trim())) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 })
  }

  // Check the budget, verify and record with no await in between on password
  // mode, so concurrent guesses cannot bypass the backoff window.
  const key = loginThrottleKey(request)
  const retryAfter = loginRetryAfter(key)
  if (retryAfter > 0) {
    const response = NextResponse.json({ error: 'rate_limited' }, { status: 429 })
    response.headers.set('Retry-After', String(retryAfter))
    return response
  }

  if (mode === 'password') {
    if (!verifyPassword(body.password)) {
      recordLoginFailure(key)
      return NextResponse.json({ error: 'invalid_password' }, { status: 401 })
    }
    clearLoginFailures(key)
    const response = new NextResponse(null, { status: 204 })
    response.headers.append(
      'Set-Cookie',
      sessionCookie(request, issueSession(), SESSION_TTL_SECONDS),
    )
    response.headers.append('Set-Cookie', loginDeviceCookie(request))
    return response
  }

  const config = resolveSupabaseAuthConfig()
  if (!config) {
    return NextResponse.json({ error: 'auth_not_configured' }, { status: 503 })
  }
  const result = await signInWithSupabasePassword(
    config,
    (body.email as string).trim().toLowerCase(),
    body.password,
  )
  if (!result.ok) {
    recordLoginFailure(key)
    return NextResponse.json(
      { error: 'invalid_credentials', message: result.error },
      { status: result.status },
    )
  }

  clearLoginFailures(key)
  const response = new NextResponse(null, { status: 204 })
  response.headers.append(
    'Set-Cookie',
    sessionCookie(request, issueSupabaseSession(result.user), SESSION_TTL_SECONDS),
  )
  response.headers.append('Set-Cookie', loginDeviceCookie(request))
  return response
}
