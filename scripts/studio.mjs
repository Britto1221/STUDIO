// Run from the Pascal checkout. Only pass the Gemini configuration into the editor.
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'

const env = { ...process.env, PASCAL_AUTH: 'loopback' }
if (process.argv.includes('--studio-env')) {
  const original = parseEnv(readFileSync(new URL('../../.env.local', import.meta.url), 'utf8'))
  for (const key of ['GEMINI_API_KEY', 'GEMINI_MODEL', 'GEMINI_LAYOUT_MODEL']) {
    if (original[key]) env[key] = original[key]
  }
}
env.NODE_OPTIONS ??= '--max-old-space-size=4608'
const next = fileURLToPath(new URL('../node_modules/next/dist/bin/next', import.meta.url))
const mode = process.argv.includes('--dev') ? 'dev' : 'start'
const child = spawn(process.execPath, [next, mode, '-H', '127.0.0.1', '-p', '3002'], {
  cwd: fileURLToPath(new URL('../apps/editor', import.meta.url)),
  env,
  stdio: 'inherit',
})
child.on('exit', (code) => {
  process.exitCode = code ?? 1
})
