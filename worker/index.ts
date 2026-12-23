import { metrics } from './metrics.ts'
import { dailyLeaderboard, leaderboard } from './leaderboard.ts'
import type { D1Database, RateLimit } from '@cloudflare/workers-types'
import { type Score, validScore } from '../src/score.ts'
import { session } from './sessions.ts'
import { resultPage } from './page.ts'

type Env = { RESULTS: D1Database; SHARES: RateLimit; SESSIONS: RateLimit }
const origins = new Set(['https://blitz.fortemate.com', 'https://fortemate.github.io'])
const cutoff = "unixepoch('now', '-30 days')"

function isScore(value: unknown): value is Score {
  if (!value || typeof value !== 'object') return false
  return (
    Object.keys(value).length === (Object.hasOwn(value, 'missed') ? 5 : 4) &&
    validScore(value as Score) &&
    Object.values(value).every((n) => n <= 999999)
  )
}

const boardRoutes = new Set([
  '/api/leaderboard',
  '/api/leaderboard/post',
  '/api/leaderboard/profile',
])
const dailyRoutes = new Set([
  '/api/daily/post',
  '/api/daily/status',
  '/api/daily/start',
  '/api/daily/finish',
])
const routes = new Set([
  '/api/metrics',
  ...dailyRoutes,
  '/api/leaderboard/daily',
  ...boardRoutes,
  '/api/results',
  '/api/sessions',
  '/api/sessions/finish',
  '/api/sessions/share',
])

async function post(request: Request, env: Env, path: string) {
  const legacy = path === '/api/results'
  const reply = (status: number) => new Response(null, { status })
  if (request.method === 'OPTIONS') return reply(204)
  if (request.method !== 'POST') return reply(405)
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return reply(415)
  const size = Number(request.headers.get('Content-Length'))
  const limit = path.endsWith('/finish') ? 40_960 : 512
  if (!(size > 0 && size <= limit) || request.headers.has('Content-Encoding')) return reply(413)
  const key = request.headers.get('CF-Connecting-IP') ?? 'local'
  const limiter = legacy ? env.SHARES : env.SESSIONS
  if (!(await limiter.limit({ key: path + ':' + key })).success) return reply(429)
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400)
  if (path === '/api/metrics') return metrics(env.RESULTS, body)
  if (legacy) return isScore(body) ? publish(body, env) : reply(400)
  return dispatch(request, env, path, body)
}

function dispatch(request: Request, env: Env, path: string, body: Record<string, unknown>) {
  const auth = request.headers.get('Authorization')
  if (path === '/api/leaderboard/daily' || path === '/api/daily/post') {
    // The mirror can read the public Daily table but has its own Play profile.
    const viewer = request.headers.get('Origin') === 'https://blitz.fortemate.com' ? auth : null
    return dailyLeaderboard(env.RESULTS, path, viewer, body)
  }
  if (boardRoutes.has(path)) return leaderboard(env.RESULTS, path, auth, body)
  return session(env.RESULTS, path, auth, body, Date.now())
}

async function api(request: Request, env: Env, path: string) {
  const origin = request.headers.get('Origin')
  if (
    !origin ||
    !origins.has(origin) ||
    (dailyRoutes.has(path) && origin !== 'https://blitz.fortemate.com')
  )
    return new Response(null, { status: 403 })
  const response = await post(request, env, path).catch(() => new Response(null, { status: 503 }))
  response.headers.set('Access-Control-Allow-Origin', origin)
  response.headers.set('Access-Control-Allow-Methods', 'POST')
  response.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  response.headers.set('Cache-Control', 'no-store')
  response.headers.set('Vary', 'Origin')
  return response
}

async function publish(body: Score, env: Env) {
  const { score, kings, perfect, skipped, missed } = body
  const id = crypto.randomUUID()
  await env.RESULTS.batch([
    env.RESULTS.prepare(
      `DELETE FROM shared_results WHERE id IN (SELECT id FROM shared_results WHERE created_at <= ${cutoff} LIMIT 50)`,
    ),
    env.RESULTS.prepare(
      'INSERT INTO shared_results(id, score, kings, perfect, skipped, missed) VALUES (?, ?, ?, ?, ?, ?)',
    ).bind(id, score, kings, perfect, skipped, missed ?? null),
  ])
  return Response.json({ id }, { status: 201 })
}

async function handle(request: Request, env: Env) {
  const path = new URL(request.url).pathname
  if (routes.has(path)) return api(request, env, path)
  const id = /^\/r\/([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/.exec(
    path,
  )?.[1]
  if (!id) return new Response('Not found', { status: 404 })
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 })
  const row = await env.RESULTS.prepare(
    `SELECT score,kings,perfect,skipped,missed,0 AS verified FROM shared_results WHERE id = ?1 AND created_at > ${cutoff}
    UNION ALL SELECT score,kings,perfect,skipped,missed,1 AS verified FROM verified_runs WHERE link = ?1 AND linked_at > ${cutoff}`,
  )
    .bind(id)
    .first<Score & { verified: number }>()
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
