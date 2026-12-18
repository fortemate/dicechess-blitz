import type { MoveTree } from '@fortemate/dicechess-engine'
import { position, shortestCapture, blackKingSquare } from '../src/rules.ts'
import type { PuzzleTree, Tree } from '../worker/replay.ts'

// White moves throughout the roll, so the target square stays fixed.
function compileMoves(moves: MoveTree, target: string): Tree {
  const result: Tree = {}
  for (const uci of Object.keys(moves)) {
    if (uci.slice(2, 4) === target) {
      result[uci] = 1
    } else if (Object.keys(moves[uci]).length === 0) {
      result[uci] = 0
    } else {
      result[uci] = compileMoves(moves[uci], target)
    }
  }
  return result
}

export function compileTree(dfen: string): PuzzleTree {
  const pos = position(dfen)
  const shortest = shortestCapture(pos)
  return { moves: compileMoves(pos.moves, blackKingSquare(dfen)), shortest }
}
