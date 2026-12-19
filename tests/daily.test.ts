import test from 'node:test'
import assert from 'node:assert/strict'
import { utcDayKey, createDailySequence, type DailyDescriptor } from '../src/daily.ts'
import { seededDraw, type Pools } from '../src/draw.ts'
import { Game } from '../src/game.ts'
import { position } from '../src/rules.ts'
import { catalog, puzzles, homeExample } from '../src/puzzles.ts'

// Small synthetic pool for efficient tests across many days.
const tinyPool: Pools<number> = {
  direct: [10, 20, 30],
  double: [40, 50],
  narrow: [60, 65],
  triple: [70, 80],
}

const version = 'v1'

const challenge: DailyDescriptor = { day: '2024-02-29', seed: 42, version }

test('the start instant pins the UTC day across leap days and midnight', () => {
  const start = Date.parse('2024-03-01T01:59:59.999+02:00')
  assert.equal(utcDayKey(start), '2024-02-29')
  assert.equal(utcDayKey(start + 1), '2024-03-01')
  assert.equal(utcDayKey(Date.UTC(2023, 11, 31, 23, 59, 59, 999)), '2023-12-31')
  assert.equal(utcDayKey(Date.UTC(2024, 0, 1)), '2024-01-01')
  assert.equal(utcDayKey(Date.parse('0099-02-01')), '0099-02-01')
})

test('UTC keys reject non-integral milliseconds and unsupported dates', () => {
  for (const ms of [NaN, Infinity, -Infinity, -0.1, 8.65e15, Date.UTC(10000, 0)]) {
    assert.throws(() => utcDayKey(ms), RangeError)
  }
})

test('rejects invalid pins and incompatible replay versions before the first draw', () => {
  for (const day of ['2025-02-29', '2024-2-1', '2024-13-01', '', '2024-01-01T12:00Z']) {
    assert.throws(() => createDailySequence({ ...challenge, day }, tinyPool, version), RangeError)
  }
  for (const seed of [-1, 1.5, 2 ** 32, NaN]) {
    assert.throws(() => createDailySequence({ ...challenge, seed }, tinyPool, version), RangeError)
  }
  for (const blank of ['', '  ']) {
    assert.throws(
      () => createDailySequence({ ...challenge, version: blank }, tinyPool, blank),
      RangeError,
    )
  }
  assert.throws(() => createDailySequence(challenge, tinyPool, 'v2'), /version mismatch/i)
})

test('365 pinned days reproduce across independent players, refills and waves', () => {
  const days = new Set<string>()
  for (let offset = 0; offset < 365; offset++) {
    const day = utcDayKey(Date.UTC(2025, 0, 1 + offset))
    days.add(day)
    // Simulate a stored seed per day, including both uint32 limits.
    const seed = offset === 364 ? 0xffffffff : offset * 7919
    const desc = { day, seed, version }
    const seqA = createDailySequence(desc, tinyPool, version)
    const seqB = createDailySequence(desc, tinyPool, version)
    const draw = seededDraw(tinyPool, seed)
    const expected = Array.from({ length: 100 }, (_, i) => draw(i))
    assert.ok(expected.every(Number.isInteger))
    assert.deepEqual(Array.from({ length: 100 }, seqA.next), expected, day)
    assert.deepEqual(Array.from({ length: 100 }, seqB.next), expected, day)
  }
  assert.equal(days.size, 365)
  assert.ok(days.has('2025-12-31'))
})

test('the supplied seed determines the order independently of the date', () => {
  function sample(desc: DailyDescriptor) {
    const seq = createDailySequence(desc, tinyPool, version)
    return Array.from({ length: 20 }, seq.next)
  }
  assert.deepEqual(sample(challenge), sample({ ...challenge, day: '2024-03-01' }))
  assert.notDeepEqual(sample(challenge), sample({ ...challenge, seed: 43 }))
})

test('real catalog fixed vector for seed 42', () => {
  const seq = createDailySequence(challenge, catalog, version)

  const checkpoints = [0, 1, 2, 7, 12, 15, 17, 19, 20, 24, 29, 30]
  const draws = Array.from({ length: 31 }, () => seq.next())
  const indices = checkpoints.map((i) => puzzles.indexOf(draws[i]))
  // Matches the known vector from recorded.test.ts for seed 42
  assert.deepEqual(indices, [300, 223, 1011, 1737, 1822, 1200, 1726, 782, 418, 1153, 1318, 86])
})

test('a capture and a missed roll lead to the same next board and dice', () => {
  function start() {
    const seq = createDailySequence({ ...challenge, seed: 781 }, catalog, version)
    return new Game(0, position(seq.next()), seq.next)
  }
  const a = start()
  const b = start()
  assert.equal(a.turn.dfen, homeExample)
  assert.equal(a.play('f3f7', 100), 'capture')
  assert.equal(a.score, 3)
  assert.equal(b.turn.dfen, homeExample)
  assert.equal(b.play('f3f4', 100), 'move')
  assert.equal(b.play('b3b4', 200), 'move')
  assert.equal(b.play('c2a1', 300), 'miss')
  assert.equal(b.score, 0)
  assert.notEqual(a.turn.dfen, homeExample)
  assert.equal(a.turn.dfen, b.turn.dfen)
  assert.equal(a.play('d6e6', 400), 'capture')
  assert.equal(b.play('d6e6', 400), 'capture')
  assert.equal(a.turn.dfen, b.turn.dfen)
})

test('each tier must offer an alternative when the pool refills', () => {
  for (const tier of Object.keys(tinyPool)) {
    for (const entries of [[], [10], [10, 10]]) {
      const pools = { ...tinyPool, [tier]: entries }
      assert.throws(() => createDailySequence(challenge, pools, version), RangeError)
    }
  }
})
