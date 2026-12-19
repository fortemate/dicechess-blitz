import test from 'node:test'
import assert from 'node:assert/strict'
import { topShare } from '../src/standings.ts'

const best = { rank: 1, score: 3, kings: 1, perfect: 1, skipped: 0, name: 'Ace', mine: true }

test('top share starts at ten players and stays hidden without a board total', () => {
  assert.equal(topShare(best), '')
  assert.equal(topShare({ ...best, total: 1 }), '')
  assert.equal(topShare({ ...best, total: 9 }), '')
  assert.equal(topShare({ ...best, total: 10 }), 'Top 10%')
})

test('top share rounds up conservatively', () => {
  assert.equal(topShare({ ...best, total: 10000 }), 'Top 0.1%')
  assert.equal(topShare({ ...best, rank: 378, total: 12450 }), 'Top 3.1%')
  assert.equal(topShare({ ...best, rank: 100, total: 100 }), 'Top 100%')
})
