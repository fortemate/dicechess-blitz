import test from 'node:test'
import assert from 'node:assert/strict'
import { seededDraw } from '../src/draw.ts'
import { catalog, homeExample, puzzles } from '../src/puzzles.ts'
import { recordedGame } from '../src/recorded.ts'

test('seeded draw is stable across skips, all tiers and the transition to waves', () => {
  const schedule = [0, 0, 1, 2, 3, 4, 5, 12, 17, 30, 31, 32]
  for (const [seed, expected] of [
    [0, [19, 0, 16, 11, 35, 114, 46, 157, 170, 43, 90, 151]],
    [42, [43, 31, 61, 48, 11, 113, 19, 157, 177, 34, 91, 160]],
  ] as const) {
    const next = seededDraw(catalog, seed)
    assert.deepEqual(
      schedule.map((kings) => puzzles.indexOf(next(kings))),
      expected,
    )
  }
  for (const seed of [-1, 0.1, 2 ** 32, Number.NaN]) {
    assert.throws(() => seededDraw(catalog, seed), RangeError)
  }
})

test('journal records only accepted player actions, with relative millisecond timestamps', () => {
  const { game, actions } = recordedGame(50.5, 0)
  game.skip(50.5)
  assert.equal(game.turn.dfen, homeExample)
  assert.throws(() => game.play('a1a1', 55))
  game.play('f3f4', 60.75)
  game.retry(61)
  game.play('f3f4', 65)
  game.play('b3b4', 66)
  assert.equal(game.play('c2a1', 67), 'miss')
  assert.equal(game.turn.dfen, homeExample)
  assert.equal(game.play('f3f7', 60050.4), 'capture')
  game.skip(60050.5)
  game.retry(60051)
  assert.equal(game.play('a1a1', 60052), 'closed')
  assert.deepEqual(actions, [
    [0, 'skip'],
    [10, 'f3f4'],
    [10, 'reset'],
    [14, 'f3f4'],
    [15, 'b3b4'],
    [16, 'c2a1'],
    [59999, 'f3f7'],
  ])
})
