import test from 'node:test'
import assert from 'node:assert/strict'
import { catalog, puzzles } from '../src/puzzles.ts'
import { drawDeck } from '../src/deck.ts'
import { validResult } from '../src/game.ts'
import { analyze } from '../scripts/analyze.ts'
import { difficulty } from '../scripts/difficulty.ts'

test('every pool agrees with the analyzer, with no duplicate or mirrored boards', () => {
  const layouts = new Set<string>()
  for (const [tier, pool] of Object.entries(catalog)) {
    for (const dfen of pool) {
      const layout = dfen.split(' ')[0]
      const mirror = layout
        .split('/')
        .map((rank) => [...rank].reverse().join(''))
        .join('/')
      assert.ok(!layouts.has(layout) && !layouts.has(mirror), dfen)
      layouts.add(layout)
      assert.equal(difficulty(analyze(dfen)), tier, dfen)
    }
  }
})

test('fixed difficulty progression with fresh positions across four runs', () => {
  const history: string[] = []
  for (let run = 0; run < 40; run++) {
    // Even a constant source cannot force repeats in the protected window.
    const recent = history.slice(-90)
    const deck = drawDeck(recent, () => 0)
    assert.equal(deck.length, 30)
    assert.equal(new Set([...recent, ...deck]).size, recent.length + 30)
    assert.ok(catalog.direct.includes(deck[0]))
    const counts = (block: string[]) =>
      Object.values(catalog).map((pool) => block.filter((p) => pool.includes(p)).length)
    assert.deepEqual(counts(deck), [12, 13, 2, 3])
    const blocks = Array.from({ length: 6 }, (_, i) => counts(deck.slice(5 * i, 5 * i + 5)))
    assert.deepEqual(
      blocks.map(([easy]) => easy),
      [4, 3, 2, 2, 1, 0],
    )
    assert.deepEqual(
      blocks.map(([, , narrow, triple]) => narrow + triple),
      [0, 0, 1, 1, 1, 2],
    )
    history.push(...deck)
  }
})

test('both ends of the random range work and stale history cannot empty a pool', () => {
  const first = drawDeck([], () => 0)
  const last = drawDeck(puzzles, () => 1 - Number.EPSILON)
  assert.equal(first[0], catalog.direct[0])
  assert.equal(last[0], catalog.direct.at(-1))
  assert.equal(new Set(last).size, 30)
  assert.ok(last.every((p) => puzzles.includes(p)))
})

test('a bigger catalog cannot validate impossible leaderboard entries', () => {
  const run = {
    reason: 'complete' as const,
    score: 90,
    kings: 30,
    perfect: 30,
    elapsed: 59000,
    skipped: 0,
  }
  assert.equal(validResult(run), true)
  assert.equal(validResult({ ...run, skipped: 1 }), false)
  assert.equal(validResult({ ...run, kings: 31, perfect: 31, score: 93 }), false)
})
