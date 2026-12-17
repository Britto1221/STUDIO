import { NextResponse } from 'next/server'
import { resolvePublicUrl } from '@/lib/public-url'
import { safeNextPath } from '@/lib/safe-next-path'
import {
  issueSupabaseSession,
  resolveAuthMode,
  resolveSupabaseAuthConfig,
  SESSION_TTL_SECONDS,
  sessionCookie,
} from '@/lib/self-host-auth'
import { verifySupabaseTokenHash } from '@/lib/supabase-auth'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const url = new URL(request.url)
  const origin = resolvePublicUrl(request)
  const next = safeNextPath(url.searchParams.get('next') ?? undefined, origin)

  if (resolveAuthMode(request) !== 'supabase') {
    return NextResponse.redirect(new URL('/login', origin))
  }
  const config = resolveSupabaseAuthConfig()
  const tokenHash = url.searchParams.get('token_hash')
  const type = url.searchParams.get('type') ?? 'signup'
  if (!config || !tokenHash) {
    return NextResponse.redirect(new URL('/login?error=verification_failed', origin))
  }

  const verified = await verifySupabaseTokenHash(config, tokenHash, type)
  if (!verified.ok) {
    return NextResponse.redirect(new URL('/login?error=verification_failed', origin))
  }

  const response = NextResponse.redirect(new URL(next, origin))
  response.headers.append(
    'Set-Cookie',
    sessionCookie(request, issueSupabaseSession(verified.user), SESSION_TTL_SECONDS),
  )
  return response
}
