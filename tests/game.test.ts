import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.ts'
import { puzzles } from '../src/puzzles.ts'
import { winningLines, position, step, cells } from '../src/rules.ts'

test('all puzzles have a valid target, three dice, no promotions and a winning path', () => {
  assert.equal(new Set(puzzles).size, puzzles.length)
  for (const p of puzzles) {
    const board = cells(p)
    assert.equal(board.length, 64)
    for (const k of ['k', 'K']) assert.equal(board.filter((c) => c === k).length, 1)
    assert.match(p, / [PNBRQ]{3}$/)
    const wins = winningLines(p)
    assert.ok(wins.length, p)
    assert.ok(wins.every((line) => line.length <= 3 && line.every((m) => m.length === 4)))
  }
})
test('one continuous clock, immediate capture, retry and skip', () => {
  const game = new Game(20)
  assert.equal(game.play('f3f4', 500), 'move')
  game.retry(600)
  assert.equal(game.turn.dfen, puzzles[0])
  assert.equal(game.play('f3f7', 650), 'capture')
  game.skip(900)
  assert.equal(game.index, 2)
  assert.equal(game.remaining(1000), 59020)
  game.closed(60020)
  assert.deepEqual(game.result, { score: 1, skipped: 1, reason: 'time', elapsed: 60000 })
})
test('late input cannot score even when the last timer tick was delayed', () => {
  for (const time of [59999, 60000, 60200]) {
    const game = new Game(0, [puzzles[0]])
    game.play('f3f7', time)
    game.play('f3f7', time + 1)
    game.skip(time + 1)
    assert.equal(game.score, time < 60000 ? 1 : 0)
    assert.equal(game.result?.reason, time < 60000 ? 'complete' : 'time')
  }
})
test('a spent die cannot be reused, and a failed turn resets the position', () => {
  assert.throws(() => step(step(position(puzzles[0]), 'f3f4'), 'f4f7'))
  const p = 'k7/8/8/8/8/8/8/R1K5 w - - 0 1 RBP'
  const game = new Game(0, [p])
  assert.equal(game.play('a1a2', 1), 'miss')
  assert.equal(game.turn.dfen, p)
  assert.equal(game.score, 0)
})
test('the entire deck can be cleared', () => {
  const game = new Game(0)
  for (const p of puzzles) for (const uci of winningLines(p)[0]) game.play(uci, 1000)
  assert.equal(game.result?.score, puzzles.length)
  assert.equal(game.result?.reason, 'complete')
})
