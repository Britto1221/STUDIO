import { configure, generate, status } from '@/lib/studio-provider'

export const runtime = 'nodejs'
export const POST = generate

export const GET = status
export const PUT = configure
