import { capturePoints, perfectPoints, type Score } from '../src/score.ts'

// A branch ends at a capture (1) or a dead end (0).
export type Tree = { [uci: string]: Tree | 1 | 0 }
export type PuzzleTree = { moves: Tree; shortest: number }

export function replay(next: (kings: number) => PuzzleTree, actions: readonly string[]): Score {
  let score = 0
  let kings = 0
  let perfect = 0
  let skipped = 0

  let puzzle = next(kings)
  let current: Tree = puzzle.moves
  let moves = 0

  function reset() {
    current = puzzle.moves
    moves = 0
  }

  for (const action of actions) {
    if (action === 'reset') {
      reset()
      continue
    }
    if (action === 'skip') {
      skipped++
      puzzle = next(kings)
      reset()
      continue
    }
    if (!Object.hasOwn(current, action)) throw new Error('Invalid move: ' + action)
    const value = current[action]
    moves++
    if (value === 1) {
      const points = capturePoints(moves, puzzle.shortest)
      score += points
      kings++
      if (points === perfectPoints) perfect++
      puzzle = next(kings)
      reset()
    } else if (value === 0) {
      reset()
    } else {
      current = value
    }
  }

  return { score, kings, perfect, skipped }
}
