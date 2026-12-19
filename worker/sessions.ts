import { bearerToken, digest, pruneProfiles } from './auth.ts'
import type { D1Database } from '@cloudflare/workers-types'
import { duration, type Score } from '../src/score.ts'
import type { Pools } from '../src/draw.ts'
import type { PuzzleTree } from './replay.ts'
import { dailyStatus, startDaily } from './daily.ts'
import { finishGrace, verifyDaily, verifyRun } from './verify.ts'

declare const REPLAY_JSON: string
declare const REPLAY_VERSION: string
const trees: Pools<PuzzleTree> = JSON.parse(REPLAY_JSON)
const reject = (status: number) => new Response(null, { status })

async function start(db: D1Database, version: unknown, credential: string | null) {
  if (version !== REPLAY_VERSION) return reject(409)
  const token = credential ?? crypto.randomUUID()
  const hash = await digest(token)
  const id = crypto.randomUUID()
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]
  const commands = [
    db
      .prepare(
        `DELETE FROM verified_runs WHERE id IN
        (SELECT id FROM verified_runs WHERE finished_ms IS NULL AND started_ms < ? LIMIT 50)`,
      )
      .bind(Date.now() - 600_000),
    pruneProfiles(db),
  ]
  if (!credential)
    commands.push(
      db
        .prepare('INSERT INTO players (id,credential_hash) VALUES (?,?)')
        .bind(crypto.randomUUID(), hash),
    )
  commands.push(
    db
      .prepare(
        `INSERT INTO verified_runs(id, player_id, version, seed, started_ms)
    SELECT ?, id, ?, ?, ? FROM players WHERE credential_hash = ? RETURNING player_id`,
      )
      .bind(id, REPLAY_VERSION, seed, Date.now(), hash),
    db
      .prepare(
        'SELECT name FROM leaderboard_names WHERE player_id=(SELECT id FROM players WHERE credential_hash=?)',
      )
      .bind(hash),
  )
  const results = await db.batch<{ player_id: string; name: string }>(commands)
  const owner = results.at(-2)?.results[0]?.player_id
  if (!owner) return reject(401)
  return Response.json(
    {
      id,
      seed,
      version: REPLAY_VERSION,
      alias: results.at(-1)?.results[0]?.name ?? 'Rook-' + owner.slice(0, 8),
      token: credential ? undefined : token,
    },
    { status: 201 },
  )
}

type Run = {
  day: string | null
  seed: number
  version: string
  started_ms: number
  journal_hash: string | null
} & Score
function receipt(row: Run, hash: string) {
  if (row.journal_hash !== hash) return reject(409)
  const { score, kings, perfect, skipped, missed } = row
  return Response.json({ score, kings, perfect, skipped, missed })
}

async function finish(
  db: D1Database,
  owner: string,
  id: string,
  events: unknown,
  received: number,
  table: 'verified_runs' | 'daily_attempts',
) {
  // Only the route selects the table. The client cannot choose the seed, day or rules.
  const daily = table === 'daily_attempts'
  const find = db
    .prepare(
      `SELECT ${daily ? 'day' : 'NULL AS day'},seed,version,started_ms,journal_hash,
      score,kings,perfect,skipped,missed FROM ${table}
      ${daily ? 'JOIN daily_challenges USING(day)' : ''}
      WHERE id=? AND player_id=(SELECT id FROM players WHERE credential_hash=?)`,
    )
    .bind(id, owner)
  const row = await find.first<Run>()
  if (!row) return reject(404)
  const hash = await digest(JSON.stringify(events))
  if (row.journal_hash) return receipt(row, hash)
  if (row.version !== REPLAY_VERSION) return reject(409)
  const elapsed = received - row.started_ms
  if (elapsed < duration) return reject(425)
  if (elapsed > duration + finishGrace) return reject(410)
  let result: Score
  try {
    result =
      row.day === null
        ? verifyRun(trees, row.seed, events)
        : verifyDaily(
            trees,
            { day: row.day, version: row.version, seed: row.seed },
            REPLAY_VERSION,
            events,
          )
  } catch {
    return reject(422)
  }
  const { score, kings, perfect, skipped, missed } = result
  // Only one request can transition the row. A racing retry sees the winner.
  const write = db
    .prepare(
      `UPDATE ${table} SET finished_ms=?,journal_hash=?,score=?,kings=?,perfect=?,skipped=?,missed=?
    WHERE id=? AND finished_ms IS NULL AND player_id=(SELECT id FROM players WHERE credential_hash=?)`,
    )
    .bind(received, hash, score, kings, perfect, skipped, missed, id, owner)
  const keepProfile = db
    .prepare(
      `UPDATE players SET expires_at=NULL
      WHERE credential_hash=? AND expires_at IS NOT NULL
      AND EXISTS (SELECT 1 FROM ${table} WHERE id=? AND player_id=players.id AND finished_ms IS NOT NULL)`,
    )
    .bind(owner, id)
  const [, saved] = await db.batch<Run>([write, find, keepProfile])
  return saved.results[0] ? receipt(saved.results[0], hash) : reject(404)
}

async function share(db: D1Database, owner: string, id: string) {
  const link = await db
    .prepare(
      `UPDATE verified_runs SET link=coalesce(link,?),linked_at=coalesce(linked_at,unixepoch())
    WHERE id=? AND player_id=(SELECT id FROM players WHERE credential_hash=?)
    AND finished_ms IS NOT NULL AND (linked_at IS NULL OR linked_at > unixepoch('now','-30 days'))
    RETURNING link`,
    )
    .bind(crypto.randomUUID(), id, owner)
    .first<string>('link')
  return link ? Response.json({ id: link }, { status: 201 }) : reject(404)
}

const finishTables = new Map<string, 'verified_runs' | 'daily_attempts'>([
  ['/api/sessions/finish', 'verified_runs'],
  ['/api/daily/finish', 'daily_attempts'],
])

export async function session(
  db: D1Database,
  path: string,
  authorization: string | null,
  body: Record<string, unknown>,
  received: number,
) {
  const key = bearerToken(authorization)
  if (authorization !== null && !key) return reject(401)
  const keys = Object.keys(body).length
  if (path === '/api/sessions' && keys === 1 && Object.hasOwn(body, 'version'))
    return start(db, body.version, key)
  if (path === '/api/daily/status' && keys === 0)
    return dailyStatus(db, key, received, REPLAY_VERSION)
  if (!key) return reject(401)
  if (path === '/api/daily/start' && keys === 3)
    return startDaily(db, key, body, received, REPLAY_VERSION)
  if (typeof body.id !== 'string' || body.id.length !== 36) return reject(400)
  const owner = await digest(key)
  const table = finishTables.get(path)
  if (table && keys === 2 && Array.isArray(body.events))
    return finish(db, owner, body.id, body.events, received, table)
  if (path === '/api/sessions/share' && keys === 1) return share(db, owner, body.id)
  return reject(400)
}
