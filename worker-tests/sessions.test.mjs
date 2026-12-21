import test from 'node:test'
import assert from 'node:assert/strict'
import { setup } from './setup.mjs'
import { replayVersion as version } from '../scripts/version.ts'
import { recordedGame } from '../src/recorded.ts'
import { winningLines } from '../src/rules.ts'
import { opening } from '../tests/draw-fixtures.ts'

const site = 'https://blitz.fortemate.com'
const mirror = 'https://fortemate.github.io'
async function sessions(t) {
  const { mf, db } = await setup(t)
  const post = (path, body, token, origin = site) =>
    mf.dispatchFetch(site + '/api/sessions' + path, {
      method: 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: JSON.stringify(body),
    })
  async function begin(key) {
    const res = await post('', { version }, key, mirror)
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), mirror)
    assert.equal(res.headers.get('Cache-Control'), 'no-store')
    assert.equal(res.status, 201)
    return res.json()
  }
  async function age(id, ms = 61000) {
    await db
      .prepare('UPDATE verified_runs SET started_ms=? WHERE id=?')
      .bind(Date.now() - ms, id)
      .run()
  }
  const finish = ({ id, token }, events) => post('/finish', { id, events }, token)
  const publish = ({ id, token }) => post('/share', { id }, token)
  return { mf, db, post, begin, age, finish, publish }
}

test('replays a browser journal, retains the profile and shares only by explicit request', async (t) => {
  const { mf, db, begin, age, finish, publish } = await sessions(t)
  const run = await begin()
  assert.equal(run.version, version)
  assert.match(run.alias, /^Rook-[a-f0-9]{8}$/)
  const next = await begin(run.token)
  assert.equal(next.alias, run.alias)
  assert.notEqual(next.id, run.id)
  assert.equal(next.token, undefined)
  const player = await db.prepare('SELECT * FROM players').first()
  assert.equal(player.credential_hash.length, 64)
  assert.ok(!JSON.stringify(player).includes(run.token))
  const { game, actions } = recordedGame(0, run.seed)
  for (let i = 1; i <= 38; i++) {
    const line = winningLines(game.turn.dfen)[0]
    for (const move of line) game.play(move, i * 1000)
  }
  const { score, kings, perfect, skipped, missed } = game
  assert.equal(kings, 38)
  await age(run.id)
  const response = await finish(run, actions)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { score, kings, perfect, skipped, missed })
  const row = await db.prepare('SELECT * FROM verified_runs WHERE id=?').bind(run.id).first()
  assert.equal(row.link, null)
  assert.equal(row.journal_hash.length, 64)
  assert.equal((await mf.dispatchFetch(site + '/r/' + run.id)).status, 404)
  const link = await (await publish(run)).json()
  assert.notEqual(link.id, run.id)
  assert.deepEqual(await (await publish(run)).json(), link)
  const url = site + '/r/' + link.id
  const html = await (await mf.dispatchFetch(url)).text()
  assert.match(html, /Moves and score verified/)
  assert.doesNotMatch(html, /skipped/)
  assert.match(html, /Missed<\/dt><dd>0</)
  assert.match(html, /Accuracy<\/dt><dd>100%</)
  assert.ok(html.includes(score + ' points'))
  for (const secret of [run.token, run.id, run.alias, player.id, player.credential_hash])
    assert.ok(!html.includes(secret))
  await db
    .prepare("UPDATE verified_runs SET linked_at=unixepoch('now','-30 days') WHERE id=?")
    .bind(run.id)
    .run()
  assert.equal((await mf.dispatchFetch(url)).status, 404)
})

test('the verified card and retry use the misses replayed by the server', async (t) => {
  const { mf, db, begin, age, finish, publish } = await sessions(t)
  const run = await begin()
  await db.prepare('UPDATE verified_runs SET seed=? WHERE id=?').bind(opening.seed, run.id).run()
  await age(run.id)
  const events = [...opening.miss, opening.nextCapture].map((move, i) => [i * 100, move])
  const result = { score: 3, kings: 1, perfect: 1, skipped: 0, missed: 1 }
  for (let i = 0; i < 2; i++) assert.deepEqual(await (await finish(run, events)).json(), result)
  const { id } = await (await publish(run)).json()
  const html = await (await mf.dispatchFetch(site + '/r/' + id)).text()
  assert.match(html, /Missed<\/dt><dd>1</)
  assert.match(html, /Accuracy<\/dt><dd>50%</)
  assert.match(html, /Efficiency<\/dt><dd>100%</)
})

