import { captured, position, step, type Position } from './rules.ts'
import { puzzles } from './puzzles.ts'

export const duration = 60_000
export type Reason = 'time' | 'complete'
export type Result = { score: number; skipped: number; elapsed: number; reason: Reason }
export class Game {
  index = 0
  score = 0
  turn: Position
  result?: Result
  readonly start: number
  readonly deck: readonly string[]
  constructor(now: number, deck: readonly string[] = puzzles) {
    this.start = now
    this.deck = deck
    this.turn = position(deck[0])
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
      skipped: this.index - this.score,
      elapsed: Math.min(duration, now - this.start),
      reason,
    }
  }
  private advance(now: number) {
    this.index++
    if (this.index === this.deck.length) this.finish(now, 'complete')
    else this.turn = position(this.deck[this.index])
  }
  skip(now: number) {
    if (!this.closed(now)) this.advance(now)
  }
  retry(now: number) {
    if (!this.closed(now)) this.turn = position(this.deck[this.index])
  }
  play(uci: string, now: number) {
    if (this.closed(now)) return 'closed'
    this.turn = step(this.turn, uci)
    if (captured(this.turn)) {
      this.score++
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
const key = 'fortemate.blitz.sprint-1'
function read(): Entry[] {
  if (typeof window === 'undefined') return []
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(data)
      ? data
          .filter(
            (v) =>
              v &&
              Number.isInteger(v.score) &&
              v.score > 0 &&
              v.score <= puzzles.length &&
              Number.isFinite(v.date) &&
              Number.isFinite(v.elapsed) &&
              Number.isInteger(v.skipped),
          )
          .slice(0, 5)
      : []
  } catch {
    return []
  }
}
export let records = read()
export function record(result: Result) {
  if (result.score === 0) return
  records = [...records, { ...result, date: Date.now() }]
    .sort((a, b) => b.score - a.score || a.elapsed - b.elapsed || a.skipped - b.skipped)
    .slice(0, 5)
  try {
    localStorage.setItem(key, JSON.stringify(records))
  } catch {
    /* Kiosk storage can be disabled. */
  }
}
