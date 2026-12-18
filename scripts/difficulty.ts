import type { analyze } from './analyze.ts'

// A structural proxy, not a prediction of human solving time.
// Split narrow two-move puzzles from the others so every run gets the same mix.
export function difficulty(a: ReturnType<typeof analyze>) {
  if (a.hasPromotion || !a.shortest) throw new Error('Unsupported or unsolvable puzzle')
  if (a.shortest === 1) return 'direct'
  if (a.shortest === 3) return 'triple'
  return a.optimalStarts * 12 <= a.firstMoves ? 'narrow' : 'double'
}
