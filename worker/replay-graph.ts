import type { Pools } from '../src/draw.ts'
import type { PuzzleTree, Tree } from './replay.ts'

// Little-endian words: "DCB1", node count, four pool lengths, ordered roots,
// absolute edge offsets (including a final sentinel), then the edges.
export const graphMagic = 0x31424344
export const tiers = ['direct', 'double', 'narrow', 'triple'] as const
export const headerWords = 2 + tiers.length
export const moveBits = 12
export const squares = Array.from({ length: 64 }, (_, i) => 'abcdefgh'[i >> 3] + ((i & 7) + 1))

// Keep the same Tree interface and rules version as the JSON verifier. Only
// expose one ply at a time. Unplayed continuations stay in the data module.
export function readReplayGraph(data: ArrayBuffer): Pools<PuzzleTree> {
  const view = new DataView(data)
  const word = (index: number) => view.getUint32(index * 4, true)
  if (data.byteLength < headerWords * 4 || word(0) !== graphMagic)
    throw new Error('Invalid replay format')
  const nodes = word(1)
  const lengths = tiers.map((_, i) => word(2 + i))
  const offsets = headerWords + lengths.reduce((n, size) => n + size, 0)
  const edgeStart = offsets + nodes + 1
  const words = data.byteLength / 4
  if (edgeStart > words || word(offsets) !== edgeStart || word(offsets + nodes) !== words)
    throw new Error('Invalid replay size')

  function branch(id: number): Tree {
    const index = offsets + id - 2
    const start = word(index)
    const end = word(index + 1)
    if (start < edgeStart || start >= end || end > words) throw new Error('Invalid replay offsets')
    const moves: Tree = Object.create(null)
    for (let i = start; i < end; i++) {
      const edge = word(i)
      const uci = squares[(edge >>> 6) & 63] + squares[edge & 63]
      const child = edge >>> moveBits
      if (child === 0 || child === 1) moves[uci] = child
      else {
        if (child >= id) throw new Error('Invalid replay continuation')
        Object.defineProperty(moves, uci, { enumerable: true, get: () => branch(child) })
      }
    }
    return moves
  }

  // Draws track slot identity. Two boards can share a root and still be distinct.
  class Slot implements PuzzleTree {
    readonly shortest: number
    readonly #id: number

    constructor(root: number) {
      this.#id = root >>> 2
      this.shortest = root & 3
      if (this.#id < 2 || this.#id >= nodes + 2 || this.shortest === 0)
        throw new Error('Invalid replay root')
    }

    get moves() {
      return branch(this.#id)
    }
  }

  let cursor = headerWords
  const pool = (length: number) => Array.from({ length }, () => new Slot(word(cursor++)))
  return {
    direct: pool(lengths[0]),
    double: pool(lengths[1]),
    narrow: pool(lengths[2]),
    triple: pool(lengths[3]),
  }
}
