import assert from 'node:assert/strict'
import { test } from 'node:test'
import { singleMiss } from '../scripts/single-miss.ts'

// Both queens are one diagonal step from the opposing king.
const opening = [
  { dice: 'PQQ', moves: ['e2e4', 'd1h5', 'h5f7'] },
  { dice: 'pqq', moves: ['e7e5', 'd8h4', 'h4f2'] },
]
const whiteMiss = { dice: 'NNQ', moves: ['f7g6', 'b1a3', 'a3b1'] }
const blackMiss = { dice: 'nnq', moves: ['f2g3', 'b8a6', 'a6b8'] }
const blackWin = { dice: 'nnq', moves: ['f2e1'] }
const whiteWin = { dice: 'NQQ', moves: ['g6f7', 'f7e8'] }

test('a roll with several winning lines counts once, including after forced passes', () => {
  const passes = [
    { dice: 'BBB', moves: [] },
    { dice: 'bbb', moves: [] },
  ]
  assert.equal(singleMiss([...passes, ...opening, whiteMiss, blackWin]), 5)
  assert.equal(
    singleMiss([
      ...opening,
      { dice: 'NNN', moves: ['b1a3', 'a3b1', 'b1a3'] },
      blackMiss,
      { dice: 'NNQ', moves: ['f7e8'] },
    ]),
    4,
  )
})

test('a two-step queen capture also counts as a missed win', () => {
  const approach = { dice: 'PQQ', moves: ['e2e4', 'd1h5', 'h5g6'] }
  const retreat = { dice: 'NQQ', moves: ['g6g5', 'g5g6', 'b1a3'] }
  assert.equal(singleMiss([approach, opening[1], retreat, blackWin]), 3)
})

test('a three-step win counts even when the knight returns to its starting square', () => {
  // Na3–c4–d6–e8 wins on the second roll for White.
  const approach = { dice: 'NNN', moves: ['b1a3', 'a3b1', 'b1a3'] }
  const retreat = { dice: 'NNN', moves: ['a3b1', 'b1a3', 'a3b1'] }
  assert.equal(singleMiss([approach, opening[1], retreat, blackWin]), 3)
})

test('a second missed roll by either player rules out the entire game', () => {
  assert.equal(singleMiss([...opening, whiteMiss, blackMiss, whiteWin]), undefined)
  assert.equal(singleMiss([...opening, { dice: 'NNQ', moves: ['f7e8'] }]), undefined)
})

test('reject illegal or partial turns, unfinished games and moves after a capture', () => {
  assert.equal(singleMiss([...opening, whiteMiss]), undefined)
  assert.equal(singleMiss([...opening, { dice: 'NNQ', moves: ['f7g6'] }, blackWin]), undefined)
  assert.equal(singleMiss([...opening, { dice: 'NNQ', moves: ['f7f1'] }, blackWin]), undefined)
  assert.equal(singleMiss([...opening, whiteMiss, blackWin, whiteWin]), undefined)
})
