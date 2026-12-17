import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'

const require = createRequire(import.meta.url)

export async function GET() {
  let workerPath: string
  try {
    workerPath = require.resolve('pdfjs-dist/build/pdf.worker.min.mjs')
  } catch {
    workerPath = path.resolve(
      /*turbopackIgnore: true*/ process.cwd(),
      '../../node_modules/pdfjs-dist/build/pdf.worker.min.mjs',
    )
  }
  const source = await readFile(/*turbopackIgnore: true*/ workerPath, 'utf8')
  return new Response(source, {
    headers: { 'Content-Type': 'text/javascript', 'X-Content-Type-Options': 'nosniff' },
  })
}
