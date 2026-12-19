import { catalog, puzzles } from './puzzles.ts'
import { drawFrom } from './draw.ts'

export type Draw = (attempts: number) => string

export function createDraw(recent: readonly string[], random = Math.random): Draw {
  return drawFrom(catalog, recent, random)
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

export function startDeck(): Draw {
  const draw = createDraw(history.flat())
  const seen = new Set<string>()

  history.push([])
  if (history.length > memory) history.shift()
  return (attempts) => {
    const puzzle = draw(attempts)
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
}
