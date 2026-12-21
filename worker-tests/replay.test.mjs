import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { seededDraw } from '../src/draw.ts'
import { recordedGame } from '../src/recorded.ts'
import { catalog } from '../src/puzzles.ts'
import { position, step, captured, winningLines } from '../src/rules.ts'
import { verifyRun } from '../worker/verify.ts'
import { opening } from '../tests/draw-fixtures.ts'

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

test('replay follows an actual journal across a miss and multiple waves', () => {
  const { seed } = opening
  const { game, actions } = recordedGame(0, seed)
  for (const move of opening.miss) game.play(move, 2)
  for (let i = 0; i < 50; i++) {
    const wins = winningLines(game.turn.dfen).sort((a, b) => a.length - b.length)
    const line = i % 2 ? wins[0] : wins.at(-1)
    for (const move of line) game.play(move, 1000 * (i + 1))
  }
  assert.equal(game.kings, 50)
  assert.equal(game.skipped, 0)
  assert.equal(game.missed, 1)
  const { score, kings, perfect, skipped, missed } = game
  assert.deepEqual(verifyRun(trees, seed, actions), { score, kings, perfect, skipped, missed })
})

test('replay handles pool refills using captures alone', () => {
  // Limit each pool to two positions to reach every refill in a short journal.
  const small = (pools) =>
    Object.fromEntries(Object.entries(pools).map(([tier, pool]) => [tier, pool.slice(0, 2)]))
  const next = seededDraw(small(catalog), 42)
  const actions = []
  for (let kings = 0; kings < 40; kings++) {
    const best = winningLines(next(kings)).sort((a, b) => a.length - b.length)[0]
    for (const move of best) actions.push([kings * 1000, move])
  }
  assert.deepEqual(verifyRun(small(trees), 42, actions), {
    score: 120,
    kings: 40,
    perfect: 40,
    missed: 0,
    skipped: 0,
  })
})

test('replay rejects impossible continuations, malformed journals and out-of-round timestamps', () => {
  for (const log of [
    null,
    {},
    [null],
    [[]],
    [[0, 'skip']],
    [[0, 'reset']],
    [[0, opening.capture, 1]],
    [[-1, opening.capture]],
    [[0.1, opening.capture]],
    [[60000, opening.capture]],
    [
      [100, opening.capture],
      [99, opening.nextCapture],
    ],
    [[0, {}]],
    [[1, '__proto__']],
    [[1, 'bogus']],
    [
      [1, opening.miss[0]],
      [2, 'h1h6'],
    ],
    Array(2049).fill([0, 'reset']),
  ])
    assert.throws(() => verifyRun(trees, opening.seed, log))
  assert.deepEqual(verifyRun(trees, opening.seed, [[1, opening.miss[0]]]), {
    score: 0,
    kings: 0,
    perfect: 0,
    skipped: 0,
    missed: 0,
  })
})
