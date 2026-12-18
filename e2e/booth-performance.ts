import { appendFileSync, writeFileSync } from 'node:fs'
import type { CDPSession, Page, TestInfo } from '@playwright/test'

export function frameStats(gaps: number[]) {
  if (!gaps.length) throw new Error('No animation frame intervals recorded during play')
  const sorted = gaps.toSorted((a, b) => a - b)
  const elapsedMs = gaps.reduce((total, ms) => total + ms, 0)
  return {
    intervals: gaps.length,
    elapsedMs,
    fps: (gaps.length * 1000) / elapsedMs,
    p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
    maxMs: sorted[sorted.length - 1],
    over50Ms: gaps.filter((ms) => ms > 50).length,
  }
}

// Keep only the current round in each window. Ignore results, dialogs and handoffs.
async function observeFrames(page: Page) {
  const recorder = await page.evaluateHandle(() => {
    let last: number | undefined
    const gaps: number[] = []
    function frame(time: number) {
      if (document.body.dataset.state === 'run') {
        if (last !== undefined) gaps.push(time - last)
        last = time
      } else last = undefined
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
    return () => {
      last = undefined
      return gaps.splice(0)
    }
  })
  return async () => frameStats(await recorder.evaluate((read) => read()))
}

// Chromium's durations are cumulative seconds. Average over just the rounds
// since the preceding checkpoint so longer runs can reveal increasing work.
async function rendering(session: CDPSession, round: number) {
  const { metrics } = await session.send('Performance.getMetrics')
  const ms = (name: string) => {
    const metric = metrics.find((item) => item.name === name)
    if (!metric) throw new Error('Missing Chromium metric ' + name)
    return 1000 * metric.value
  }
  return { round, layout: ms('LayoutDuration'), style: ms('RecalcStyleDuration') }
}

type Rendering = Awaited<ReturnType<typeof rendering>>

async function sample(session: CDPSession, start: Rendering, end: Rendering) {
  const before = await session.send('Runtime.getHeapUsage')
  // Only collect at home, never while timing a player's frames.
  await session.send('HeapProfiler.collectGarbage')
  const after = await session.send('Runtime.getHeapUsage')
  const dom = await session.send('Memory.getDOMCounters')
  const count = end.round - start.round
  return {
    round: end.round,
    beforeBytes: before.usedSize,
    retainedBytes: after.usedSize,
    ...dom,
    layoutMsPerRound: (end.layout - start.layout) / count,
    styleMsPerRound: (end.style - start.style) / count,
  }
}

type Frames = ReturnType<typeof frameStats>
type FrameSample = { round: number; player: Frames; spectator: Frames }
type Checkpoint = Awaited<ReturnType<typeof sample>>

export function summary(checkpoints: Checkpoint[], frames: FrameSample[]) {
  const mib = (bytes: number) => (bytes / 1048576).toFixed(2)
  const lines = [
    '### Booth performance',
    '',
    'Shared Chromium renderer after handoff. Heap in MiB. Layout and style in ms per round since the previous sample.',
    '',
    '| Round | JS before GC | JS after GC | DOM nodes | JS listeners | Layout | Style |',
    '| ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...checkpoints.map(
      (m) =>
        `| ${m.round} | ${mib(m.beforeBytes)} | ${mib(m.retainedBytes)} | ${m.nodes} | ${m.jsEventListeners} | ${m.layoutMsPerRound.toFixed(2)} | ${m.styleMsPerRound.toFixed(2)} |`,
    ),
    '',
  ]
  if (frames.length === 0) lines.push('Accelerated clock. Frame sampling disabled.')
  else {
    lines.push(
      'Animation callbacks during play in headless Chromium. Times in ms.',
      '',
      '| Window | First FPS | Last FPS | Worst round p95 | Longest gap | Gaps > 50 ms |',
      '| --- | ---: | ---: | ---: | ---: | ---: |',
    )
    for (const view of ['player', 'spectator'] as const) {
      const samples = frames.map((f) => f[view])
      const p95 = Math.max(...samples.map((s) => s.p95Ms))
      const max = Math.max(...samples.map((s) => s.maxMs))
      const slow = samples.reduce((sum, s) => sum + s.over50Ms, 0)
      lines.push(
        `| ${view} | ${samples[0].fps.toFixed(1)} | ${samples.at(-1)!.fps.toFixed(1)} | ${p95.toFixed(1)} | ${max.toFixed(1)} | ${slow} |`,
      )
    }
  }
  return lines.join('\n') + '\n'
}

export async function monitorBooth(page: Page, screen: Page, realTime: boolean, info: TestInfo) {
  // The spectator is a same-origin popup. Count the shared heap just once.
  const session = await page.context().newCDPSession(page)
  const popup = await page.context().newCDPSession(screen)
  const playerId = await session.send('Runtime.getIsolateId')
  const spectatorId = await popup.send('Runtime.getIsolateId')
  await popup.detach()
  if (playerId.id !== spectatorId.id) throw new Error('Expected one shared booth JS heap')

  const readers = realTime ? await Promise.all([observeFrames(page), observeFrames(screen)]) : []
  const frames: FrameSample[] = []
  const checkpoints: Checkpoint[] = []
  await session.send('Performance.enable')
  let previous = await rendering(session, 0)
  const path = info.outputPath('booth-performance.json')
  return {
    async record(round: number, final: boolean) {
      if (realTime) {
        const [player, spectator] = await Promise.all(readers.map((read) => read()))
        frames.push({ round, player, spectator })
      }
      // Even visitors leave via the automatic reset. The last visitor always does too.
      const checkpoint = round === 2 || round % 10 === 0 || final
      if (checkpoint) {
        const current = await rendering(session, round)
        checkpoints.push(await sample(session, previous, current))
        previous = current
      }
      if (realTime || checkpoint) {
        writeFileSync(
          path,
          JSON.stringify({ realTime, completedRounds: round, checkpoints, frames }, null, 2),
        )
      }
      if (final) {
        const report = summary(checkpoints, frames)
        console.log(report)
        if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report)
        await session.detach()
      }
    },
  }
}
