import test from 'node:test'
import assert from 'node:assert/strict'
import { topShare } from '../src/standings.ts'

test('top share rounds up conservatively and supports an older Worker', () => {
  const best = { rank: 1, score: 3, kings: 1, perfect: 1, skipped: 0, name: 'Ace', mine: true }
  assert.equal(topShare(best), '')
  assert.equal(topShare({ ...best, total: 1 }), 'Top 100%')
  assert.equal(topShare({ ...best, total: 10000 }), 'Top 0.1%')
  assert.equal(topShare({ ...best, rank: 378, total: 12450 }), 'Top 3.1%')
  assert.equal(topShare({ ...best, rank: 100, total: 100 }), 'Top 100%')
})
