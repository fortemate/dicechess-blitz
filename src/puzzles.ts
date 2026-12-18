import positions from './positions.json' with { type: 'json' }
import { squares } from './rules.ts'

// A compact notation for authored puzzles: dice, then piece + square.
// Upper case moves. The black king is the target.
export function puzzle(row: string) {
  const [dice, ...pieces] = row.split(' ')
  const board = new Map<string, string>()
  for (const entry of pieces) {
    const square = entry.slice(1)
    if (!squares.includes(square) || board.has(square))
      throw new Error('Invalid square: ' + entry + ' in ' + row)
    board.set(square, entry[0])
  }
  const ranks = Array.from({ length: 8 }, (_, rank) =>
    squares
      .slice(rank * 8, rank * 8 + 8)
      .map((s) => board.get(s) ?? '.')
      .join('')
      .replace(/\.+/g, (m) => String(m.length)),
  )
  return ranks.join('/') + ' w - - 0 1 ' + dice
}

// The home illustration and its f3–f7 arrow always use the original rook example.
const exampleRow = 'RNP ra8 pb7 kf7 pg6 nc5 Pd4 bh4 Pb3 Rf3 Nc2 Pg2 Kb1'
export const homeExample = puzzle(exampleRow)

// The original puzzles come first in each pool. The additions contain only
// board placement and the roll at the start of a winning turn.
export const catalog = {
  direct: [
    exampleRow,
    'BNP kc7 rb8 pd7 nf6 Bg3 Pe4 Ph2 Ka2 Nb3',
    'NPR kg6 nf8 pa6 pe6 Ne5 Ra2 Pd3 pb5 Kc1',
    'PRB kc6 nb7 pf6 Rc2 Pb5 Bd2 Ke1 ph5 Pg3',
    'QPB kb6 pe6 pd7 nf5 Qg1 Be3 Pd2 Ka2',
    'BNR kb8 pc7 ra6 Nf5 Rb3 Bc4 Kg2 pf6',
    'PPN kg6 Pf5 Ne2 pc6 ph6 Kc2 Pd3',
    'NBR kd6 pe7 bc5 Rg2 Bg3 Ne4 Kb1 pb5',
    'QRN kh6 pb6 nf7 Qc1 Rc3 Ng2 Kb2 pe5',
    'NBN kb5 pe6 ph6 Nd4 Bf1 Kf2 ra7 pg5',
    'PNR ka7 Nb5 Ra2 Pa4 Kf2 pb7 nf5',
  ]
    .map(puzzle)
    .concat(positions.direct),
  double: [
    'NRP ke7 qb8 pb7 Ne5 Re2 Pc2 Kc1 ph5 pf6',
    'RRN kg7 na6 pc6 Rd3 Nb1 Kb2 pe4 pc2',
    'NNP kf6 ng8 pb6 ph4 Nd2 Kb1 Pf2 Pg3',
    'RNB kc8 bb7 pg6 Rc1 Bc5 Nd2 Kh2 pa6 nf6',
    'NNR kg6 pf6 na5 Nd3 Ra1 Ke2 pg5',
    'QNP kf7 pf5 pe7 nc6 Qb3 Nd5 Pa2 Kd1',
    'BBB kf7 Bc2 pb6 nd6 Kb2 pf5',
    'NRN kh7 pd6 bg6 Nh5 Rh1 Kf2 pe5',
    'BBN ka5 pc6 pg7 Be1 Nc3 Kf2',
    'NNB ke7 pf6 pb5 Nc3 Ba4 Ke1',
    'RBB kh6 rb5 pb7 Bc1 Re3 Kb2 pd6',
  ]
    .map(puzzle)
    .concat(positions.double),
  narrow: [
    'BBR kc7 pd6 ra6 Be1 Re2 Ka2 ph6 nf7',
    'BNB kg7 pe5 pb5 Nb4 Bc1 Ka2 rg8',
    'RRB kc7 ph5 nb5 Rf2 Bf5 Kb2 pb6',
    'BRR kb7 pd6 nf5 Rg2 Bg4 Kd1 pf7',
    'RRP kd7 pc5 bg6 Rh3 Ph5 Kb1 pf7',
    'NRR kb7 pd5 pc6 Rg2 Ng5 Kc1',
  ]
    .map(puzzle)
    .concat(positions.narrow),
  triple: ['RNR ke8 Na4 Ra1 Kc1', 'NNN ke5 Nb1 Ke2 ph6 pf7 rd7']
    .map(puzzle)
    .concat(positions.triple),
}
export const puzzles = Object.values(catalog).flat()
