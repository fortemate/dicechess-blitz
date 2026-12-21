import type { MoveTree } from '@fortemate/dicechess-engine'
import { position, cells, squares } from '../src/rules.ts'

// Follow the original turn tree. The opposing king stays put until captured,
// so looking at each destination is sufficient, even when dice remain.
export function analyze(dfen: string, onWin?: (line: string[]) => void) {
  const pos = position(dfen)
  const board = cells(dfen)
  const pieces = board.filter((c) => c !== ' ').length
  const target = squares[board.indexOf(dfen.split(' ')[1] === 'w' ? 'k' : 'K')]
  const firstMoves = Object.keys(pos.moves).length
  const path: string[] = []
  let wins = 0
  let deadEnds = 0
  let hasPromotion = false

  // Return the shortest win below this move while counting every terminal path.
  function subtree(move: string, moves: MoveTree, depth: number): number {
    if (onWin) path[depth - 1] = move
    if (move.length > 4) hasPromotion = true
    if (move.slice(2, 4) === target) {
      onWin?.(path.slice(0, depth))
      wins++
      return depth
    }
    const keys = Object.keys(moves)
    if (!keys.length) deadEnds++
    let best = Infinity
    for (const key of keys) {
      best = Math.min(best, subtree(key, moves[key], depth + 1))
    }
    return best
  }

  const starts = Object.keys(pos.moves)
    .map((move) => subtree(move, pos.moves[move], 1))
    .filter(Number.isFinite)
  const shortest = starts.length ? Math.min(...starts) : 0
  const winningStarts = starts.length
  const optimalStarts = starts.filter((depth) => depth === shortest).length
  return {
    pieces,
    shortest,
    wins,
    firstMoves,
    winningStarts,
    optimalStarts,
    deadEnds,
    hasPromotion,
  }
}
