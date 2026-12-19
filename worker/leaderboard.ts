import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types'
import { publicName, type Place, type Standings, type DailyStandings } from '../src/standings.ts'
import { utcDayKey } from '../src/daily.ts'
import { bearerHash } from './auth.ts'

const dayMs = 86_400_000
const lifetime = 0
const reject = (status: number) => new Response(null, { status })

// Only completed, positive scores on this profile qualify. A credential or
// nickname alone never opts a private run into the standings.
function claimName(db: D1Database, owner: string, id: string, name: string, day?: string) {
  const source = day ? 'daily_attempts' : 'verified_runs'
  return db
    .prepare(
      `INSERT INTO leaderboard_names(player_id,name,name_key)
    SELECT r.player_id,?1,?2 FROM ${source} r JOIN players p ON p.id=r.player_id
    WHERE p.credential_hash=?3 AND r.id=?4 AND r.finished_ms IS NOT NULL AND r.score>0
    ${day ? 'AND r.day=?5' : ''}
    AND NOT EXISTS (SELECT 1 FROM leaderboard_names WHERE name_key=?2 AND player_id<>r.player_id)
    ON CONFLICT(player_id) DO UPDATE SET name=excluded.name,name_key=excluded.name_key
    RETURNING name`,
    )
    .bind(name, name.toLowerCase(), owner, id, ...(day ? [day] : []))
}

function postScore(db: D1Database, owner: string, id: string, name: string, today: number) {
  const key = name.toLowerCase()
  const profile = claimName(db, owner, id, name)
  // Reuse the same predicate for both periods. A delayed submission cannot
  // move yesterday's score into today's board.
  const best = (period: number) =>
    db
      .prepare(
        `INSERT INTO leaderboard_bests
    (period,player_id,score,kings,perfect,skipped,finished_ms)
    SELECT ?1,r.player_id,r.score,r.kings,r.perfect,r.skipped,r.finished_ms
    FROM verified_runs r JOIN players p ON p.id=r.player_id
    JOIN leaderboard_names n ON n.player_id=r.player_id
    WHERE p.credential_hash=?2 AND r.id=?3 AND n.name_key=?4
    AND r.finished_ms IS NOT NULL AND r.score>0 AND (?1=0 OR CAST(r.finished_ms / 86400000 AS INTEGER)=?1)
    ON CONFLICT(period,player_id) DO UPDATE SET score=excluded.score,kings=excluded.kings,
      perfect=excluded.perfect,skipped=excluded.skipped,finished_ms=excluded.finished_ms
    WHERE (excluded.score,-excluded.finished_ms) > (score,-finished_ms)`,
      )
      .bind(period, owner, id, key)
  const prune = db
    .prepare(
      `DELETE FROM leaderboard_bests WHERE rowid IN
    (SELECT rowid FROM leaderboard_bests WHERE period>0 AND period<? LIMIT 50)`,
    )
    .bind(today)
  return [profile, best(lifetime), best(today), prune]
}

function editProfile(db: D1Database, owner: string, name: string | null) {
  if (name === null)
    return db
      .prepare(
        `DELETE FROM leaderboard_names
    WHERE player_id=(SELECT id FROM players WHERE credential_hash=?) RETURNING name`,
      )
      .bind(owner)
  return db
    .prepare(
      `UPDATE leaderboard_names SET name=?1,name_key=?2
    WHERE player_id=(SELECT id FROM players WHERE credential_hash=?3)
    AND NOT EXISTS(SELECT 1 FROM leaderboard_names n WHERE n.name_key=?2 AND n.player_id<>leaderboard_names.player_id)
    RETURNING name`,
    )
    .bind(name, name.toLowerCase(), owner)
}

// Keep the indexed top 20 separate from the viewer's aggregate. A tie can
// extend beyond the visible rows, even when the viewer shares first place.
function board(db: D1Database, owner: string, period: number) {
  const leaders = db
    .prepare(
      `SELECT n.name,b.score,b.kings,b.perfect,b.skipped,
      b.player_id IS (SELECT id FROM players WHERE credential_hash=?1) AS mine
    FROM leaderboard_bests b JOIN leaderboard_names n ON n.player_id=b.player_id
    WHERE b.period=?2
    ORDER BY b.score DESC,b.finished_ms,b.player_id LIMIT 20`,
    )
    .bind(owner, period)
  const personal = db
    .prepare(
      `SELECT n.name,b.score,b.kings,b.perfect,b.skipped,
      1 + SUM(CASE WHEN d.score > b.score THEN d.players ELSE 0 END) AS rank,
      SUM(d.players) AS total
    FROM leaderboard_bests b JOIN leaderboard_names n ON n.player_id=b.player_id
    JOIN score_distribution d ON d.period=b.period
    WHERE b.player_id=(SELECT id FROM players WHERE credential_hash=?1) AND b.period=?2
    GROUP BY b.period,b.player_id`,
    )
    .bind(owner, period)
  return [leaders, personal]
}

type Row = Omit<Place, 'mine'> & { mine: number }
function places(leaders: Row[], personal: Row | undefined): Place[] {
  const list: Place[] = []
  for (const row of leaders) {
    const previous = list.at(-1)
    const rank = previous?.score === row.score ? previous.rank : list.length + 1
    list.push({
      ...row,
      rank,
      mine: Boolean(row.mine),
      total: row.mine ? personal?.total : undefined,
    })
  }
  if (personal && !list.some((row) => row.mine)) list.push({ ...personal, mine: true })
  return list
}

