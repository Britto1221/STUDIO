import { readFile } from 'node:fs/promises'
import path from 'node:path'
export async function GET() {
  const source = await readFile(
    path.resolve(process.cwd(), '../../node_modules/pdfjs-dist/build/pdf.worker.min.mjs'),
    'utf8',
  )
  return new Response(source, {
    headers: { 'Content-Type': 'text/javascript', 'X-Content-Type-Options': 'nosniff' },
  })
}
