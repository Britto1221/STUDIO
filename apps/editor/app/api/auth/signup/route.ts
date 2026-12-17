import { NextResponse } from 'next/server'
import { z } from 'zod'
import { resolvePublicUrl } from '@/lib/public-url'
import {
  clearLoginFailures,
  issueSupabaseSession,
  loginDeviceCookie,
  loginRetryAfter,
  loginThrottleKey,
  recordLoginFailure,
  resolveAuthMode,
  resolveSupabaseAuthConfig,
  SESSION_TTL_SECONDS,
  sessionCookie,
} from '@/lib/self-host-auth'
import { signUpWithSupabasePassword } from '@/lib/supabase-auth'

export const dynamic = 'force-dynamic'

const signupSchema = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(8).max(200),
})

export async function POST(request: Request) {
  if (resolveAuthMode(request) !== 'supabase') {
    return NextResponse.json({ error: 'signup_unavailable' }, { status: 404 })
  }
  const config = resolveSupabaseAuthConfig()
  if (!config) {
    return NextResponse.json({ error: 'auth_not_configured' }, { status: 503 })
  }

  const parsed = signupSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'invalid_request',
        message: 'Enter a valid email and a password of at least 8 characters.',
      },
      { status: 400 },
    )
  }

  const key = loginThrottleKey(request)
  const retryAfter = loginRetryAfter(key)
  if (retryAfter > 0) {
    const response = NextResponse.json({ error: 'rate_limited' }, { status: 429 })
    response.headers.set('Retry-After', String(retryAfter))
    return response
  }

  const callbackUrl = `${resolvePublicUrl(request)}/auth/callback`
  const result = await signUpWithSupabasePassword(
    config,
    parsed.data.email.toLowerCase(),
    parsed.data.password,
    callbackUrl,
  )
  if (!result.ok) {
    recordLoginFailure(key)
    return NextResponse.json(
      { error: 'signup_failed', message: result.error },
      { status: result.status },
    )
  }

  clearLoginFailures(key)
  if (!result.signedIn) {
    return NextResponse.json({ ok: true, signedIn: false, message: result.message })
  }
  const response = NextResponse.json({ ok: true, signedIn: true })
  response.headers.append(
    'Set-Cookie',
    sessionCookie(request, issueSupabaseSession(result.user), SESSION_TTL_SECONDS),
  )
  response.headers.append('Set-Cookie', loginDeviceCookie(request))
  return response
}
