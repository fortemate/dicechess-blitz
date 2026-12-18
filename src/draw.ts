export type Pools<T> = { direct: T[]; double: T[]; narrow: T[]; triple: T[] }

export function drawFrom<T>(catalog: Pools<T>, recent: readonly T[], random: () => number) {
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

  const blocked = new Set(recent)
  const used = new Set<T>()
  const last = new Map<T[], T>()

  return (kings: number) => {
    const pool = opening[kings] ?? wave[(kings - opening.length) % wave.length]
    let remaining = pool.filter((p) => !used.has(p))
    if (remaining.length === 0) {
      // Refill only the exhausted tier. Never immediately return a skipped board.
      for (const p of pool) used.delete(p)
      remaining = pool.filter((p) => p !== last.get(pool))
    }
    const fresh = blocked.size ? remaining.filter((p) => !blocked.has(p)) : remaining
    const choices = fresh.length ? fresh : remaining
    const puzzle = choices[Math.floor(random() * choices.length)]
    used.add(puzzle)
    last.set(pool, puzzle)
    return puzzle
  }
}

// Mulberry32 gives both runtimes the same sequence, including seed 0.
// The seed determines puzzle order only. It is not a session credential.
export function seededDraw<T>(catalog: Pools<T>, seed: number) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('Invalid seed')
  let state = seed
  return drawFrom(catalog, [], () => {
    state = (state + 0x6d2b79f5) >>> 0
    let x = Math.imul(state ^ (state >>> 15), state | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 0x100000000
  })
}
