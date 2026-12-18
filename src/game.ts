import { captured, position, shortestCapture, step, type Position } from './rules.ts'
import type { Draw } from './deck.ts'

export const duration = 60_000
export const perfectPoints = 3
export type Result = {
  score: number
  kings: number
  perfect: number
  skipped: number
  elapsed: number
  reason: 'time' | 'complete' // Older scores could finish by clearing the original deck.
}
export function efficiency({ score, kings }: Pick<Result, 'score' | 'kings'>) {
  return kings ? Math.round((100 * score) / (perfectPoints * kings)) : 0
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
  constructor(now: number, opening: Position, draw: Draw) {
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
    this.skipped++
    this.advance()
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
      this.advance()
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
    Number.isSafeInteger(v.score) &&
    v.score > 0 &&
    v.elapsed >= 0 &&
    v.elapsed <= duration &&
    Number.isSafeInteger(v.kings) &&
    v.kings > 0 &&
    Number.isSafeInteger(v.perfect) &&
    v.perfect >= 0 &&
    v.perfect <= v.kings &&
    v.score >= v.kings + 2 * v.perfect &&
    v.score <= 2 * v.kings + v.perfect &&
    Number.isFinite(v.elapsed) &&
    Number.isSafeInteger(v.skipped) &&
    v.skipped >= 0 &&
    Number.isSafeInteger(v.kings + v.skipped) &&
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
