import test from 'node:test'
import assert from 'node:assert/strict'
import { setup } from './setup.mjs'
import { replayVersion as version } from '../scripts/version.ts'
import { dailyLeaderboard } from '../worker/leaderboard.ts'
import { dailyStatus, startDaily } from '../worker/daily.ts'
import { recordedGame } from '../src/recorded.ts'
import { winningLines } from '../src/rules.ts'
import { opening } from '../tests/draw-fixtures.ts'

const site = 'https://blitz.fortemate.com'
async function fixture(t) {
  const { db, mf } = await setup(t)
  async function post(path, body, token, origin = site) {
    const res = await mf.dispatchFetch(site + '/api/' + path, {
      method: 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: JSON.stringify(body),
    })
    if (origin === site) assert.equal(res.headers.get('Cache-Control'), 'no-store')
    return res
  }
  async function status(token) {
    const response = await post('daily/status', {}, token)
    assert.equal(response.status, 200)
    const result = await response.json()
    assert.equal(result.seed, undefined)
    return result
  }
  function claim({ day, token }, requestId = crypto.randomUUID()) {
    return post('daily/start', { day, version, requestId }, token)
  }
  async function age(id, ms = 61000) {
    await db
      .prepare('UPDATE daily_attempts SET started_ms=? WHERE id=?')
      .bind(Date.now() - ms, id)
      .run()
  }
  return { db, post, status, claim, age }
}

test('the first starts pin one roll sequence without revealing it on preview', async (t) => {
  const { db, post, status, claim } = await fixture(t)
  const a = await status()
  const b = await status()
  assert.equal(a.state, 'ready')
  assert.equal(a.version, version)
  assert.equal(await db.prepare('SELECT count(*) n FROM daily_challenges').first('n'), 0)
  assert.equal((await post('daily/status', {}, a.token, 'https://fortemate.github.io')).status, 403)
  const responses = await Promise.all([claim(a), claim(b)])
  assert.deepEqual(
    responses.map((r) => r.status),
    [201, 201],
  )
  const [x, y] = await Promise.all(responses.map((r) => r.json()))
  assert.notEqual(x.id, y.id)
  assert.equal(x.day, a.day)
  assert.equal(x.version, version)
  assert.equal(x.seed, y.seed)
  assert.equal(x.elapsed, 0)
  assert.deepEqual(await status(a.token), { day: a.day, version, state: 'started' })
  assert.equal(await db.prepare('SELECT count(*) n FROM daily_challenges').first('n'), 1)
})

test('two tabs compete for one attempt and a network retry cannot restart its clock', async (t) => {
  const { db, claim, age, status, post } = await fixture(t)
  const user = await status()
  const ids = [crypto.randomUUID(), crypto.randomUUID()]
  const responses = await Promise.all(ids.map((id) => claim(user, id)))
  assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409])
  const i = responses.findIndex((r) => r.status === 201)
  const first = await responses[i].json()
  await age(first.id, 10000)
  const retry = await claim(user, ids[i])
  assert.equal(retry.status, 200)
  const restored = await retry.json()
  assert.ok(restored.elapsed >= 10000)
  assert.deepEqual({ ...restored, elapsed: 0 }, first)
  await age(first.id, 700000)
  assert.equal((await claim(user, ids[i])).status, 410)
  assert.equal((await post('daily/finish', { id: first.id, events: [] }, user.token)).status, 410)
  await post('sessions', { version }, user.token)
  assert.equal((await status(user.token)).state, 'expired')
  assert.equal((await claim(user)).status, 409)
  assert.equal(await db.prepare('SELECT count(*) n FROM daily_attempts').first('n'), 1)
})

