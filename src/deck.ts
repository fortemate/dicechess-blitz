import { catalog, puzzles } from './puzzles.ts'

// Difficulty advances only on a capture. Skipping draws from the same pool.
const { direct: D, double: M, narrow: N, triple: T } = catalog
const opening = [
  [D, D, D, D, M],
  [D, M, D, M, D],
  [M, D, N, D, M],
  [M, D, T, M, D],
  [M, N, M, D, M],
  [M, T, M, M, T],
].flat()
const wave = [D, M, N, M, D, M, T, D, M, T]

export type Draw = (kings: number) => string

export function createDraw(recent: readonly string[], random = Math.random): Draw {
  const blocked = new Set(recent)
  const used = new Set<string>()
  const last = new Map<string[], string>()

  return (kings) => {
    const pool = opening[kings] ?? wave[(kings - opening.length) % wave.length]
    let remaining = pool.filter((p) => !used.has(p))
    if (remaining.length === 0) {
      // Refill only the exhausted tier. Never immediately return a skipped board.
      for (const p of pool) used.delete(p)
      remaining = pool.filter((p) => p !== last.get(pool))
    }
    const fresh = remaining.filter((p) => !blocked.has(p))
    const choices = fresh.length ? fresh : remaining
    const puzzle = choices[Math.floor(random() * choices.length)]
    used.add(puzzle)
    last.set(pool, puzzle)
    return puzzle
  }
}

const storageKey = 'fortemate.blitz.recent-2'
const memory = 3

function readRecent(): string[][] {
  if (typeof window === 'undefined') return []
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    if (Array.isArray(saved))
      return saved
        .slice(-memory)
        .filter(Array.isArray)
        .map((run) => run.slice(-puzzles.length).filter((p) => puzzles.includes(p)))
  } catch {
    // Standalone games may have no browser storage.
  }
  return []
}

const history = readRecent()

// Previewing the opening does not count as starting a new run.
export function nextDeck() {
  const draw = createDraw(history.flat())
  const first = draw(0)
  const seen = new Set<string>()

  function remember(puzzle: string) {
    if (seen.has(puzzle)) return puzzle
    seen.add(puzzle)
    history[history.length - 1] = [...seen]
    try {
      localStorage.setItem(storageKey, JSON.stringify(history))
    } catch {
      // Keep using the session history when storage is disabled.
    }
    return puzzle
  }

  function start(): Draw {
    history.push([])
    if (history.length > memory) history.shift()
    remember(first)
    return (kings) => remember(draw(kings))
  }
  return { first, start }
}
