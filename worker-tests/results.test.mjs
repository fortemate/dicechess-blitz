import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Miniflare } from 'miniflare'

const site = 'https://blitz.fortemate.com'
const mirror = 'https://fortemate.github.io'
const data = { score: 41, kings: 14, perfect: 13, skipped: 2 }

async function setup(t) {
  const dir = '.cloudflare/output/v1/workers/default'
  const config = JSON.parse(await readFile(dir + '/worker.config.json', 'utf8'))
  const { mainModule, modules } = config.manifest
  config.manifest = {
    mainModule,
    modules: {
      [mainModule]: {
        ...modules[mainModule],
        contents: await readFile(dir + '/bundle/' + mainModule, 'utf8'),
      },
    },
  }
  const mf = new Miniflare({ workers: [{ config }], telemetry: { enabled: false } })
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('RESULTS')
  const schema = await readFile('migrations/0001_shared_results.sql', 'utf8')
  await db.exec(schema.replaceAll(/\s+/g, ' ').replaceAll(';', ';\n').trim())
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
  assert.match(html, /14 kings · 13 perfect · 98% efficiency/)
  assert.match(html, /Unverified/)
  assert.match(html, /href="\/assets\/index-.*\.css"/)
  const row = await db.prepare('SELECT * FROM shared_results').first()
  assert.deepEqual(row, { ...data, id, created_at: row.created_at })
  await db.prepare("UPDATE shared_results SET created_at=unixepoch('now','-30 days')").run()
  assert.equal((await mf.dispatchFetch(site + '/r/' + id)).status, 404)
  assert.equal((await post({ score: 93, kings: 31, perfect: 31, skipped: 1 })).status, 201)
  assert.equal((await db.prepare('SELECT count(*) AS total FROM shared_results').first()).total, 1)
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
