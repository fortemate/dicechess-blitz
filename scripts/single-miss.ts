import { DiceChess } from '@fortemate/dicechess-engine'
import { analyze } from './analyze.ts'

type Roll = { dice: string; moves: readonly string[] }
const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

// Replay from the initial position, including forced passes. Return the one-based
// ply only for a complete game with exactly one missed roll across both sides.
export function singleMiss(rolls: readonly Roll[]): number | undefined {
  let board = start
  let missed: number | undefined
  for (const [index, { dice, moves }] of rolls.entries()) {
    const white = index % 2 === 0
    if (!(white ? /^[PNBRQK]{3}$/ : /^[pnbrqk]{3}$/).test(dice)) return
    const dfen = board + ' ' + dice
    const after = DiceChess.applyTurn(dfen, moves)
    if (!after) return
    if (!after.split(' ')[0].includes(white ? 'k' : 'K')) {
      return index === rolls.length - 1 ? missed : undefined
    }
    // Multiple winning paths on the same roll still represent one opportunity.
    if (moves.length && analyze(dfen).wins > 0) {
      if (missed !== undefined) return
      missed = index + 1
    }
    board = after
  }
  return undefined
}
