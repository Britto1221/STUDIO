import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { randomId } from '@pascal-app/core'

// Standalone Bun process. No real credentials or network transport.
process.env.GEMINI_API_KEY = 'offline-placeholder'
process.env.GEMINI_MODEL = 'gemini-4-hydrogen'
mkdirSync('.turbo/studio-test', { recursive: true })
process.chdir(mkdtempSync('.turbo/studio-test/run-'))
const { generate, configure, status } = await import('../apps/editor/lib/studio-provider')
let calls = 0
let countCalls = 0
let countStatus = 200
const origin = 'http://127.0.0.1:3002'
function request(id: string, request = 'gallery', ceiling: number | null = 5) {
  const body = JSON.stringify({
    id,
    sceneId: 'fixture',
    runId: id,
    ...(ceiling === null ? {} : { ceiling }),
    request,
    scene: '{}',
    progress: '',
    images: [],
  })
  return new Request(origin + '/api/studio', {
    method: 'POST',
    headers: {
      origin,
      host: '127.0.0.1:3002',
      'content-length': String(body.length),
      'content-type': 'application/json',
    },
    body,
  })
}
globalThis.fetch = async (_url, options) => {
  if (String(_url).endsWith(':countTokens')) {
    countCalls++
    if (countStatus !== 200) return new Response(null, { status: countStatus })
    const counted = JSON.parse(String(options?.body)).generateContentRequest
    assert.ok(counted.systemInstruction.parts[0].text.length > 100)
    return Response.json({ totalTokens: 1000 })
  }
  calls++
  if (calls === 3) throw Error('response lost')
  if (options?.signal?.aborted) throw Error('cancelled')
  const value = { tool: 'get_walls', input: {}, message: 'Inspect', more: false }
  return Response.json({
    candidates: [
      {
        finishReason: calls === 1 ? 'MAX_TOKENS' : 'STOP',
        content: { parts: [{ text: JSON.stringify(value) }] },
      },
    ],
    usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 80, thoughtsTokenCount: 20 },
  })
}
const id = randomId(32)
const denied = await generate(
  new Request(origin + '/api/studio', {
    method: 'POST',
    headers: request(id).headers,
    body: (await request(id).text()).replace('"ceiling":5', '"ceiling":0.06'),
  }),
)
assert.equal(denied.status, 402)
assert.equal(calls, 0)
const reply = await (await generate(request(id, 'gallery', null))).json()
assert.equal(reply.error, 'Truncated stage')
assert.equal(reply.meter.usd, 0.00225)
assert.deepEqual(await (await generate(request(id))).json(), reply)
assert.equal(calls, 1)
assert.equal((await generate(request(id, 'other'))).status, 409)
assert.equal(calls, 1)
assert.equal((await (await generate(request(randomId(32)))).json()).stage.tool, 'get_walls')
const controller = new AbortController()
controller.abort()
const stopped = new Request(request(randomId(32)), { signal: controller.signal })
assert.equal((await generate(stopped)).status, 502)
console.log('Offline transport passed: truncation, metering, replay, collision, success, abort')

const report = async () =>
  (
    await status(
      new Request(origin + '/api/studio?scene=fixture', { headers: request(id).headers }),
    )
  ).json()
const usage = await report()
assert.equal(usage.records.length, 2)
assert.equal((await generate(request(randomId(32)))).status, 502)
const held = await report()
assert.equal(held.records.length, 3)
assert.equal(held.records.filter((r: { held: number }) => r.held === 0.06294).length, 1)
assert.ok(Math.abs(held.month - 0.06744) < 1e-8)
assert.equal(JSON.stringify(usage).includes('Inspect'), false)
const config = await configure(
  new Request(origin + '/api/studio', {
    method: 'PUT',
    headers: request(id).headers,
    body: JSON.stringify({ monthly: 0.1 }),
  }),
)
assert.equal(config.status, 200)
assert.equal((await report()).monthly, 0.1)
assert.equal((await generate(request(randomId(32)))).status, 402)
assert.equal(calls, 3)
assert.deepEqual(await (await generate(request(id))).json(), reply)
assert.equal(calls, 3)
// Sub-output ceiling is blocked before transmitting private data to countTokens.
const beforeCount = countCalls
const preBlocked = await generate(
  new Request(origin + '/api/studio', {
    method: 'POST',
    headers: request(randomId(32)).headers,
    body: (await request(randomId(32)).text()).replace('"ceiling":5', '"ceiling":0.01'),
  }),
)
assert.equal(preBlocked.status, 402)
assert.equal(countCalls, beforeCount)
// Unavailable countTokens (404) falls back to documented conservative local bound.
const fallbackId = randomId(32)
countStatus = 404
await configure(
  new Request(origin + '/api/studio', {
    method: 'PUT',
    headers: request(id).headers,
    body: JSON.stringify({ monthly: null }),
  }),
)
const fallbackRes = await generate(request(fallbackId))
assert.equal(fallbackRes.status, 200)
assert.equal(calls, 4)
countStatus = 200
console.log(
  'Unresolved reservation, private metadata, monthly limit, pre-count block, fallback and free replay passed',
)

process.env.STUDIO_AI_PROVIDER = 'luna'
process.env.OPENAI_API_KEY = 'offline-placeholder'
let lunaCalls = 0
let lunaCounts = 0
globalThis.fetch = async (url, options) => {
  const payload = JSON.parse(String(options?.body))
  assert.equal(payload.model, 'gpt-6-luna')
  assert.equal(new Headers(options?.headers).get('Authorization'), 'Bearer offline-placeholder')
  if (String(url).endsWith('/input_tokens')) {
    lunaCounts++
    return Response.json({ input_tokens: 1000 })
  }
  lunaCalls++
  assert.equal(payload.max_output_tokens, 8192)
  assert.equal(payload.store, false)
  return Response.json({
    status: 'completed',
    output: [
      {
        type: 'message',
        content: [
          {
            type: 'output_text',
            text: JSON.stringify({ tool: 'get_walls', input: {}, message: 'Inspect', more: false }),
          },
        ],
      },
    ],
    usage: {
      input_tokens: 1000,
      output_tokens: 100,
      output_tokens_details: { reasoning_tokens: 20 },
    },
  })
}
assert.equal((await report()).model, 'gpt-6-luna')
const lunaId = randomId(32)
const lunaReply = await (await generate(request(lunaId))).json()
assert.equal(lunaReply.stage.tool, 'get_walls')
assert.equal(lunaReply.meter.model, 'gpt-6-luna')
assert.equal(lunaReply.meter.tokensOut, 80)
assert.equal(lunaReply.meter.thinkingTokens, 20)
assert.equal(lunaReply.meter.usd, 0.00015)
assert.deepEqual(await (await generate(request(lunaId))).json(), lunaReply)
assert.equal(lunaCounts, 1)
assert.equal(lunaCalls, 1)
console.log(
  'Luna transport passed: input counting, JSON stage, reasoning cost, reservation and replay',
)