test('stale dates, versions, bad credentials and extra inputs never spend an attempt', async (t) => {
  const { db, post, status, claim } = await fixture(t)
  const user = await status()
  const body = { day: user.day, version, requestId: crypto.randomUUID() }
  const start = (patch, token = user.token) => post('daily/start', { ...body, ...patch }, token)
  assert.equal((await start({}, null)).status, 401)
  assert.equal((await start({}, crypto.randomUUID())).status, 401)
  assert.equal((await start({ seed: 0 })).status, 400)
  assert.equal((await start({ requestId: 'bad' })).status, 400)
  assert.equal((await start({ day: '2001-01-01' })).status, 409)
  assert.equal((await start({ version: 'old' })).status, 409)
  assert.equal(await db.prepare('SELECT count(*) n FROM daily_challenges').first('n'), 0)
  await db
    .prepare("INSERT INTO daily_challenges(day,version,seed) VALUES (?,'prior',0)")
    .bind(user.day)
    .run()
  assert.equal((await claim(user)).status, 409)
  assert.equal((await status(user.token)).state, 'unavailable')
  assert.equal(await db.prepare('SELECT count(*) n FROM daily_attempts').first('n'), 0)
})

test('a new replay version blocks unfinished attempts but keeps finished receipts readable', async (t) => {
  const { db, post, age } = await fixture(t)
  const now = Date.UTC(2026, 11, 19, 12)
  const { day, token } = await (await dailyStatus(db, null, now, version)).json()
  const body = { day, version, requestId: crypto.randomUUID() }
  const { id } = await (await startDaily(db, token, body, now, version)).json()
  const preview = async (v) => (await dailyStatus(db, token, now + 1000, v)).json()
  assert.equal((await preview(version)).state, 'started')
  assert.equal((await startDaily(db, token, { ...body, version: 'next' }, now, 'next')).status, 409)
  assert.deepEqual(await preview('next'), { day, version, state: 'unavailable' })

  // The original Worker can still finish the run during a rolling deployment.
  await age(id)
  const finish = await post('daily/finish', { id, events: [] }, token)
  assert.equal(finish.status, 200)
  const receipt = await finish.json()
  assert.deepEqual(await preview('next'), { day, version, id, state: 'finished', ...receipt })
})

