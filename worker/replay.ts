import { capturePoints, perfectPoints, type Score } from '../src/score.ts'

// A branch ends at a capture (1) or a dead end (0).
export type Tree = { [uci: string]: Tree | 1 | 0 }
export type PuzzleTree = { moves: Tree; shortest: number }

export function replay(next: (attempts: number) => PuzzleTree, actions: readonly string[]): Score {
  let score = 0
  let kings = 0
  let perfect = 0
  let missed = 0

  let puzzle = next(0)
  let current: Tree = puzzle.moves
  let moves = 0

  for (const action of actions) {
    if (!Object.hasOwn(current, action)) throw new Error('Invalid move: ' + action)
    const value = current[action]
    moves++
    if (value === 1) {
      const points = capturePoints(moves, puzzle.shortest)
      score += points
      kings++
      if (points === perfectPoints) perfect++
    } else if (value === 0) {
      missed++
    } else {
      current = value
      continue
    }
    puzzle = next(kings + missed)
    current = puzzle.moves
    moves = 0
  }

  return { score, kings, perfect, skipped: 0, missed }
}
