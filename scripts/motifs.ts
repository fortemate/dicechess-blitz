import { cells, squares } from '../src/rules.ts'

export function motifs(
  dfen: string,
  lines: string[][],
): {
  optimalLines: number
  pieceOrders: string[]
  capturePieces: string[]
} {
  if (lines.length === 0) {
    return { optimalLines: 0, pieceOrders: [], capturePieces: [] }
  }

  const minLen = Math.min(...lines.map((l) => l.length))
  const shortest = lines.filter((l) => l.length === minLen)

  const pieceOrdersSet = new Set<string>()
  const capturePiecesSet = new Set<string>()

  for (const line of shortest) {
    const board = cells(dfen)
    const order: string[] = []
    for (const uci of line) {
      const fromIdx = squares.indexOf(uci.slice(0, 2))
      const toIdx = squares.indexOf(uci.slice(2, 4))
      const piece = board[fromIdx]
      order.push(piece.toUpperCase())
      board[toIdx] = piece
      board[fromIdx] = ' '
    }
    pieceOrdersSet.add(order.join(''))
    const last = order.at(-1)
    if (last) capturePiecesSet.add(last)
  }

  return {
    optimalLines: shortest.length,
    pieceOrders: [...pieceOrdersSet].sort((a, b) => a.localeCompare(b, 'en')),
    capturePieces: [...capturePiecesSet].sort((a, b) => a.localeCompare(b, 'en')),
  }
}
