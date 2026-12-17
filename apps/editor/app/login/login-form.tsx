'use client'

import { useRouter } from 'next/navigation'
import { type FormEvent, useState } from 'react'
import { PRIMARY_PILL } from '@/components/app-shell'
import { cn } from '@/lib/utils'

export function LoginForm({
  next,
  supabaseMode = false,
}: {
  next: string
  supabaseMode?: boolean
}) {
  const router = useRouter()
  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    setNotice(null)
    try {
      const endpoint = supabaseMode && authTab === 'signup' ? '/api/auth/signup' : '/api/auth/login'
      const payload = supabaseMode ? { email, password } : { password }
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (response.status === 429) {
        setError('Too many attempts. Try again in a minute.')
        return
      }
      if (supabaseMode && authTab === 'signup') {
        const data = (await response.json().catch(() => null)) as {
          signedIn?: boolean
          message?: string
        } | null
        if (!response.ok) {
          setError(data?.message || 'Unable to create account.')
          return
        }
        if (!data?.signedIn) {
          setNotice(data?.message || 'Check your email to confirm your account, then sign in.')
          setAuthTab('signin')
          return
        }
        router.push(next)
        router.refresh()
        return
      }
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { message?: string } | null
        setError(
          supabaseMode
            ? data?.message || 'Invalid email or password.'
            : 'That password is not right.',
        )
        return
      }
      router.push(next)
      router.refresh()
    } catch {
      setError('Could not reach the editor.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="mt-5 flex flex-col gap-3" onSubmit={handleSubmit}>
      {supabaseMode && (
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-accent p-1 text-xs">
          <button
            className={cn(
              'rounded-md py-1.5 font-medium transition-colors',
              authTab === 'signin'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
            onClick={() => {
              setAuthTab('signin')
              setError(null)
              setNotice(null)
            }}
            type="button"
          >
            Sign in
          </button>
          <button
            className={cn(
              'rounded-md py-1.5 font-medium transition-colors',
              authTab === 'signup'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
            onClick={() => {
              setAuthTab('signup')
              setError(null)
              setNotice(null)
            }}
            type="button"
          >
            Create account
          </button>
        </div>
      )}

      {supabaseMode && (
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Email</span>
          <input
            autoComplete="email"
            className="rounded-lg border border-input bg-accent px-3 py-2 text-sm outline-none focus:border-ring"
            name="email"
            onChange={(event) => setEmail(event.target.value)}
            required
            type="email"
            value={email}
          />
        </label>
      )}

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Password</span>
        <input
          autoComplete={supabaseMode && authTab === 'signup' ? 'new-password' : 'current-password'}
          className="rounded-lg border border-input bg-accent px-3 py-2 text-sm outline-none focus:border-ring"
          minLength={supabaseMode && authTab === 'signup' ? 8 : undefined}
          name="password"
          onChange={(event) => setPassword(event.target.value)}
          required
          type="password"
          value={password}
        />
      </label>

      {notice && <p className="text-emerald-400 text-xs">{notice}</p>}
      {error && <p className="text-destructive text-xs">{error}</p>}

      <button
        className={cn(PRIMARY_PILL, 'mt-1 py-2')}
        disabled={
          submitting || password.length === 0 || (supabaseMode && email.trim().length === 0)
        }
        type="submit"
      >
        {submitting
          ? authTab === 'signup' && supabaseMode
            ? 'Creating account…'
            : 'Signing in…'
          : authTab === 'signup' && supabaseMode
            ? 'Create account'
            : 'Sign in'}
      </button>
    </form>
  )
}