test('Daily cleanup skips protected profiles before counting its 50 deletions', async (t) => {
  const { db, status } = await fixture(t)
  await db.batch([
    db.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<105)
      INSERT INTO players(id,credential_hash,expires_at) SELECT 'p'||i,'hash'||i,i FROM n`),
    db.prepare(`INSERT INTO verified_runs(id,player_id,version,seed,started_ms)
      SELECT 'run'||id,id,'v1',1,1 FROM players WHERE expires_at<=50`),
  ])
  const remaining = () =>
    db
      .prepare(
        `SELECT count(*) AS expired, sum(expires_at>50) AS eligible
      FROM players WHERE expires_at<=105`,
      )
      .first()
  await status()
  assert.deepEqual(await remaining(), { expired: 55, eligible: 5 })
  await status()
  assert.deepEqual(await remaining(), { expired: 50, eligible: 0 })
  assert.equal(await db.prepare('SELECT count(*) n FROM verified_runs').first('n'), 50)
})

test('daily replay verifies the journal and keeps the receipt out of regular standings and sharing', async (t) => {
  const { db, post, status, claim, age } = await fixture(t)
  const regular = await (await post('sessions', { version })).json()
  const { token } = regular
  const user = await status(token)
  assert.equal(user.token, undefined)
  await db
    .prepare('INSERT INTO daily_challenges(day,version,seed) VALUES (?,?,?)')
    .bind(user.day, version, opening.seed)
    .run()
  const daily = await (await claim({ ...user, token })).json()
  const { id } = daily
  const { game, actions } = recordedGame(0, daily.seed)
  for (const move of opening.miss) game.play(move, 100)
  assert.equal(game.missed, 1)
  for (let i = 1; i <= 35; i++)
    for (const move of winningLines(game.turn.dfen)[0]) game.play(move, 1000 * i)
  const { score, kings, perfect, skipped, missed } = game
  assert.equal(kings, 35)
  const finish = (events, key = token) => post('daily/finish', { id, events }, key)
  assert.equal((await finish(actions)).status, 425)
  await age(id)
  assert.equal((await finish(actions, (await status()).token)).status, 404)
  assert.equal((await finish([[1, 'skip']])).status, 422)
  assert.equal((await finish([[60000, opening.capture]])).status, 422)
  assert.equal((await post('daily/finish', { id, events: actions, score }, token)).status, 400)
  const expected = { score, kings, perfect, skipped, missed }
  assert.deepEqual(await (await finish(actions)).json(), expected)
  await age(id, 80000)
  assert.deepEqual(await (await finish(actions)).json(), expected)
  assert.equal((await finish([])).status, 409)
  assert.deepEqual(await status(token), {
    ...expected,
    id,
    state: 'finished',
    version,
    day: user.day,
  })
  assert.equal((await claim({ ...user, token })).status, 409)
  assert.equal((await post('sessions/finish', { id, events: actions }, token)).status, 404)
  assert.equal((await post('daily/finish', { id: regular.id, events: [] }, token)).status, 404)
  assert.equal((await post('sessions/share', { id }, token)).status, 404)
  assert.equal((await post('leaderboard/post', { id, name: 'Daily' }, token)).status, 409)
  assert.equal(await db.prepare('SELECT count(*) n FROM leaderboard_bests').first('n'), 0)
  assert.equal(
    await db.prepare('SELECT count(*) n FROM players WHERE expires_at IS NULL').first('n'),
    1,
  )
})

test('a late December start stays on its original UTC day, including after midnight', async (t) => {
  const { db } = await fixture(t)
  const now = Date.UTC(2026, 11, 31, 23, 59, 45)
  const info = async (key, time) => (await dailyStatus(db, key, time, version)).json()
  const { day, token } = await info(null, now)
  const start = (day, time) =>
    startDaily(db, token, { version, day, requestId: crypto.randomUUID() }, time, version)
  assert.equal(day, '2026-12-31')
  assert.equal((await start(day, now)).status, 201)
  const next = await info(token, now + 60000)
  assert.equal(next.state, 'ready')
  assert.equal(next.day, '2027-01-01')
  assert.equal((await start(day, now + 60000)).status, 409)
  assert.equal((await start(next.day, now + 60000)).status, 201)
  assert.equal(await db.prepare('SELECT count(*) n FROM daily_attempts').first('n'), 2)
})

test('finishing after the day rolls over uses the stored day, even for zero points', async (t) => {
  const { db, post, status, age } = await fixture(t)
  const { token } = await status()
  const yesterday = Date.now() - 86400000
  const day = new Date(yesterday).toISOString().slice(0, 10)
  const claim = await startDaily(
    db,
    token,
    { version, day, requestId: crypto.randomUUID() },
    yesterday,
    version,
  )
  const { id } = await claim.json()
  // Move only the elapsed-time window; keep yesterday's immutable challenge.
  await age(id)
  const res = await post('daily/finish', { id, events: [] }, token)
  assert.equal(res.status, 200)
  assert.equal((await res.json()).score, 0)
  assert.equal((await status(token)).state, 'ready')
  const old = await (await dailyStatus(db, token, yesterday + 60000, version)).json()
  assert.equal(old.state, 'finished')
  assert.equal(old.score, 0)
  assert.equal(old.day, day)
})

test('racing distinct journals save a single receipt and cleanup retains the completed attempt', async (t) => {
  const { db, post, status, claim, age } = await fixture(t)
  const user = await status()
  const { id, seed } = await (await claim(user)).json()
  const { game } = recordedGame(0, seed)
  const win = winningLines(game.turn.dfen)[0].map((move) => [120, move])
  await age(id)
  const results = await Promise.all(
    [[], win].map((events) => post('daily/finish', { id, events }, user.token)),
  )
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409])
  const winner = results.findIndex((r) => r.status === 200)
  assert.equal((await status(user.token)).kings, winner)
  const abandoned = await status()
  const other = await (await claim(abandoned)).json()
  await age(other.id, 87000000)
  await age(id, 87000000)
  await status()
  assert.equal(await db.prepare('SELECT count(*) n FROM daily_attempts').first('n'), 1)
  assert.equal((await status(user.token)).state, 'finished')
})

test('Daily publication is explicit, private to the owner until posted and isolated from Play', async (t) => {
  const { db, post, status, claim, age } = await fixture(t)
  const { day, token } = await status()
  const rival = await status()
  await db
    .prepare('INSERT INTO daily_challenges VALUES (?,?,?)')
    .bind(day, version, opening.seed)
    .run()
  const { id } = await (await claim({ day, token })).json()
  const board = async (key) => (await post('leaderboard/daily', {}, key)).json()
  const publish = (key, patch = {}) =>
    post('daily/post', { day, id, name: 'Test 1', ...patch }, key)
  const pages = 'https://fortemate.github.io'
  const empty = { day, name: null, rows: [] }
  assert.equal((await publish()).status, 401)
  assert.equal((await publish(token)).status, 409)
  assert.deepEqual(await board(token), empty)
  await age(id)
  const finish = await post('daily/finish', { id, events: [[120, opening.capture]] }, token)
  assert.equal(finish.status, 200)
  assert.deepEqual(await board(token), { ...empty, pending: { id, score: 3 } })
  assert.deepEqual(await board(rival.token), empty)
  assert.deepEqual(await board(), empty)
  assert.deepEqual(await (await post('leaderboard/daily', {}, token, pages)).json(), empty)
  assert.equal((await post('daily/post', { day, id, name: 'Test' }, token, pages)).status, 403)
  assert.equal((await publish(rival.token)).status, 409)
  assert.equal((await publish(token, { score: 999 })).status, 400)
  assert.equal((await publish(token, { day: null })).status, 400)
  assert.equal((await publish(token, { name: '<invalid>' })).status, 400)
  assert.equal((await post('leaderboard/daily', { score: 3 })).status, 400)
  assert.equal((await post('leaderboard/post', { id, name: 'Test' }, token)).status, 409)
  const row = { name: 'Test 1', rank: 1, score: 3, kings: 1, perfect: 1, skipped: 0, mine: false }
  const published = { day, name: 'Test 1', rows: [{ ...row, mine: true, total: 1 }] }
  for (let i = 0; i < 2; i++) assert.deepEqual(await (await publish(token)).json(), published)
  assert.deepEqual(await board(), { ...empty, rows: [row] })
  assert.deepEqual(await (await post('leaderboard', {}, token)).json(), {
    name: 'Test 1',
    today: [],
    all: [],
  })
  const other = await (await claim(rival)).json()
  await age(other.id)
  await post('daily/finish', { id: other.id, events: [[211, opening.capture]] }, rival.token)
  assert.equal((await publish(rival.token, { id: other.id, name: 'test 1' })).status, 409)
  assert.equal((await publish(rival.token, { id: other.id, name: 'Rival' })).status, 200)
  assert.deepEqual(
    (await board(token)).rows.map((r) => r.rank),
    [1, 1],
  )
  await post('leaderboard/profile', { name: 'Renamed' }, token)
  const me = (await board(token)).rows.find((r) => r.mine)
  assert.equal(me.name, 'Renamed')
  assert.equal(me.total, 2)
  await post('leaderboard/profile', { name: null }, token)
  assert.deepEqual(
    (await board()).rows.map((r) => r.name),
    ['Rival'],
  )
  assert.deepEqual((await board(token)).pending, { id, score: 3 })
  assert.equal((await board(rival.token)).rows[0].total, 1)
  await post('leaderboard/profile', { name: null }, rival.token)
  assert.equal(await db.prepare('SELECT count(*) n FROM score_distribution').first('n'), 0)
})

test('Daily honors the UTC start date across midnight and prunes old Daily scores only', async (t) => {
  const { db, post, status, age } = await fixture(t)
  const { token } = await status()
  const day = '2026-12-31'
  const next = '2027-01-01'
  const before = Date.parse(day + 'T23:59:50Z')
  const after = before + 60000
  const auth = 'Bearer ' + token
  const publish = (id, date, now = after) =>
    dailyLeaderboard(db, '/api/daily/post', auth, { id, day: date, name: 'Night' }, now)
  const list = async (body) =>
    (await dailyLeaderboard(db, '/api/leaderboard/daily', auth, body, after)).json()
  async function run(day, now, events) {
    await db
      .prepare('INSERT INTO daily_challenges VALUES (?,?,?)')
      .bind(day, version, opening.seed)
      .run()
    const { id } = await (
      await startDaily(db, token, { version, day, requestId: crypto.randomUUID() }, now, version)
    ).json()
    await age(id)
    assert.equal((await post('daily/finish', { id, events }, token)).status, 200)
    return id
  }
  const id = await run(day, before, [[10, opening.capture]])
  assert.equal((await publish(id, next)).status, 409)
  assert.equal((await list({})).name, null)
  assert.equal((await publish(id, day)).status, 200)
  assert.equal((await list({ day })).rows[0].score, 3)
  assert.deepEqual(await list({}), { day: next, name: 'Night', rows: [] })
  const zero = await run(next, after, [])
  assert.equal((await publish(zero, next)).status, 409)
  assert.equal((await list({})).pending, undefined)
  await db
    .prepare('INSERT INTO leaderboard_bests SELECT 0, player_id,6,2,2,0,1 FROM leaderboard_names')
    .run()
  const later = after + 86400000
  const closed = await publish(id, day, later)
  assert.equal(closed.status, 400)
  assert.deepEqual(await closed.json(), { error: 'daily_closed' })
  const last = await run('2027-01-02', later, [[10, opening.capture]])
  assert.equal((await publish(last, '2027-01-02', later)).status, 200)
  assert.deepEqual(
    await db.prepare('SELECT period,score,players FROM score_distribution ORDER BY period').raw(),
    [
      [-Math.floor(later / 86400000), 3, 1],
      [0, 6, 1],
    ],
  )
})

test('Daily ranks by points alone and includes the viewer across a tie at the cutoff', async (t) => {
  const { db, post, status, claim, age } = await fixture(t)
  const { day, token } = await status()
  const period = -Date.parse(day) / 86400000
  await db
    .prepare('INSERT INTO daily_challenges VALUES (?,?,?)')
    .bind(day, version, opening.seed)
    .run()
  const { id } = await (await claim({ day, token })).json()
  await age(id)
  await post('daily/finish', { id, events: [[120, opening.capture]] }, token)
  await db.batch([
    db.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<20)
      INSERT INTO players(id,credential_hash) SELECT 'p'||i,'key'||i FROM n`),
    db.prepare(
      "INSERT INTO leaderboard_names SELECT id,id,id FROM players WHERE credential_hash LIKE 'key%'",
    ),
    db
      .prepare(
        `INSERT INTO leaderboard_bests
      SELECT ?,player_id,CASE WHEN player_id='p20' THEN 3 ELSE 6 END,3,0,0,1 FROM leaderboard_names`,
      )
      .bind(period),
  ])
  const { rows } = await (await post('daily/post', { day, id, name: 'Me' }, token)).json()
  assert.equal(rows.length, 21)
  assert.equal(rows[19].rank, 20)
  assert.equal(rows[20].rank, 20)
  assert.equal(rows[20].mine, true)
  assert.equal(rows[20].total, 21)
  assert.equal((await (await post('leaderboard/daily', {})).json()).rows.length, 20)
})
