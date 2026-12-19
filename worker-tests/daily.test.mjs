import test from 'node:test'
import assert from 'node:assert/strict'
import { setup } from './setup.mjs'
import { replayVersion as version } from '../scripts/version.ts'
import { dailyStatus, startDaily } from '../worker/daily.ts'
import { recordedGame } from '../src/recorded.ts'
import { winningLines } from '../src/rules.ts'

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
    .prepare('INSERT INTO daily_challenges(day,version,seed) VALUES (?,?,781)')
    .bind(user.day, version)
    .run()
  const daily = await (await claim({ ...user, token })).json()
  const { id } = daily
  const { game, actions } = recordedGame(0, daily.seed)
  for (const move of ['f3f4', 'b3b4', 'c2a1']) game.play(move, 100)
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
  assert.equal((await finish([[60000, 'f3f7']])).status, 422)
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