function operations(
  db: D1Database,
  path: string,
  owner: string | null,
  body: Record<string, unknown>,
  today: number,
): D1PreparedStatement[] | Response {
  const count = Object.keys(body).length
  if (path === '/api/leaderboard') return count === 0 ? [] : reject(400)
  if (!owner) return reject(401)
  const name = publicName(body.name)
  if (path === '/api/leaderboard/profile') {
    if (count !== 1 || (!name && body.name !== null)) return reject(400)
    return [editProfile(db, owner, name || null)]
  }
  if (
    path !== '/api/leaderboard/post' ||
    count !== 2 ||
    !name ||
    typeof body.id !== 'string' ||
    body.id.length !== 36
  )
    return reject(400)
  return postScore(db, owner, body.id, name, today)
}

export async function leaderboard(
  db: D1Database,
  path: string,
  authorization: string | null,
  body: Record<string, unknown>,
) {
  const owner = await bearerHash(authorization)
  const today = Math.floor(Date.now() / dayMs)
  const commands = operations(db, path, owner, body, today)
  if (commands instanceof Response) return commands
  const key = owner ?? ''
  const snapshot = await db.batch<Row>([
    ...commands,
    db
      .prepare(
        `SELECT name FROM leaderboard_names WHERE player_id=(SELECT id FROM players WHERE credential_hash=?)`,
      )
      .bind(key),
    ...board(db, key, today),
    ...board(db, key, lifetime),
  ])
  if (commands.length && !snapshot[0].results.length && body.name !== null) return reject(409)
  const [profile, daily, myDay, all, myBest] = snapshot.slice(-5)
  return Response.json({
    name: profile.results[0]?.name ?? null,
    today: places(daily.results, myDay.results[0]),
    all: places(all.results, myBest.results[0]),
  } satisfies Standings)
}

// A positive epoch day denotes Play, zero is all-time Play and its negative
// counterpart denotes Daily. All three share the same ranking index and triggers.
function postDaily(
  db: D1Database,
  owner: string,
  body: Record<string, unknown>,
  day: string,
  period: number,
  today: number,
) {
  const name = publicName(body.name)
  const id = body.id
  if (!owner) return reject(401)
  if (Object.keys(body).length !== 3 || !name || typeof id !== 'string' || id.length !== 36)
    return reject(400)
  const entry = db
    .prepare(
      `INSERT INTO leaderboard_bests
    (period,player_id,score,kings,perfect,skipped,finished_ms)
    SELECT ?1,r.player_id,r.score,r.kings,r.perfect,r.skipped,r.finished_ms
    FROM daily_attempts r JOIN players p ON p.id=r.player_id
    JOIN leaderboard_names n ON n.player_id=r.player_id
    WHERE p.credential_hash=?2 AND r.id=?3 AND n.name_key=?4 AND r.day=?5
    AND r.finished_ms IS NOT NULL AND r.score>0
    ON CONFLICT(period,player_id) DO NOTHING`,
    )
    .bind(period, owner, id, name.toLowerCase(), day)
  const prune = db
    .prepare(
      `DELETE FROM leaderboard_bests WHERE rowid IN
    (SELECT rowid FROM leaderboard_bests WHERE period<0 AND period>? LIMIT 50)`,
    )
    .bind(1 - today)
  return [claimName(db, owner, id, name, day), entry, prune]
}

export async function dailyLeaderboard(
  db: D1Database,
  path: '/api/leaderboard/daily' | '/api/daily/post',
  authorization: string | null,
  body: Record<string, unknown>,
  now = Date.now(),
) {
  const posting = path === '/api/daily/post'
  const today = Math.floor(now / dayMs)
  const day = !posting && !Object.hasOwn(body, 'day') ? utcDayKey(now) : body.day
  if (day !== utcDayKey(now) && day !== utcDayKey(now - dayMs)) {
    if (typeof day === 'string' && Date.parse(day) < (today - 1) * dayMs)
      return Response.json({ error: 'daily_closed' }, { status: 400 })
    return reject(400)
  }
  if (!posting && Object.keys(body).some((key) => key !== 'day')) return reject(400)
  const period = -Date.parse(day) / dayMs
  const owner = (await bearerHash(authorization)) ?? ''
  const commands = posting ? postDaily(db, owner, body, day, period, today) : []
  if (commands instanceof Response) return commands
  const viewer = db
    .prepare(
      `SELECT n.name,a.id,a.score FROM players p
    LEFT JOIN leaderboard_names n ON n.player_id=p.id
    LEFT JOIN daily_attempts a ON a.player_id=p.id AND a.day=?1 AND a.finished_ms IS NOT NULL AND a.score>0
    WHERE p.credential_hash=?2`,
    )
    .bind(day, owner)
  const results = await db.batch<Row & { id: string | null }>([
    ...commands,
    viewer,
    ...board(db, owner, period),
  ])
  if (posting && !results[0].results.length) return reject(409)
  const [profile, leaders, mine] = results.slice(-3)
  const player = profile.results[0]
  return Response.json({
    day,
    name: player?.name ?? null,
    rows: places(leaders.results, mine.results[0]),
    pending:
      player?.id && !mine.results.length ? { id: player.id, score: player.score } : undefined,
  } satisfies DailyStandings)
}
