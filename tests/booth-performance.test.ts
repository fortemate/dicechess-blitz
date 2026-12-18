import test from 'node:test'
import assert from 'node:assert/strict'
import { frameStats, summary } from '../e2e/booth-performance.ts'

test('frame rate uses elapsed time and nearest-rank p95 keeps a single stall separate', () => {
  const gaps = [80, ...Array<number>(18).fill(16), 50]
  assert.deepEqual(frameStats(gaps), {
    intervals: 20,
    elapsedMs: 418,
    fps: 20000 / 418,
    p95Ms: 50,
    maxMs: 80,
    over50Ms: 1,
  })
  assert.throws(() => frameStats([]), /No animation frame intervals/)
})

test('accelerated summaries show shared heap and layout costs without invented FPS', () => {
  const report = summary(
    [
      {
        round: 10,
        beforeBytes: 8 * 1024 ** 2,
        retainedBytes: 5 * 1024 ** 2,
        documents: 6,
        nodes: 1210,
        jsEventListeners: 145,
        layoutMsPerRound: 3.125,
        styleMsPerRound: 2,
      },
    ],
    [],
  )
  assert.ok(report.includes('| 10 | 8.00 | 5.00 | 1210 | 145 | 3.13 | 2.00 |'))
  assert.doesNotMatch(report, /FPS/)
})

test('player and spectator timing stay separate across handoffs', () => {
  const fast = frameStats([20, 20])
  const slow = frameStats([100, 100])
  const report = summary(
    [],
    [
      { round: 1, player: fast, spectator: slow },
      { round: 2, player: fast, spectator: fast },
    ],
  )
  assert.ok(report.includes('| player | 50.0 | 50.0 | 20.0 | 20.0 | 0 |'))
  assert.ok(report.includes('| spectator | 10.0 | 50.0 | 100.0 | 100.0 | 2 |'))
})
