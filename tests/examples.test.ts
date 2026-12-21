import test from 'node:test'
import assert from 'node:assert/strict'
import { examples } from '../src/examples.ts'
import { homeExample, puzzles } from '../src/puzzles.ts'
import { captured, cells, position, shortestCapture, step } from '../src/rules.ts'
import { capturePoints } from '../src/score.ts'

test('all three demonstrations follow shortest legal paths from the original roll', () => {
  assert.equal(examples[0].opening, homeExample)
  assert.deepEqual(
    examples.map(({ moves }) => moves.length),
    [1, 2, 3],
  )
  for (const { opening, moves } of examples) {
    if (opening !== homeExample) assert.ok(puzzles.includes(opening))
    let turn = position(opening)
    const shortest = shortestCapture(turn)
    assert.equal(shortest, moves.length)
    const spent = new Set<number>()
    for (const move of moves) {
      assert.deepEqual(move.pieces, cells(turn.dfen))
      assert.equal(move.roll.filter((die) => die.active).length, 1)
      const die = move.roll.findIndex((d) => d.active)
      assert.equal(move.roll[die].face, move.mover)
      assert.equal(move.roll[die].blocked, false)
      assert.ok(!spent.has(die))
      assert.deepEqual(
        move.roll.map((_, i) => spent.has(i)),
        move.roll.map((d) => d.used),
      )
      spent.add(die)
      turn = step(turn, move.from + move.to)
    }
    assert.ok(captured(turn))
    assert.equal(capturePoints(moves.length, shortest), 3)
  }
})