test('rejects early, late, stale, forged and cross-profile requests', async (t) => {
  const { post, begin, age, finish, publish, db } = await sessions(t)
  assert.equal((await post('', { version: 'old' })).status, 409)
  assert.equal((await post('', { version }, crypto.randomUUID())).status, 401)
  assert.equal((await post('', { version }, null, 'https://example.com')).status, 403)
  const run = await begin()
  const other = await begin()
  const stolen = { id: run.id, token: other.token }
  assert.equal((await finish(run, [])).status, 425)
  assert.equal((await publish(run)).status, 404)
  await age(run.id, 70000)
  assert.equal((await finish(run, [])).status, 410)
  await age(run.id)
  assert.equal((await finish(stolen, [])).status, 404)
  assert.equal((await finish({ id: run.id }, [])).status, 401)
  assert.equal(
    (await post('/finish', { id: run.id, events: [], score: 99 }, run.token)).status,
    400,
  )
  for (const log of [
    [[1, 'a1a1']],
    [[1, 'skip']],
    [[1, 'reset']],
    [[60000, 'reset']],
    [
      [3, 'reset'],
      [2, 'reset'],
    ],
  ]) {
    assert.equal((await finish(run, log)).status, 422)
  }
  assert.equal((await finish(run, Array(5000).fill([0, 'reset']))).status, 413)
  assert.equal((await finish(run, [])).status, 200)
  assert.equal((await publish(stolen)).status, 404)
  await age(other.id)
  await db.prepare("UPDATE verified_runs SET version='old' WHERE id=?").bind(other.id).run()
  assert.equal((await finish(other, [])).status, 409)
})

test('two competing submissions produce a single immutable score and retries return it', async (t) => {
  const { begin, finish, age, db } = await sessions(t)
  const run = await begin()
  await age(run.id)
  const { game, actions } = recordedGame(0, run.seed)
  for (const move of winningLines(game.turn.dfen)[0]) game.play(move, 100)
  const logs = [[], actions]
  const responses = await Promise.all(logs.map((log) => finish(run, log)))
  const winner = responses.findIndex((r) => r.status === 200)
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409])
  const score = await responses[winner].json()
  assert.equal(score.kings, winner)
  assert.equal(score.skipped, 0)
  await age(run.id, 80000)
  const retry = await finish(run, logs[winner])
  assert.deepEqual(await retry.json(), score)
  assert.equal(
    (
      await db
        .prepare('SELECT count(*) AS n FROM verified_runs WHERE finished_ms IS NOT NULL')
        .first()
    ).n,
    1,
  )
})

test('preflight permits bearer auth only for game origins, start requests are rate limited', async (t) => {
  const { post, mf } = await sessions(t)
  const response = await mf.dispatchFetch(site + '/api/sessions/finish', {
    method: 'OPTIONS',
    headers: { Origin: mirror },
  })
  assert.equal(response.status, 204)
  assert.match(response.headers.get('Access-Control-Allow-Headers'), /Authorization/)
  for (let i = 0; i < 20; i++) assert.equal((await post('', { version: 'stale' })).status, 409)
  assert.equal((await post('', { version })).status, 429)
})

test('expired empty profiles and abandoned sessions are pruned without removing saved scores', async (t) => {
  const { db, begin, age, finish } = await sessions(t)
  const saved = await begin()
  const abandoned = await begin()
  await age(saved.id)
  await finish(saved, [])
  await age(abandoned.id, 700000)
  await db.prepare('UPDATE players SET expires_at=1 WHERE expires_at IS NOT NULL').run()
  const next = await begin(saved.token)
  assert.equal(next.alias, saved.alias)
  assert.equal(await db.prepare('SELECT count(*) AS n FROM players').first('n'), 1)
  assert.equal(await db.prepare('SELECT count(*) AS n FROM verified_runs').first('n'), 2)
})
