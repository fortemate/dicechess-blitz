import { cells, squares } from '../src/rules.ts'

// A stationary slider captures on its original ray. The king need not be the
// only blocker: both earlier moves can be needed to open the same line.
function between(from: number, king: number, to: number) {
  const dx = (to % 8) - (from % 8)
  const dy = Math.floor(to / 8) - Math.floor(from / 8)
  const x = (king % 8) - (from % 8)
  const y = Math.floor(king / 8) - Math.floor(from / 8)
  const projection = x * dx + y * dy
  return dx * y === dy * x && projection > 0 && projection < dx * dx + dy * dy
}

export function kingOpensLine(dfen: string, lines: string[][], shortest: number) {
  if (shortest < 2 || !dfen.split(' ')[6].includes('K')) return false
  const board = cells(dfen)
  const king = board.indexOf('K')
  const target = board.indexOf('k')
  return lines.some((line) => {
    if (line.length !== shortest) return false
    const origin = line[shortest - 1].slice(0, 2)
    const slider = squares.indexOf(origin)
    if (!'RBQ'.includes(board[slider]) || !between(slider, king, target)) return false
    // A legal final capture proves the file, rank or diagonal is clear.
    return (
      line.some((m) => m.slice(0, 2) === squares[king]) &&
      !line.some((m) => m.slice(2, 4) === origin)
    )
  })
}
