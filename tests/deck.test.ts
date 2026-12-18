import test from 'node:test'
import assert from 'node:assert/strict'
import { catalog, puzzles } from '../src/puzzles.ts'
import { createDraw } from '../src/deck.ts'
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
    const draw = createDraw(recent, () => 0)
    const deck = Array.from({ length: 30 }, (_, i) => draw(i))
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

test('each ten captures after the first thirty follow the same wave, even after recycling', () => {
  const draw = createDraw(puzzles, () => 1 - Number.EPSILON)
  const pool = (p: string) => Object.entries(catalog).find(([, tier]) => tier.includes(p))?.[0]
  assert.equal(draw(0), catalog.direct.at(-1))
  // Each wave draws one narrow puzzle. Play through its first refill.
  const narrow = new Set<string>()
  for (let wave = 0; wave <= catalog.narrow.length; wave++) {
    const block = Array.from({ length: 10 }, (_, i) => draw(30 + wave * 10 + i))
    assert.deepEqual(block.map(pool), [
      'direct',
      'double',
      'narrow',
      'double',
      'direct',
      'double',
      'triple',
      'direct',
      'double',
      'triple',
    ])
    assert.equal(narrow.has(block[2]), wave === catalog.narrow.length)
    narrow.add(block[2])
  }
})

test('each tier is exhausted before repeating and the refill changes the board', () => {
  for (const [index, tier] of [
    [0, catalog.direct],
    [4, catalog.double],
    [12, catalog.narrow],
    [17, catalog.triple],
  ] as const) {
    const draw = createDraw(tier.slice(1), () => 0)
    const cycle = Array.from({ length: tier.length }, () => draw(index))
    assert.equal(new Set(cycle).size, tier.length)
    assert.equal(cycle[0], tier[0])
    assert.notEqual(draw(index), cycle.at(-1))
  }
})

test('allow scores above 90 and preserve legitimate legacy finishes', () => {
  const old = {
    reason: 'complete' as const,
    score: 90,
    kings: 30,
    perfect: 30,
    elapsed: 59000,
    skipped: 0,
  }
  assert.equal(validResult(old), true)
  assert.equal(validResult({ ...old, skipped: 1 }), false)
  const run = {
    reason: 'time' as const,
    score: 93,
    kings: 31,
    perfect: 31,
    elapsed: 60000,
    skipped: 40,
  }
  assert.equal(validResult(run), true)
  assert.equal(validResult({ ...run, score: 94 }), false)
  assert.equal(validResult({ ...run, skipped: Number.MAX_SAFE_INTEGER }), false)
  assert.equal(validResult({ ...run, elapsed: 59999 }), false)
})

test('catalog sizes and three-move roll diversity are preserved', () => {
  assert.deepEqual(
    Object.values(catalog).map((pool) => pool.length),
    [500, 600, 200, 700],
  )
  const counts = [0, 0, 0]
  for (const dfen of catalog.triple) {
    const faces = new Set(dfen.split(' ')[6])
    counts[faces.size - 1]++
  }
  assert.deepEqual(counts, [200, 350, 150])
})
