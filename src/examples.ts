import { homeExample } from './puzzles.ts'
import { cells, position, squares, step } from './rules.ts'

// Pin the two catalog layouts, not their indices. Reordering the draw must
// never change the meaning of the hints or the path of a teaching arrow.
function example(opening: string, script: [string, string, string][]) {
  const dice = [...opening.split(' ')[6]]
  const used = new Set<number>()
  let turn = position(opening)
  const moves = script.map(([uci, pick, aim]) => {
    const pieces = cells(turn.dfen)
    const from = uci.slice(0, 2)
    const to = uci.slice(2)
    const mover = pieces[squares.indexOf(from)]
    // As in play, the leftmost matching die stays available for the next move.
    const active = dice.findLastIndex((face, i) => face === mover && !used.has(i))
    const available = new Set(
      Object.keys(turn.moves).map((m) => pieces[squares.indexOf(m.slice(0, 2))]),
    )
    const roll = dice.map((face, i) => ({
      face,
      used: used.has(i),
      blocked: !available.has(face),
      active: i === active,
    }))
    used.add(active)
    turn = step(turn, uci)
    return { from, to, mover, roll, pieces, pick, aim }
  })
  return { opening, moves }
}

export const examples = [
  example(homeExample, [['f3f7', 'Tap the white rook.', 'Tap the black king.']]),
  example('8/1pp2k2/4p1pp/p3P2P/3Q1P1P/K1N5/P7/8 w - - 0 1 BQQ', [
    ['d4d7', 'Two queen dice.', 'Move the queen.'],
    ['d7f7', 'Same queen again!', 'Take the king.'],
  ]),
  example('rn1k1b2/pp3pp1/4p3/1b2r2p/8/2P1P3/P1PBpPPP/2RQKB1R w - - 0 1 BQR', [
    ['c1b1', 'Move the rook.', 'Make room.'],
    ['d2c1', 'Now the bishop.', 'Free the queen.'],
    ['d1d8', 'The way is clear!', 'Take the king.'],
  ]),
]

export type ExampleMove = (typeof examples)[number]['moves'][number]
