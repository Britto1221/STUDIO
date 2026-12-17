import { spawnSync } from 'node:child_process'

const rawArgs = process.argv.slice(2)
const hasFilter = rawArgs.some((arg) => arg === '--filter' || arg.startsWith('--filter='))
const defaultArgs =
  !hasFilter && process.env.VERCEL
    ? ['run', 'build', '--filter=editor']
    : ['run', 'build', ...rawArgs]

const result = spawnSync('turbo', hasFilter ? ['run', 'build', ...rawArgs] : defaultArgs, {
  stdio: 'inherit',
  shell: process.platform === 'win32',
})

process.exit(result.status ?? 1)
