import type { Pools } from '../src/draw.ts'
import type { PuzzleTree, Tree } from '../worker/replay.ts'
import { graphMagic, headerWords, moveBits, squares, tiers } from '../worker/replay-graph.ts'

const squareIds = new Map(squares.map((square, id) => [square, id]))

function moveCode(uci: string) {
  const from = squareIds.get(uci.slice(0, 2))
  const to = squareIds.get(uci.slice(2))
  if (from === undefined || to === undefined) throw new Error('Unsupported replay move: ' + uci)
  return from * 64 + to
}

export function packReplay(pools: Pools<PuzzleTree>) {
  const ids = new Map<string, number>()
  const offsets: number[] = []
  const edges: number[] = []

  // Assign IDs bottom up. Equal move sets with equal continuations share an ID,
  // even when the engine enumerated the legal moves in a different order.
  function intern(tree: Tree): number {
    const row = Object.entries(tree).map(([uci, value]) => {
      const child = value === 0 || value === 1 ? value : intern(value)
      return child * 2 ** moveBits + moveCode(uci)
    })
    if (!row.length) throw new Error('Empty replay branch')
    row.sort((a, b) => a - b)
    const key = row.join(',')
    const existing = ids.get(key)
    if (existing !== undefined) return existing
    // IDs 0 and 1 already mean miss and capture.
    const id = offsets.length + 2
    if (id >= 2 ** (32 - moveBits)) throw new Error('Replay graph exceeds 20-bit node IDs')
    ids.set(key, id)
    offsets.push(edges.length)
    edges.push(...row)
    return id
  }

  const lengths = tiers.map((tier) => pools[tier].length)
  const roots = tiers.flatMap((tier) =>
    pools[tier].map(({ moves, shortest }) => {
      if (!Number.isInteger(shortest) || shortest < 1 || shortest > 3)
        throw new Error('Invalid shortest capture')
      return intern(moves) * 4 + shortest
    }),
  )
  const edgeStart = headerWords + roots.length + offsets.length + 1
  const data = new ArrayBuffer((edgeStart + edges.length) * 4)
  const view = new DataView(data)
  let cursor = 0
  const write = (value: number) => view.setUint32(cursor++ * 4, value, true)
  write(graphMagic)
  write(offsets.length)
  lengths.forEach(write)
  roots.forEach(write)
  for (const offset of offsets) write(edgeStart + offset)
  write(edgeStart + edges.length)
  edges.forEach(write)
  return data
}
