import { compareRuns, validResult, type Entry, type Result } from './game.ts'

export type Standing = Entry & { name: string }
const key = 'fortemate.blitz.booth-1'

export function nickname(input: string) {
  const clean = input
    .normalize('NFKC')
    .replaceAll(/[^\p{L}\p{M}\p{N} _-]/gu, '')
    // Removing a separator can bring a letter and a combining mark together.
    .normalize('NFKC')
    .trim()
  return Array.from(clean.replaceAll(/ +/g, ' ')).slice(0, 12).join('').trim()
}

// Use the venue's calendar, including daylight-saving boundaries.
export function localDay(date: number) {
  const d = new Date(date)
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-')
}

function validName(name: string) {
  return (
    typeof name === 'string' && (nickname(name) === name || /^Guest #[1-6]$/.test(name)) && !!name
  )
}

function load(): Standing[] {
  try {
    const rows = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (Array.isArray(rows))
      return rows
        .filter((r) => r && validName(r.name) && Number.isFinite(r.date) && validResult(r))
        .sort(compareRuns)
        .slice(0, 5)
  } catch {
    // The local file can run with storage disabled.
  }
  return []
}

export class DailyBoard {
  private rows = load()

  private save(rows: Standing[]) {
    this.rows = rows
    try {
      localStorage.setItem(key, JSON.stringify(rows))
    } catch {
      // Keep using the in-memory table for this session.
    }
  }

  today(date = Date.now()): readonly Standing[] {
    const day = localDay(date)
    const current = this.rows.filter((row) => localDay(row.date) === day)
    if (current.length !== this.rows.length) this.save(current)
    return this.rows
  }

  guest() {
    const taken = new Set(this.today().map((row) => row.name))
    let i = 1
    while (taken.has('Guest #' + i)) i++
    return 'Guest #' + i
  }

  submit(name: string, result: Result, date = Date.now()) {
    if (!validName(name) || !validResult(result)) return
    const others = this.today(date)
    const previous = others.find((row) => row.name.toLowerCase() === name.toLowerCase())
    if (previous && compareRuns(previous, result) <= 0) return
    const entry = { ...result, name, date }
    const next = [...others.filter((row) => row !== previous), entry].sort(compareRuns).slice(0, 5)
    this.save(next)
    const index = next.indexOf(entry)
    return index < 0 ? undefined : index + 1
  }
}
