import { DiceChess, type MoveTree } from '@fortemate/dicechess-engine'

export type Position = { dfen: string; moves: MoveTree }
export function position(dfen: string): Position {
  return { dfen, moves: DiceChess.getLegalTurnTree(dfen) }
}
export function step(from: Position, uci: string): Position {
  // Remain in the original turn tree: fresh move lists can admit illegal prefixes.
  if (!Object.hasOwn(from.moves, uci)) throw new Error('Move outside the turn')
  const dfen = DiceChess.applyMove(from.dfen, uci.slice(0, 2), uci.slice(2, 4), uci[4])
  if (!dfen) throw new Error('Engine could not play ' + uci)
  return { dfen, moves: from.moves[uci] }
}
export function captured(p: Position) {
  return !p.dfen.split(' ')[0].includes('k')
}

export function winningLines(dfen: string): string[][] {
  const wins: string[][] = []
  function visit(p: Position, line: string[]) {
    if (captured(p)) {
      wins.push(line)
      return
    }
    for (const move of Object.keys(p.moves)) {
      visit(step(p, move), [...line, move])
    }
  }
  visit(position(dfen), [])
  return wins
}

export const files = 'abcdefgh'
export const squares = Array.from({ length: 64 }, (_, i) => files[i % 8] + (8 - Math.floor(i / 8)))
export function cells(dfen: string): string[] {
  return dfen
    .split(' ')[0]
    .replaceAll('/', '')
    .replace(/[1-8]/g, (n) => ' '.repeat(+n))
    .split('')
}
