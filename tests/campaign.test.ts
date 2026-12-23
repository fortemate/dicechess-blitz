import test from 'node:test'
import assert from 'node:assert/strict'
import { campaignFor, funnel } from '../src/campaign.ts'
test('only allowlisted source and campaign pairs survive', () => {
  assert.equal(campaignFor('?utm_source=reddit&utm_campaign=ChessVariants', ''), 'chessvariants')
  assert.equal(campaignFor('?utm_source=reddit&utm_campaign=private', ''), 'reddit')
  assert.equal(campaignFor('?utm_source=telegram&utm_campaign=chessvariants', ''), 'telegram')
  assert.equal(campaignFor('', 'https://old.reddit.com/r/abc'), 'reddit')
  assert.equal(campaignFor('', 'https://notreddit.com/'), undefined)
  assert.equal(campaignFor('', ''), undefined)
})
test('one funnel per page including repeat rounds', () => {
  const seen: string[] = []
  const track = funnel((stage) => seen.push(stage))
  track('visit')
  for (let i = 0; i < 3; i++) {
    track('start')
    track('start')
    track('finish')
  }
  assert.deepEqual(seen, ['visit', 'start', 'finish', 'replay'])
})
