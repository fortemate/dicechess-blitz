import { captured, position, shortestCapture, step, type Position } from './rules.ts'
import type { Draw } from './deck.ts'
import { capturePoints, duration, perfectPoints, validScore, type Score } from './score.ts'
export { duration, efficiency, perfectPoints } from './score.ts'

export type Action = [milliseconds: number, move: string]
export type Result = Score & {
  elapsed: number
  reason: 'time' | 'complete' // Older scores could finish by clearing the original deck.
}

export class Game {
  skipped = 0
  score = 0
  kings = 0
  perfect = 0
  private opening: Position
  private moves = 0
  turn: Position
  result?: Result
  readonly start: number
  private readonly draw: Draw
  private readonly journal?: Action[]
  constructor(now: number, opening: Position, draw: Draw, journal?: Action[]) {
    this.journal = journal
    this.start = now
    this.draw = draw
    this.opening = this.turn = opening
  }
  get dice() {
    return this.opening.dfen.split(' ')[6]
  }
  remaining(now: number) {
    return Math.max(0, duration - (now - this.start))
  }
  closed(now: number) {
    if (!this.result && this.remaining(now) === 0) {
      this.result = {
        score: this.score,
        kings: this.kings,
        perfect: this.perfect,
        skipped: this.skipped,
        elapsed: duration,
        reason: 'time',
      }
    }
    return Boolean(this.result)
  }
  private advance() {
    this.opening = this.turn = position(this.draw(this.kings))
    this.moves = 0
  }
  skip(now: number) {
    if (this.closed(now)) return
    this.journal?.push([Math.floor(now - this.start), 'skip'])
    this.skipped++
    this.advance()
  }
  retry(now: number) {
    if (this.closed(now)) return
    this.journal?.push([Math.floor(now - this.start), 'reset'])
    this.reset()
  }
  private reset() {
    this.turn = this.opening
    this.moves = 0
  }
  play(uci: string, now: number) {
    if (this.closed(now)) return 'closed'
    this.turn = step(this.turn, uci)
    this.journal?.push([Math.floor(now - this.start), uci])
    this.moves++
    if (captured(this.turn)) {
      const points = capturePoints(this.moves, shortestCapture(this.opening))
      this.score += points
      this.kings++
      if (points === perfectPoints) this.perfect++
      this.advance()
      return 'capture'
    }
    if (!Object.keys(this.turn.moves).length) {
      this.reset()
      return 'miss'
    }
    return 'move'
  }
}

export type Entry = Result & { date: number }
const key = 'fortemate.blitz.sprint-2'
function read<T>(storageKey: string, valid: (entry: T) => boolean): T[] {
  if (typeof window === 'undefined') return []
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    return Array.isArray(data)
      ? data
          .filter(
            (v) =>
              v &&
              Number.isFinite(v.date) &&
              Number.isSafeInteger(v.score) &&
              v.score > 0 &&
              valid(v),
          )
          .slice(0, 5)
      : []
  } catch {
    return []
  }
}
const legacyDeckSize = 30
// Earlier runs stored only king counts. Keep them readable without inventing point values.
export const previousRecords = read<Pick<Entry, 'date' | 'score'>>(
  'fortemate.blitz.sprint-1',
  (v) => v.score <= legacyDeckSize,
)
export function validResult(v: Result) {
  return (
    validScore(v) &&
    v.score > 0 &&
    Number.isFinite(v.elapsed) &&
    v.elapsed >= 0 &&
    v.elapsed <= duration &&
    (v.reason === 'time'
      ? v.elapsed === duration
      : v.reason === 'complete' && v.kings + v.skipped === legacyDeckSize)
  )
}
export function compareRuns(a: Result, b: Result) {
  return b.score - a.score || b.kings - a.kings || a.elapsed - b.elapsed || a.skipped - b.skipped
}
let records = read<Entry>(key, validResult)
export function getRecords(): readonly Readonly<Entry>[] {
  return records
}
export function record(result: Result) {
  if (result.score === 0) return
  records = [...records, { ...result, date: Date.now() }].sort(compareRuns).slice(0, 5)
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(key, JSON.stringify(records))
  } catch {
    /* Kiosk storage can be disabled. */
  }
}
