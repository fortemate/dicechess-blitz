import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { recordedGame } from '../src/recorded.ts'
import { catalog } from '../src/puzzles.ts'
import { position, step, captured, winningLines } from '../src/rules.ts'
import { verifyRun } from '../worker/verify.ts'

const trees = JSON.parse(await readFile('.cloudflare/replay/trees.json', 'utf8'))

// Independent oracle: play every legal move on the actual board, including
// non-winning lines. The compiler only looks at the destination square.
function checkTree(turn, moves, depth) {
  assert.deepEqual(Object.keys(moves).sort(), Object.keys(turn.moves).sort())
  let shortest = Infinity
  for (const uci of Object.keys(turn.moves)) {
    const child = step(turn, uci)
    if (captured(child)) {
      assert.equal(moves[uci], 1)
      shortest = Math.min(shortest, depth)
    } else if (Object.keys(child.moves).length === 0) {
      assert.equal(moves[uci], 0)
    } else {
      shortest = Math.min(shortest, checkTree(child, moves[uci], depth + 1))
    }
  }
  return shortest
}

test('every serialized branch and shortest capture agrees with the client engine', () => {
  assert.deepEqual(Object.keys(trees), Object.keys(catalog))
  for (const [tier, pool] of Object.entries(catalog)) {
    assert.equal(trees[tier].length, pool.length)
    for (const [index, dfen] of pool.entries()) {
      const { moves, shortest } = trees[tier][index]
      assert.equal(checkTree(position(dfen), moves, 1), shortest, dfen)
    }
  }
})

test('replay follows an actual journal across misses, skips, resets, refills and waves', () => {
  const { game, actions } = recordedGame(0, 0)
  game.skip(1)
  for (const move of ['f3f4', 'b3b4', 'c2a1']) game.play(move, 2)
  game.play('f3f4', 3)
  game.retry(4)
  for (let i = 0; i < 50; i++) {
    if (i === 12) {
      // The first narrow puzzle is already on the board. Solve the first one after refill.
      const seen = new Set()
      for (let j = 0; j < catalog.narrow.length; j++) {
        seen.add(game.turn.dfen)
        game.skip(12000 + j)
      }
      assert.deepEqual(seen, new Set(catalog.narrow))
      assert.ok(seen.has(game.turn.dfen))
    }
    const wins = winningLines(game.turn.dfen).sort((a, b) => a.length - b.length)
    const line = i % 2 ? wins[0] : wins.at(-1)
    for (const move of line) game.play(move, 1000 * (i + 1))
  }
  assert.equal(game.kings, 50)
  assert.equal(game.skipped, 1 + catalog.narrow.length)
  const { score, kings, perfect, skipped } = game
  assert.deepEqual(verifyRun(trees, 0, actions), { score, kings, perfect, skipped })
})

test('replay rejects impossible continuations, malformed journals and out-of-round timestamps', () => {
  for (const log of [
    null,
    {},
    [null],
    [[]],
    [[0, 'skip', 1]],
    [[-1, 'skip']],
    [[0.1, 'reset']],
    [[60000, 'skip']],
    [
      [100, 'skip'],
      [99, 'reset'],
    ],
    [[0, {}]],
    [[1, '__proto__']],
    [[1, 'bogus']],
    [
      [0, 'skip'],
      [1, 'f3f4'],
      [2, 'f4f7'],
    ],
    Array(2049).fill([0, 'reset']),
  ])
    assert.throws(() => verifyRun(trees, 0, log))
  assert.deepEqual(
    verifyRun(trees, 0, [
      [0, 'skip'],
      [1, 'f3f4'],
    ]),
    { score: 0, kings: 0, perfect: 0, skipped: 1 },
  )
})
