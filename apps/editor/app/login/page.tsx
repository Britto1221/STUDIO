import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { AppCard } from '@/components/app-shell'
import { resolvePublicUrl } from '@/lib/public-url'
import { safeNextPath } from '@/lib/safe-next-path'
import { getServerComponentAuth } from '@/lib/scene-access'
import { LoginForm } from './login-form'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Sign in · Studio' }

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>
}) {
  const [{ next, error }, headerStore] = await Promise.all([searchParams, headers()])
  const { mode, user, request } = getServerComponentAuth(headerStore, '/login')
  const origin = resolvePublicUrl(request)
  const target = safeNextPath(next, origin)
  if ((mode === 'supabase' || mode === 'password') && user) {
    redirect(target)
  }
  const supabaseMode = mode === 'supabase'

  return (
    <AppCard>
      <h1 className="mt-6 font-semibold text-lg">
        {supabaseMode ? 'Welcome to Studio' : 'Sign in to this editor'}
      </h1>
      <p className="mt-1 text-muted-foreground text-sm">
        {supabaseMode
          ? 'Sign in or create an account to save 3D architectural projects and use the AI studio.'
          : 'Enter the admin password set for this instance.'}
      </p>
      {error === 'verification_failed' && (
        <p className="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive text-xs">
          Verification link expired or invalid. Sign in or create a new account below.
        </p>
      )}
      <LoginForm next={target} supabaseMode={supabaseMode} />
    </AppCard>
  )
}
