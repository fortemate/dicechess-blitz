import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types'
import { publicName, type Place, type Standings } from '../src/standings.ts'
import { bearerHash } from './auth.ts'

const dayMs = 86_400_000
const lifetime = 0
const reject = (status: number) => new Response(null, { status })

// Only completed, positive scores on this profile qualify. A credential or
// nickname alone never opts a private run into the standings.
function postScore(db: D1Database, owner: string, id: string, name: string, today: number) {
  const key = name.toLowerCase()
  const profile = db
    .prepare(
      `INSERT INTO leaderboard_names(player_id,name,name_key)
    SELECT r.player_id,?1,?2 FROM verified_runs r JOIN players p ON p.id=r.player_id
    WHERE p.credential_hash=?3 AND r.id=?4 AND r.finished_ms IS NOT NULL AND r.score>0
    AND NOT EXISTS (SELECT 1 FROM leaderboard_names WHERE name_key=?2 AND player_id<>r.player_id)
    ON CONFLICT(player_id) DO UPDATE SET name=excluded.name,name_key=excluded.name_key
    RETURNING name`,
    )
    .bind(name, key, owner, id)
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
    WHERE (excluded.score,excluded.kings,-excluded.skipped,-excluded.finished_ms) >
          (score,kings,-skipped,-finished_ms)`,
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

// Only rank the indexed top 20. Fetch the viewer's place separately so a
// player outside that window can still see their position, including ties.
function board(db: D1Database, owner: string, period: number) {
  return db
    .prepare(
      `WITH viewer AS (SELECT id FROM players WHERE credential_hash=?1),
    leaders AS (SELECT * FROM leaderboard_bests WHERE period=?2
      ORDER BY score DESC,kings DESC,skipped,finished_ms,player_id LIMIT 20),
    ranked AS (SELECT *,RANK() OVER (ORDER BY score DESC,kings DESC,skipped) AS place FROM leaders),
    listed AS (
      SELECT * FROM ranked
      UNION ALL
      SELECT m.*,1+(SELECT count(*) FROM leaderboard_bests b WHERE b.period=?2
        AND (b.score,b.kings,-b.skipped)>(m.score,m.kings,-m.skipped))
      FROM leaderboard_bests m WHERE m.period=?2 AND m.player_id=(SELECT id FROM viewer)
      AND NOT EXISTS (SELECT 1 FROM leaders WHERE player_id=m.player_id)
    )
    SELECT n.name,l.score,l.kings,l.perfect,l.skipped,l.place AS rank,
      l.player_id IS (SELECT id FROM viewer) AS mine
    FROM listed l JOIN leaderboard_names n ON n.player_id=l.player_id
    ORDER BY l.place,l.finished_ms,l.player_id`,
    )
    .bind(owner, period)
}

type Row = Omit<Place, 'mine'> & { mine: number }
function places(rows: Row[]): Place[] {
  return rows.map((row) => ({ ...row, mine: Boolean(row.mine) }))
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
    board(db, key, today),
    board(db, key, lifetime),
  ])
  if (commands.length && !snapshot[0].results.length && body.name !== null) return reject(409)
  const [profile, daily, all] = snapshot.slice(-3)
  return Response.json({
    name: profile.results[0]?.name ?? null,
    today: places(daily.results),
    all: places(all.results),
  } satisfies Standings)
}
