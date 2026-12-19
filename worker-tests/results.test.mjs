import test from 'node:test'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { setup as boot, applyMissed } from './setup.mjs'

const site = 'https://blitz.fortemate.com'
const mirror = 'https://fortemate.github.io'
const data = { score: 41, kings: 14, perfect: 13, skipped: 2 }

async function setup(t) {
  const { mf, db } = await boot(t)
  function post(payload, origin = site, method = 'POST') {
    return mf.dispatchFetch(site + '/api/results', {
      method,
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: method === 'POST' ? JSON.stringify(payload) : undefined,
    })
  }
  return { mf, db, post }
}

test('both hosts can publish a minimal anonymous card and expired links are unavailable', async (t) => {
  const { mf, db, post } = await setup(t)
  const preflight = await post(null, mirror, 'OPTIONS')
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), mirror)
  const r = await post(data, mirror)
  assert.equal(r.status, 201)
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), mirror)
  const { id } = await r.json()
  assert.match(id, /^[a-f0-9-]{36}$/)
  const page = await mf.dispatchFetch(site + '/r/' + id)
  assert.equal(page.status, 200)
  const html = await page.text()
  assert.match(html, /41 points/)
  assert.match(html, /2 skipped/)
  assert.doesNotMatch(html, /Missed|Accuracy/)
  assert.match(html, /14 kings · 13 perfect · 98% efficiency/)
  assert.match(html, /Unverified/)
  const game = await readFile('dist/index.html', 'utf8')
  const styles = /href="\.(\/assets\/index-[\w-]+\.css)"/.exec(game)
  assert.ok(styles)
  assert.ok(html.includes('href="' + styles[1] + '"'))
  assert.ok((await readFile('dist' + styles[1])).length > 0)
  const row = await db.prepare('SELECT * FROM shared_results').first()
  assert.deepEqual(row, { ...data, missed: null, id, created_at: row.created_at })
  await db.prepare("UPDATE shared_results SET created_at=unixepoch('now','-30 days')").run()
  assert.equal((await mf.dispatchFetch(site + '/r/' + id)).status, 404)
  assert.equal((await post({ score: 93, kings: 31, perfect: 31, skipped: 1 })).status, 201)
  assert.equal((await db.prepare('SELECT count(*) AS total FROM shared_results').first()).total, 1)
})

test('migration preserves existing cards without inventing their accuracy', async (t) => {
  const { mf, db } = await boot(t, { beforeMissed: true })
  const id = crypto.randomUUID()
  const link = crypto.randomUUID()
  await db.batch([
    db
      .prepare(
        'INSERT INTO shared_results(id, score, kings, perfect, skipped) VALUES (?, 6, 2, 2, 0)',
      )
      .bind(id),
    db.prepare("INSERT INTO players(id,credential_hash) VALUES ('old','hash')"),
    db
      .prepare(
        "INSERT INTO verified_runs(id, player_id, version, seed, started_ms, finished_ms, journal_hash, score, kings, perfect, skipped, link, linked_at) VALUES ('run', 'old', 'old', 0, 0, 60000, 'digest', 6, 2, 2, 0, ?, unixepoch())",
      )
      .bind(link),
  ])
  await applyMissed(db)
  for (const key of [id, link]) {
    const response = await mf.dispatchFetch(site + '/r/' + key)
    assert.equal(response.status, 200)
    const html = await response.text()
    assert.match(html, /6 points/)
    assert.doesNotMatch(html, /Missed|Accuracy|accuracy/)
  }
})

test('a shared local score includes misses and rounded accuracy', async (t) => {
  const { mf, post } = await setup(t)
  const { id } = await (await post({ ...data, skipped: 0, missed: 1 })).json()
  const html = await (await mf.dispatchFetch(site + '/r/' + id)).text()
  assert.match(html, /Missed<\/dt><dd>1</)
  assert.match(html, /Accuracy<\/dt><dd>93%</)
  assert.match(html, /93% accuracy/)
})

test('rejects invalid scores, extra properties and foreign origins, with no public listing', async (t) => {
  const { mf, db, post } = await setup(t)
  for (const payload of [
    null,
    {},
    [],
    { ...data, name: 'Guest' },
    { ...data, kings: -1 },
    { ...data, score: 40.5 },
    { ...data, score: 42 },
    { ...data, score: 39 },
    { ...data, perfect: 22 },
    { ...data, skipped: -1 },
    { ...data, skipped: 0, missed: -1 },
    { ...data, skipped: 0, missed: 0.1 },
    { ...data, skipped: 0, missed: null },
    { ...data, skipped: 0, missed: 1000000 },
    { ...data, missed: 1 },
  ]) {
    assert.equal((await post(payload)).status, 400)
  }
  assert.equal((await post('x'.repeat(600))).status, 413)
  assert.equal((await post(data, 'https://example.org')).status, 403)
  assert.equal((await post(null, site, 'GET')).status, 405)
  assert.equal((await mf.dispatchFetch(site + '/r/')).status, 404)
  assert.equal(await db.prepare('SELECT * FROM shared_results').first(), null)
})

test('limit repeated link creation and keep existing links readable', async (t) => {
  const { mf, post } = await setup(t)
  const { id } = await (await post(data)).json()
  for (let i = 1; i < 20; i++) assert.equal((await post(data)).status, 201)
  assert.equal((await post(data)).status, 429)
  assert.equal((await mf.dispatchFetch(site + '/r/' + id)).status, 200)
})
