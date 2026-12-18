import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from '../scripts/analyze.ts'
import { difficulty } from '../scripts/difficulty.ts'

test('a direct capture ends the turn even when dice remain', () => {
  assert.deepEqual(analyze('k7/8/8/8/8/8/8/R1K5 w - - 0 1 RBP'), {
    pieces: 3,
    shortest: 1,
    wins: 1,
    firstMoves: 8,
    winningStarts: 1,
    optimalStarts: 1,
    deadEnds: 7,
    hasPromotion: false,
  })
})

test('distinct first moves and winning lines measure different things', () => {
  const a = analyze('8/3k1p2/6b1/2p4P/8/7R/8/1K6 w - - 0 1 RRP')
  assert.equal(a.firstMoves, 12)
  assert.equal(a.wins, 5)
  assert.equal(a.winningStarts, 3)
  assert.equal(a.optimalStarts, 1)
  assert.equal(difficulty(a), 'narrow')
  const b = analyze('4k3/8/8/8/N7/8/8/R1K5 w - - 0 1 RNR')
  assert.equal(b.optimalStarts, 4)
  assert.equal(difficulty(b), 'triple')
})

test('reject unsolvable puzzles and promotions even on losing branches', () => {
  const lost = analyze('4k3/8/8/8/N7/8/8/R1K5 w - - 0 1 RNP')
  assert.equal(lost.shortest, 0)
  assert.equal(lost.wins, 0)
  assert.equal(lost.optimalStarts, 0)
  assert.throws(() => difficulty(lost))
  const promotion = analyze('7k/P7/8/8/8/8/8/K7 w - - 0 1 PNN')
  assert.equal(promotion.hasPromotion, true)
  assert.throws(() => difficulty(promotion))
})
