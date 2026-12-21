import test from 'node:test'
import assert from 'node:assert/strict'
import { seededDraw } from '../src/draw.ts'
import { catalog, puzzles } from '../src/puzzles.ts'
import { recordedGame } from '../src/recorded.ts'
import { opening, checkpoints, seed42Indices } from './draw-fixtures.ts'

test('seeded draw is stable across all tiers and the transition to waves', () => {
  for (const [seed, expected] of [
    [0, [319, 0, 1400, 3272, 3129, 3845, 2316, 3455, 3311, 145, 291, 3704, 2372, 2556, 903]],
    [42, seed42Indices],
  ] as const) {
    const next = seededDraw(catalog, seed)
    const deck = Array.from({ length: 31 }, (_, attempts) => next(attempts))
    assert.deepEqual(
      checkpoints.map((i) => puzzles.indexOf(deck[i])),
      expected,
    )
  }
  for (const seed of [-1, 0.1, 2 ** 32, Number.NaN]) {
    assert.throws(() => seededDraw(catalog, seed), RangeError)
  }
})

test('journal records only accepted player actions, with relative millisecond timestamps', () => {
  const { game, actions } = recordedGame(50.5, opening.seed)
  assert.equal(game.turn.dfen, opening.board)
  assert.throws(() => game.play('a1a1', 55))
  game.play(opening.miss[0], 60.75)
  game.play(opening.miss[1], 66)
  assert.equal(game.play(opening.miss[2], 67), 'miss')
  assert.equal(game.missed, 1)
  assert.notEqual(game.turn.dfen, opening.board)
  assert.equal(game.play(opening.nextCapture, 60050.4), 'capture')
  assert.equal(game.play('a1a1', 60052), 'closed')
  assert.deepEqual(actions, [
    [10, opening.miss[0]],
    [15, opening.miss[1]],
    [16, opening.miss[2]],
    [59999, opening.nextCapture],
  ])
})
