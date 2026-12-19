import { createDailySequence, type DailyDescriptor } from '../src/daily.ts'
import { seededDraw, type Pools } from '../src/draw.ts'
import { duration } from '../src/score.ts'
import { replay, type PuzzleTree } from './replay.ts'

// Bound the work per submitted journal independently of the number of puzzles.
const maxActions = 2048
export const finishGrace = 5000

function readActions(events: unknown) {
  if (!Array.isArray(events) || events.length > maxActions) throw new Error('Invalid journal')
  let previous = 0
  const actions: string[] = []
  for (const event of events) {
    if (!Array.isArray(event) || event.length !== 2) throw new Error('Invalid event')
    const [at, action] = event
    if (!Number.isInteger(at) || at < previous || at >= duration)
      throw new Error('Invalid event time')
    if (typeof action !== 'string' || action.length > 5) throw new Error('Invalid action')
    previous = at
    actions.push(action)
  }
  return actions
}

// Both the catalog and the seed must come from the server. Client timestamps
// can rule out malformed journals, but cannot prove elapsed wall-clock time.
export function verifyRun(trees: Pools<PuzzleTree>, seed: number, events: unknown) {
  return replay(seededDraw(trees, seed), readActions(events))
}

export function verifyDaily(
  trees: Pools<PuzzleTree>,
  challenge: DailyDescriptor,
  version: string,
  events: unknown,
) {
  const sequence = createDailySequence(challenge, trees, version)
  return replay(sequence.next, readActions(events))
}
