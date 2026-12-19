import test from 'node:test'
import assert from 'node:assert/strict'
import { seededDraw } from '../src/draw.ts'
import { catalog, homeExample, puzzles } from '../src/puzzles.ts'
import { recordedGame } from '../src/recorded.ts'

test('seeded draw is stable across all tiers and the transition to waves', () => {
  const checkpoints = [0, 1, 2, 7, 12, 15, 17, 19, 20, 24, 29, 30]
  for (const [seed, expected] of [
    [0, [133, 0, 633, 1754, 1932, 1231, 1737, 572, 121, 1258, 1367, 378]],
    [42, [300, 223, 1011, 1737, 1822, 1200, 1726, 782, 418, 1153, 1318, 86]],
  ] as const) {
    const next = seededDraw(catalog, seed)
    const deck = Array.from({ length: 31 }, (_, kings) => next(kings))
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
  const { game, actions } = recordedGame(50.5, 781)
  assert.equal(game.turn.dfen, homeExample)
  assert.throws(() => game.play('a1a1', 55))
  game.play('f3f4', 60.75)
  game.retry(61)
  game.play('f3f4', 65)
  game.play('b3b4', 66)
  assert.equal(game.play('c2a1', 67), 'miss')
  assert.equal(game.turn.dfen, homeExample)
  assert.equal(game.play('f3f7', 60050.4), 'capture')
  game.retry(60051)
  assert.equal(game.play('a1a1', 60052), 'closed')
  assert.deepEqual(actions, [
    [10, 'f3f4'],
    [10, 'reset'],
    [14, 'f3f4'],
    [15, 'b3b4'],
    [16, 'c2a1'],
    [59999, 'f3f7'],
  ])
})
