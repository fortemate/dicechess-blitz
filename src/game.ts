import { captured, position, shortestCapture, step, type Position } from './rules.ts'
import { puzzles } from './puzzles.ts'

export const duration = 60_000
export const perfectPoints = 3
export type Reason = 'time' | 'complete'
export type Result = {
  score: number
  kings: number
  perfect: number
  skipped: number
  elapsed: number
  reason: Reason
}
export function efficiency({ score, kings }: Pick<Result, 'score' | 'kings'>) {
  return kings ? Math.round((100 * score) / (perfectPoints * kings)) : 0
}

export class Game {
  index = 0
  score = 0
  kings = 0
  perfect = 0
  private opening: Position
  private moves = 0
  turn: Position
  result?: Result
  readonly start: number
  readonly deck: readonly string[]
  constructor(now: number, deck: readonly string[] = puzzles) {
    this.start = now
    this.deck = deck
    this.opening = this.turn = position(deck[0])
  }
  remaining(now: number) {
    return Math.max(0, duration - (now - this.start))
  }
  closed(now: number) {
    if (!this.result && this.remaining(now) === 0) this.finish(now, 'time')
    return Boolean(this.result)
  }
  private finish(now: number, reason: Reason) {
    this.result = {
      score: this.score,
      kings: this.kings,
      perfect: this.perfect,
      skipped: this.index - this.kings,
      elapsed: Math.min(duration, now - this.start),
      reason,
    }
  }
  private advance(now: number) {
    this.index++
    if (this.index === this.deck.length) this.finish(now, 'complete')
    else {
      this.opening = position(this.deck[this.index])
      this.retry(now)
    }
  }
  skip(now: number) {
    if (!this.closed(now)) this.advance(now)
  }
  retry(now: number) {
    if (this.closed(now)) return
    this.turn = this.opening
    this.moves = 0
  }
  play(uci: string, now: number) {
    if (this.closed(now)) return 'closed'
    this.turn = step(this.turn, uci)
    this.moves++
    if (captured(this.turn)) {
      const extra = this.moves - shortestCapture(this.opening)
      this.score += Math.max(1, perfectPoints - extra)
      this.kings++
      if (extra === 0) this.perfect++
      this.advance(now)
      return 'capture'
    }
    if (!Object.keys(this.turn.moves).length) {
      this.retry(now)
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
              v && Number.isFinite(v.date) && Number.isInteger(v.score) && v.score > 0 && valid(v),
          )
          .slice(0, 5)
      : []
  } catch {
    return []
  }
}
// Earlier runs stored only king counts. Keep them readable without inventing point values.
export const previousRecords = read<Pick<Entry, 'date' | 'score'>>(
  'fortemate.blitz.sprint-1',
  (v) => v.score <= puzzles.length,
)
export function validResult(v: Result) {
  return (
    Number.isInteger(v.score) &&
    v.score > 0 &&
    v.elapsed >= 0 &&
    v.elapsed <= duration &&
    Number.isInteger(v.kings) &&
    v.kings > 0 &&
    v.kings <= puzzles.length &&
    Number.isInteger(v.perfect) &&
    v.perfect >= 0 &&
    v.perfect <= v.kings &&
    v.score >= v.kings + 2 * v.perfect &&
    v.score <= 2 * v.kings + v.perfect &&
    Number.isFinite(v.elapsed) &&
    Number.isInteger(v.skipped) &&
    v.skipped >= 0 &&
    v.kings + v.skipped <= puzzles.length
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
