import type { D1Database } from '@cloudflare/workers-types'
import { utcDayKey, type DailyDescriptor } from '../src/daily.ts'
import { duration, type Score } from '../src/score.ts'
import { digest, pruneProfiles } from './auth.ts'
import { finishGrace } from './verify.ts'

const reject = (status: number) => new Response(null, { status })
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

type StatusRow = Score & {
  version: string | null
  id: string | null
  started_ms: number | null
  finished_ms: number | null
}

// Open the confirmation screen before starting the clock. A new player can
// persist their credential before sending the one request that consumes a try.
export async function dailyStatus(
  db: D1Database,
  key: string | null,
  now: number,
  version: string,
) {
  const day = utcDayKey(now)
  const token = key ?? crypto.randomUUID()
  const hash = await digest(token)
  const commands = []
  if (!key) {
    commands.push(
      db
        .prepare(
          `DELETE FROM daily_attempts WHERE id IN
        (SELECT id FROM daily_attempts WHERE finished_ms IS NULL AND started_ms < ? LIMIT 50)`,
        )
        .bind(now - 86_400_000),
      pruneProfiles(db),
      db
        .prepare('INSERT INTO players (id,credential_hash) VALUES (?,?)')
        .bind(crypto.randomUUID(), hash),
    )
  }
  commands.push(
    db
      .prepare(
        `SELECT c.version,a.id,a.started_ms,a.finished_ms,a.score,a.kings,a.perfect,a.skipped,a.missed
      FROM players p LEFT JOIN daily_challenges c ON c.day=?1
      LEFT JOIN daily_attempts a ON a.player_id=p.id AND a.day=c.day
      WHERE p.credential_hash=?2`,
      )
      .bind(day, hash),
  )
  const row = (await db.batch<StatusRow>(commands)).at(-1)?.results[0]
  if (!row) return reject(401)
  const base = { day, version: row.version ?? version, token: key ? undefined : token }
  if (row.finished_ms !== null) {
    const { id, score, kings, perfect, skipped, missed } = row
    return Response.json({ ...base, state: 'finished', id, score, kings, perfect, skipped, missed })
  }
  if (base.version !== version) return Response.json({ ...base, state: 'unavailable' })
  if (row.started_ms !== null) {
    const state = now - row.started_ms > duration + finishGrace ? 'expired' : 'started'
    return Response.json({ ...base, state })
  }
  return Response.json({ ...base, state: 'ready' })
}

type Claim = DailyDescriptor & {
  id: string | null
  request_id: string
  started_ms: number
  finished_ms: number | null
}

export async function startDaily(
  db: D1Database,
  key: string,
  body: Record<string, unknown>,
  now: number,
  version: string,
) {
  const day = utcDayKey(now)
  if (body.day !== day || body.version !== version) return reject(409)
  if (typeof body.requestId !== 'string' || !uuid.test(body.requestId)) return reject(400)
  const hash = await digest(key)
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]
  const id = crypto.randomUUID()
  // The first valid start pins the day. Both unique constraints and the
  // readback are in one D1 batch, including when several tabs race.
  const results = await db.batch<Claim>([
    db
      .prepare(
        `INSERT INTO daily_challenges(day,version,seed)
      SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM players WHERE credential_hash=?)
      ON CONFLICT(day) DO NOTHING`,
      )
      .bind(day, version, seed, hash),
    db
      .prepare(
        `INSERT INTO daily_attempts(id,day,player_id,request_id,started_ms)
      SELECT ?,c.day,p.id,?,? FROM players p JOIN daily_challenges c ON c.day=?
      WHERE p.credential_hash=? AND c.version=?
      ON CONFLICT(player_id,day) DO NOTHING`,
      )
      .bind(id, body.requestId, now, day, hash, version),
    db
      .prepare(
        `UPDATE players SET expires_at=unixepoch('now','+1 day')
      WHERE expires_at IS NOT NULL AND id=(SELECT player_id FROM daily_attempts WHERE id=?)`,
      )
      .bind(id),
    db
      .prepare(
        `SELECT c.day,c.seed,c.version,a.id,a.request_id,a.started_ms,a.finished_ms
      FROM players p JOIN daily_challenges c ON c.day=?
      LEFT JOIN daily_attempts a ON a.player_id=p.id AND a.day=c.day
      WHERE p.credential_hash=?`,
      )
      .bind(day, hash),
  ])
  const row = results.at(-1)?.results[0]
  if (!row) return reject(401)
  if (
    !row.id ||
    row.version !== version ||
    row.request_id !== body.requestId ||
    row.finished_ms !== null
  )
    return reject(409)
  const elapsed = Math.max(0, now - row.started_ms)
  if (elapsed >= duration) return reject(410)
  return Response.json(
    { id: row.id, day, seed: row.seed, version, elapsed },
    { status: row.id === id ? 201 : 200 },
  )
}
