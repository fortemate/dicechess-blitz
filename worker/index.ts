import type { D1Database, RateLimit } from '@cloudflare/workers-types'
import { type Score, validScore } from '../src/score.ts'
import { resultPage } from './page.ts'

type Env = { RESULTS: D1Database; SHARES: RateLimit }
const origins = new Set(['https://blitz.fortemate.com', 'https://fortemate.github.io'])
const cutoff = "unixepoch('now', '-30 days')"

function isScore(value: unknown): value is Score {
  if (!value || typeof value !== 'object') return false
  return (
    Object.keys(value).length === 4 &&
    validScore(value as Score) &&
    Object.values(value).every((n) => n <= 999999)
  )
}

async function publish(request: Request, env: Env) {
  const origin = request.headers.get('Origin')
  if (!origin || !origins.has(origin)) return new Response(null, { status: 403 })
  const headers = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  }
  const reply = (status: number) => new Response(null, { status, headers })
  if (request.method === 'OPTIONS') return reply(204)
  if (request.method !== 'POST') return reply(405)
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return reply(415)
  const size = Number(request.headers.get('Content-Length'))
  if (!(size > 0 && size <= 512)) return reply(413)
  const body: unknown = await request.json().catch(() => null)
  if (!isScore(body)) return reply(400)
  const { score, kings, perfect, skipped } = body
  const key = request.headers.get('CF-Connecting-IP') ?? 'local'
  if (!(await env.SHARES.limit({ key })).success) return reply(429)
  const id = crypto.randomUUID()
  await env.RESULTS.batch([
    env.RESULTS.prepare(
      `DELETE FROM shared_results WHERE id IN (SELECT id FROM shared_results WHERE created_at <= ${cutoff} LIMIT 50)`,
    ),
    env.RESULTS.prepare(
      'INSERT INTO shared_results(id, score, kings, perfect, skipped) VALUES (?, ?, ?, ?, ?)',
    ).bind(id, score, kings, perfect, skipped),
  ])
  return Response.json({ id }, { status: 201, headers })
}

async function handle(request: Request, env: Env) {
  const path = new URL(request.url).pathname
  if (path === '/api/results') return publish(request, env)
  const id = /^\/r\/([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/.exec(
    path,
  )?.[1]
  if (!id) return new Response('Not found', { status: 404 })
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 })
  const row = await env.RESULTS.prepare(
    `SELECT score,kings,perfect,skipped FROM shared_results WHERE id = ? AND created_at > ${cutoff}`,
  )
    .bind(id)
    .first<Score>()
  return resultPage(id, row)
}

export default {
  async fetch(request: Request, env: Env) {
    try {
      return await handle(request, env)
    } catch {
      return new Response('Temporarily unavailable', {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      })
    }
  },
}
