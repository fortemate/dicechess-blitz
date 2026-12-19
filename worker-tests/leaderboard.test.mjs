import test from 'node:test'
import assert from 'node:assert/strict'
import { setup, applyDistribution } from './setup.mjs'
import { dailyLeaderboard, leaderboard } from '../worker/leaderboard.ts'
import { replayVersion as version } from '../scripts/version.ts'
import { recordedGame } from '../src/recorded.ts'
import { winningLines } from '../src/rules.ts'

const site = 'https://blitz.fortemate.com'
async function fixture(t) {
  const { mf, db } = await setup(t)
  async function api(path, body, token) {
    const res = await mf.dispatchFetch(site + '/api/' + path, {
      method: 'POST',
      headers: {
        Origin: 'https://fortemate.github.io',
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: JSON.stringify(body),
    })
    assert.equal(res.headers.get('Cache-Control'), 'no-store')
    return res
  }
  async function start(token) {
    const response = await api('sessions', { version }, token)
    assert.equal(response.status, 201)
    const run = await response.json()
    return { ...run, token: token ?? run.token }
  }
  function post(run, name) {
    return api('leaderboard/post', { id: run.id, name }, run.token)
  }
  async function list(token) {
    const res = await api('leaderboard', {}, token)
    assert.equal(res.status, 200)
    return res.json()
  }
  return { db, api, start, post, list }
}

test('posting requires explicit consent, ownership and a positive verified result', async (t) => {
  const { db, api, start, post, list } = await fixture(t)
  const run = await start()
  const other = await start()
  assert.equal((await post(run, 'Zed')).status, 409)
  await db
    .prepare('UPDATE verified_runs SET started_ms=?')
    .bind(Date.now() - 61000)
    .run()
  const { game } = recordedGame(0, run.seed)
  const line = winningLines(game.turn.dfen).find((m) => m.length === 1)
  const finish = (r, events) => api('sessions/finish', { id: r.id, events }, r.token)
  assert.equal((await finish(run, [[100, line[0]]])).status, 200)
  assert.equal((await finish(other, [])).status, 200)
  assert.equal((await post(other, 'Zed')).status, 409)
  assert.equal((await post({ ...run, token: other.token }, 'Zed')).status, 409)
  assert.equal((await post({ id: run.id }, 'Zed')).status, 401)
  assert.equal(
    (await api('leaderboard/post', { id: run.id, name: 'Zed', score: 40 }, run.token)).status,
    400,
  )
  assert.deepEqual(await list(run.token), { today: [], all: [], name: null })
  const link = await (await api('sessions/share', { id: run.id }, run.token)).json()
  assert.deepEqual((await list()).all, [])
  assert.equal((await post({ id: link.id, token: run.token }, 'Zed')).status, 409)
  const res = await post(run, '  Айва   7 ')
  assert.equal(res.status, 200)
  const snapshot = await res.json()
  assert.equal(snapshot.name, 'Айва 7')
  const first = { rank: 1, name: 'Айва 7', score: 3, kings: 1, perfect: 1, skipped: 0, mine: true }
  assert.deepEqual(snapshot.all, [{ ...first, total: 1 }])
  assert.deepEqual(snapshot.today, [{ ...first, total: 1 }])
  assert.deepEqual((await list()).today, [{ ...first, mine: false }])
  assert.equal((await start(run.token)).alias, 'Айва 7')
  assert.deepEqual(await (await post(run, 'Айва 7')).json(), snapshot)
  assert.equal((await list(other.token)).name, null)
})

test('aliases normalize, reserve a unique name, and support rename and withdrawal', async (t) => {
  const { db, api, start, post, list } = await fixture(t)
  const a = await start()
  const b = await start()
  await complete(db, a.id, 3, 1, 1, 0)
  await complete(db, b.id, 3, 1, 1, 0)
  for (const name of ['', '   ', '<script>', 'A\u202e', '🐈', 'a'.repeat(17), {}, null]) {
    assert.equal((await post(a, name)).status, 400)
  }
  assert.equal((await post(a, 'Rīga')).status, 200)
  assert.equal((await post(b, 'ＲĪＧＡ')).status, 409)
  assert.equal((await post(b, 'Блиц')).status, 200)
  const edit = (name) => api('leaderboard/profile', { name }, a.token)
  assert.equal((await edit('блиц')).status, 409)
  assert.equal((await edit('Šahs')).status, 200)
  const saved = await list(a.token)
  assert.equal(saved.name, 'Šahs')
  assert.equal(saved.today.find((x) => x.mine).name, 'Šahs')
  assert.equal((await edit(null)).status, 200)
  const after = await list(a.token)
  assert.equal(after.name, null)
  assert.deepEqual(
    after.all.map((x) => x.name),
    ['Блиц'],
  )
  assert.deepEqual(after.today, after.all)
  assert.equal((await db.prepare('SELECT count(*) AS n FROM verified_runs').first()).n, 2)
})

async function complete(db, id, score, kings, perfect, skipped, time = Date.now()) {
  await db
    .prepare(
      `UPDATE verified_runs SET finished_ms=?,score=?,kings=?,perfect=?,skipped=?,journal_hash='checked' WHERE id=?`,
    )
    .bind(time, score, kings, perfect, skipped, id)
    .run()
}

test('each period keeps one best per profile, with UTC dates set by finish and competition ranks', async (t) => {
  const { db, start, post, list } = await fixture(t)
  const a = await start()
  const b = await start()
  const c = await start()
  const d = await start()
  await complete(db, a.id, 9, 3, 3, 0, Date.now() - 86400000)
  const yesterday = await (await post(a, 'Ace')).json()
  assert.deepEqual(yesterday.today, [])
  assert.equal(yesterday.all[0].score, 9)
  for (const [run, name, kings, skips] of [
    [a, 'Ace', 2, 0],
    [b, 'Bee', 3, 2],
    [c, 'Cat', 3, 1],
    [d, 'Dog', 3, 1],
  ]) {
    const next = await start(run.token)
    await complete(db, next.id, 6, kings, kings === 2 ? 2 : 0, skips)
    assert.equal((await post(next, name)).status, 200)
  }
  const weak = await start(b.token)
  await complete(db, weak.id, 3, 1, 1, 0)
  await post(weak, 'Bee')
  const ranks = await list(a.token)
  assert.deepEqual(
    ranks.today.map((row) => row.rank),
    [1, 1, 1, 1],
  )
  assert.equal(ranks.today.find((row) => row.mine).total, 4)
  assert.equal(ranks.today.find((row) => row.mine).kings, 2)
  assert.equal(ranks.all[0].score, 9)
  assert.deepEqual(
    ranks.all.map((row) => row.rank),
    [1, 2, 2, 2],
  )
})

test('show top twenty plus the current profile even in a tie crossing the cutoff', async (t) => {
  const { db, start, post, list } = await fixture(t)
  const me = await start()
  await complete(db, me.id, 3, 1, 1, 0)
  await post(me, 'Me')
  for (let i = 1; i <= 21; i++) {
    const id = 'p' + i
    const score = i === 21 ? 3 : 6
    await db.batch([
      db.prepare('INSERT INTO players (id,credential_hash) VALUES (?,?)').bind(id, id),
      db.prepare('INSERT INTO leaderboard_names VALUES (?,?,?)').bind(id, id, id),
      db
        .prepare('INSERT INTO leaderboard_bests VALUES (0,?,?,?,?,0,1)')
        .bind(id, score, score / 3, score / 3),
    ])
  }
  const { all } = await list(me.token)
  assert.equal(all.length, 21)
  assert.equal(all.at(-1).mine, true)
  assert.equal(all.at(-1).rank, 21)
  assert.equal(all.at(-1).total, 22)
  assert.equal((await list()).all.length, 20)
  await db.prepare("DELETE FROM leaderboard_names WHERE player_id='p1'").run()
  const tied = await list(me.token)
  assert.equal(tied.all.at(-1).rank, 20)
  assert.equal(tied.all.at(-1).total, 21)
  assert.equal(tied.all.at(-1).mine, true)
})

test('distribution backfills once and follows moves, pruning and withdrawals', async (t) => {
  const { db } = await setup(t, { legacy: true })
  await db.batch([
    db.prepare("INSERT INTO players (id,credential_hash) VALUES ('a','a'),('b','b')"),
    db.prepare("INSERT INTO leaderboard_names VALUES ('a','a','a'),('b','b','b')"),
    db.prepare(`INSERT INTO leaderboard_bests VALUES
      (0,'a',6,2,2,0,1),(0,'b',6,3,0,1,2),(1,'b',6,3,0,1,2)`),
  ])
  await applyDistribution(db)
  await applyDistribution(db)
  const counts = () => db.prepare('SELECT * FROM score_distribution ORDER BY period,score').raw()
  assert.deepEqual(await counts(), [
    [0, 6, 2],
    [1, 6, 1],
  ])
  await db.prepare("UPDATE leaderboard_bests SET score=9 WHERE player_id='a'").run()
  assert.deepEqual(await counts(), [
    [0, 6, 1],
    [0, 9, 1],
    [1, 6, 1],
  ])
  await db.prepare('DELETE FROM leaderboard_bests WHERE period=1').run()
  await db.prepare("DELETE FROM leaderboard_names WHERE player_id='a'").run()
  assert.deepEqual(await counts(), [[0, 6, 1]])
})

test('equal points keep the earliest finish and higher scores move both bests', async (t) => {
  const { db, start, post, list } = await fixture(t)
  const a = await start()
  const b = await start()
  const midnight = Math.floor(Date.now() / 86400000) * 86400000
  await complete(db, a.id, 6, 2, 2, 3, midnight + 2)
  await complete(db, b.id, 6, 3, 0, 0, midnight + 1)
  await post(a, 'Ace')
  await post(b, 'Bee')
  const later = await start(a.token)
  await complete(db, later.id, 6, 3, 0, 0, midnight + 3)
  await post(later, 'Ace')
  const tied = await list(a.token)
  assert.deepEqual(
    tied.all.map((r) => [r.name, r.rank, r.kings]),
    [
      ['Bee', 1, 3],
      ['Ace', 1, 2],
    ],
  )
  const better = await start(a.token)
  await complete(db, better.id, 9, 3, 3, 1, midnight + 4)
  await post(better, 'Ace')
  const result = await list(b.token)
  for (const rows of [result.today, result.all]) {
    assert.equal(rows[1].rank, 2)
    assert.equal(rows[1].total, 2)
  }
})

test('personal rank reads score groups even for the last player on large boards', async (t) => {
  const { db, start, post } = await fixture(t)
  const me = await start()
  await complete(db, me.id, 3, 1, 1, 0)
  await post(me, 'Me')
  const measured = {
    prepare: (sql) => db.prepare(sql),
    async batch(statements) {
      const results = await db.batch(statements)
      const reads = results.reduce((n, r) => n + r.meta.rows_read, 0)
      t.diagnostic(statements.length + ' queries read ' + reads + ' rows')
      assert.ok(reads < 250, 'lookup should scale with distinct scores')
      return results
    },
  }
  for (const size of [1000, 10000]) {
    t.diagnostic(size + ' players')
    const day = Math.floor(Date.now() / 86400000)
    await db
      .prepare(
        `WITH RECURSIVE seq(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM seq WHERE i+1<?)
        INSERT OR IGNORE INTO players(id,credential_hash) SELECT 'p'||i,'p'||i FROM seq`,
      )
      .bind(size)
      .run()
    await db
      .prepare(
        "INSERT OR IGNORE INTO leaderboard_names SELECT id,id,id FROM players WHERE id LIKE 'p%'",
      )
      .run()
    for (const period of [0, day, -day]) {
      await db
        .prepare(
          `WITH scores AS (SELECT player_id,2+CAST(substr(player_id,2) AS INTEGER)%18 AS k
          FROM leaderboard_names WHERE player_id LIKE 'p%')
        INSERT OR IGNORE INTO leaderboard_bests SELECT ?,player_id,3*k,k,k,0,1 FROM scores`,
        )
        .bind(period)
        .run()
    }
    await db
      .prepare(
        `INSERT OR IGNORE INTO leaderboard_bests
      SELECT ?,player_id,3,1,1,0,1 FROM leaderboard_names WHERE name='Me'`,
      )
      .bind(-day)
      .run()
    const daily = await dailyLeaderboard(
      measured,
      '/api/leaderboard/daily',
      'Bearer ' + me.token,
      {},
    )
    const response = await leaderboard(measured, '/api/leaderboard', 'Bearer ' + me.token, {})
    const { today, all } = await response.json()
    for (const rows of [today, all, (await daily.json()).rows]) {
      assert.equal(rows.at(-1).rank, size)
      assert.equal(rows.at(-1).total, size)
      assert.equal(rows[19].rank, 1)
    }
  }
})
