import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { readReplayGraph } from '../worker/replay-graph.ts'
import { verifyDaily, verifyRun } from '../worker/verify.ts'
import { recordedGame } from '../src/recorded.ts'
import { winningLines } from '../src/rules.ts'
import { opening } from '../tests/draw-fixtures.ts'

const bundle = '.cloudflare/output/v1/workers/default/bundle/'
const data = await readFile(bundle + 'replay.bin')
const graph = readReplayGraph(Uint8Array.from(data).buffer)

// Compare the shipped bytes to the JSON independently checked against the engine
// in replay.test.mjs. Check keys too, so no additional legal move can sneak in.
function checkBranch(actual, expected) {
  assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort())
  for (const [move, child] of Object.entries(expected)) {
    if (typeof child === 'number') assert.equal(actual[move], child)
    else checkBranch(actual[move], child)
  }
}

test('the packaged graph preserves every slot, shortest solution and legal branch', async () => {
  const trees = JSON.parse(await readFile('.cloudflare/replay/trees.json', 'utf8'))
  assert.deepEqual(Object.keys(graph), Object.keys(trees))
  const slots = Object.values(graph).flat()
  assert.equal(new Set(slots).size, slots.length)
  for (const [tier, pool] of Object.entries(trees)) {
    assert.equal(graph[tier].length, pool.length)
    for (const [index, puzzle] of pool.entries()) {
      const actual = graph[tier][index]
      assert.equal(actual.shortest, puzzle.shortest)
      checkBranch(actual.moves, puzzle.moves)
    }
  }
})

test('Play and Daily replay the browser journal through a miss and repeated waves', () => {
  const { seed } = opening
  const { game, actions } = recordedGame(0, seed)
  for (const move of opening.miss) game.play(move, 2)
  for (let turn = 1; turn <= 31; turn++) {
    const lines = winningLines(game.turn.dfen)
    for (const move of lines[turn % lines.length]) game.play(move, turn * 1000)
  }
  const { score, kings, perfect, skipped, missed } = game
  assert.equal(kings, 31)
  assert.equal(missed, 1)
  const expected = { score, kings, perfect, skipped, missed }
  assert.deepEqual(verifyRun(graph, seed, actions), expected)
  const daily = { day: '2026-12-21', seed, version: 'v' }
  assert.deepEqual(verifyDaily(graph, daily, 'v', actions), expected)
})
