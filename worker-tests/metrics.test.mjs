import test from 'node:test'
import assert from 'node:assert/strict'
import { setup } from './setup.mjs'

test('campaign counters aggregate and reject arbitrary dimensions', async (t) => {
  const { db, mf } = await setup(t)
  const origin = 'https://blitz.fortemate.com'
  const send = async (body) =>
    (
      await mf.dispatchFetch(origin + '/api/metrics', {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    ).status
  const visit = { campaign: 'chessvariants', event: 'visit' }
  assert.equal(await send(visit), 204)
  assert.equal(await send(visit), 204)
  assert.equal(await send({ ...visit, id: 'private' }), 400)
  assert.equal(await send({ ...visit, campaign: 'constructor' }), 400)
  assert.equal(await send({ ...visit, event: 'unknown' }), 400)
  assert.deepEqual(
    (await db.prepare('select campaign,event,total from campaign_metrics').all()).results,
    [{ ...visit, total: 2 }],
  )
})
