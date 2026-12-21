import { catalog, puzzles } from '../puzzles.ts'
import replays from './replays.json' with { type: 'json' }

// The narrow pool also needs two moves. Keep the same order as the scored deck.
const firstDouble = catalog.direct.length
const firstTriple = firstDouble + catalog.double.length + catalog.narrow.length
export const groups = [
  { start: 0, end: firstDouble, columns: 30, color: '#8de6ca', label: '1 move' },
  { start: firstDouble, end: firstTriple, columns: 30, color: '#bbabff', label: '2 moves' },
  { start: firstTriple, end: puzzles.length, columns: 40, color: '#ffda56', label: '3 moves' },
]

export function boardIndex(hash: string) {
  if (!/^#[1-9]\d*$/.test(hash)) return undefined
  const n = Number(hash.slice(1))
  return n <= puzzles.length ? n - 1 : undefined
}

export function gameHistory(index: number) {
  // A public replay ID and a one-based half-move. DiceChess.com groups a pair
  // of turns under one number, with White on the left and Black on the right.
  const [id, ply] = replays[index]
  const turn = Number(ply)
  return {
    url: 'https://dicechess.com/game-history/' + id,
    move: Math.ceil(turn / 2),
    color: turn % 2 ? 'White' : 'Black',
  }
}

// Keep the example's route stable. The catalog test checks the actual opening.
export const queenIndex = 2369 - 1
