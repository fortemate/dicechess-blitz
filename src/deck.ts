import { catalog } from './puzzles.ts'

// Each five-puzzle block has a fixed mix. Even partial runs face the same
// progression. Both double and narrow need two moves, with fewer optimal
// starts in the narrow pool.
const { direct: D, double: M, narrow: N, triple: T } = catalog
const stages = [
  [D, D, D, D, M],
  [D, M, D, M, D],
  [M, D, N, D, M],
  [M, D, T, M, D],
  [M, N, M, D, M],
  [M, T, M, M, T],
].flat()
export const deckSize = stages.length
const memory = 3
const storageKey = 'fortemate.blitz.recent-1'

export function drawDeck(recent: readonly string[], random = Math.random) {
  const blocked = new Set(recent)
  const pools = new Map<string[], string[]>()
  for (const tier of new Set(stages)) {
    const fresh = tier.filter((p) => !blocked.has(p))
    // Corrupt or outdated history must never leave a slot empty.
    const count = stages.filter((s) => s === tier).length
    pools.set(tier, fresh.length >= count ? fresh : [...tier])
  }
  return stages.map((tier) => {
    const choices = pools.get(tier)!
    return choices.splice(Math.floor(random() * choices.length), 1)[0]
  })
}

function readRecent(): string[] {
  if (typeof window === 'undefined') return []
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    if (Array.isArray(saved) && saved.every((item) => typeof item === 'string'))
      return saved.slice(-memory * deckSize)
  } catch {
    // Standalone games may have no browser storage.
  }
  return []
}

let recent = readRecent()

export function nextDeck() {
  return drawDeck(recent)
}

export function remember(deck: readonly string[]) {
  recent = [...recent, ...deck].slice(-memory * deckSize)
  try {
    localStorage.setItem(storageKey, JSON.stringify(recent))
  } catch {
    // Keep the no-repeat window in memory for the rest of the session.
  }
}
