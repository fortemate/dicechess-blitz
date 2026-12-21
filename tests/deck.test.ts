import test from 'node:test'
import assert from 'node:assert/strict'
import positions from '../src/positions.json' with { type: 'json' }
import { catalog, homeExample, puzzles } from '../src/puzzles.ts'
import { createDraw } from '../src/deck.ts'
import { validResult } from '../src/game.ts'
import { analyze } from '../scripts/analyze.ts'
import { cells, squares, blackKingSquare, position } from '../src/rules.ts'
import { difficulty } from '../scripts/difficulty.ts'

test('the original rook tutorial stays outside the scored catalog', () => {
  assert.equal(homeExample, 'r7/1p3k2/6p1/2n5/3P3b/1P3R2/2N3P1/1K6 w - - 0 1 RNP')
  const board = homeExample.split(' ')[0]
  assert.ok(puzzles.every((p) => p.split(' ')[0] !== board))
  assert.deepEqual(catalog, positions)
})

test('every pool agrees with the analyzer, with no duplicate or mirrored boards', () => {
  const layouts = new Set<string>()
  for (const [tier, pool] of Object.entries(catalog)) {
    for (const dfen of pool) {
      assert.match(dfen, /^[prnbqkPRNBQK1-8/]+ w - - 0 1 [BKNPQR]{3}$/)
      const layout = dfen.split(' ')[0]
      const mirror = layout
        .split('/')
        .map((rank) => [...rank].reverse().join(''))
        .join('/')
      assert.ok(!layouts.has(layout) && !layouts.has(mirror), dfen)
      layouts.add(layout)
      const report = analyze(dfen)
      assert.equal(difficulty(report), tier, dfen)
      // A missed win requires at least one complete turn without a capture.
      assert.ok(report.deadEnds > 0, dfen)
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
    assert.deepEqual(counts(deck.slice(0, 10)), [5, 3, 0, 2])
    assert.deepEqual(counts(deck.slice(10, 20)), [3, 3, 1, 3])
    assert.deepEqual(counts(deck.slice(20)), [4, 1, 1, 4])
    const triples = deck.flatMap((p, i) => (catalog.triple.includes(p) ? [i + 1] : []))
    assert.deepEqual(triples, [6, 9, 13, 16, 19, 22, 24, 27, 30])
    for (const index of triples) assert.ok(catalog.direct.includes(deck[index] ?? draw(index)))
    history.push(...deck)
  }
})

test('each ten attempts after the first twenty follow the same wave, even after recycling', () => {
  const draw = createDraw(puzzles, () => 1 - Number.EPSILON)
  const pool = (p: string) => Object.entries(catalog).find(([, tier]) => tier.includes(p))?.[0]
  assert.equal(draw(0), catalog.direct.at(-1))
  // Each wave draws one narrow puzzle. Play through its first refill.
  const narrow = new Set<string>()
  for (let wave = 0; wave <= catalog.narrow.length; wave++) {
    const block = Array.from({ length: 10 }, (_, i) => draw(20 + wave * 10 + i))
    assert.deepEqual(block.map(pool), [
      'direct',
      'triple',
      'direct',
      'triple',
      'direct',
      'narrow',
      'triple',
      'direct',
      'double',
      'triple',
    ])
    assert.equal(narrow.has(block[5]), wave === catalog.narrow.length)
    narrow.add(block[5])
  }
})

test('each tier is exhausted before repeating and the refill changes the board', () => {
  for (const [index, tier] of [
    [0, catalog.direct],
    [4, catalog.double],
    [14, catalog.narrow],
    [5, catalog.triple],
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
    [1200, 900, 300, 1600],
  )
  const rolls = new Set(puzzles.map((p) => [...p.split(' ')[6]].sort().join('')))
  assert.equal(rolls.size, 56)
  const counts = [0, 0, 0]
  for (const dfen of catalog.triple) {
    const faces = new Set(dfen.split(' ')[6])
    counts[faces.size - 1]++
  }
  assert.deepEqual(counts, [450, 1103, 47])
})

test('no scored roll lets the king capture immediately', () => {
  for (const dfen of puzzles) {
    const from = squares[cells(dfen).indexOf('K')]
    assert.equal(Object.hasOwn(position(dfen).moves, from + blackKingSquare(dfen)), false, dfen)
  }
})

test('three-step king captures stay in the catalog', () => {
  assert.equal(catalog.triple.filter((dfen) => dfen.endsWith(' KKK')).length, 38)
})
