import { analyze } from './analyze.ts'
import { difficulty } from './difficulty.ts'
import { kingOpensLine } from './clearance.ts'
import { motifs } from './motifs.ts'

function validRank(rank: string) {
  return (
    /^[prnbqkPRNBQK1-8]+$/.test(rank) &&
    !/\d\d/.test(rank) &&
    rank.replace(/[1-8]/g, (n) => ' '.repeat(Number(n))).length === 8
  )
}

// The home board is always White to move. Flipping ranks preserves pawn direction
// when we swap colours. Only the arrangement and actual roll enter a candidate.
function normalize(raw: string) {
  const fields = raw.trim().split(/\s+/)
  const [board, side, rights, ep, half, full, roll] = fields
  const ranks = board.split('/')
  if (
    fields.length !== 7 ||
    !/^[wb]$/.test(side) ||
    !/^\d+$/.test(half) ||
    !/^\d+$/.test(full) ||
    !/^[PNBRQK]{3}$/i.test(roll) ||
    ranks.length !== 8 ||
    !ranks.every(validRank) ||
    /p/i.test(ranks[0] + ranks[7]) ||
    board.split('K').length !== 2 ||
    board.split('k').length !== 2
  )
    return 'invalid-dfen'
  if (rights !== '-' || ep !== '-') return 'special-rights'
  const layout =
    side === 'w'
      ? board
      : ranks
          .toReversed()
          .join('/')
          .replace(/[a-z]/gi, (c) => (c.toUpperCase() === c ? c.toLowerCase() : c.toUpperCase()))
  const dice = roll
    .toUpperCase()
    .split('')
    .sort((a, b) => a.localeCompare(b, 'en'))
    .join('')
  const mirror = layout
    .split('/')
    .map((rank) => rank.split('').toReversed().join(''))
    .join('/')
  return { dfen: layout + ' w - - 0 1 ' + dice, boardKey: layout < mirror ? layout : mirror, dice }
}

export function candidate(raw: string) {
  const puzzle = normalize(raw)
  if (typeof puzzle === 'string') return { rejected: puzzle }
  const { dfen, boardKey, dice } = puzzle
  const lines: string[][] = []
  const metrics = analyze(dfen, (line) => lines.push(line))
  if (metrics.hasPromotion) return { rejected: 'promotion' }
  if (!metrics.shortest) return { rejected: 'no-win' }
  const patterns = motifs(dfen, lines, metrics.shortest)
  if (metrics.shortest === 1 && patterns.capturePieces.includes('K')) {
    return { rejected: 'immediate-king-capture' }
  }
  return {
    dfen,
    boardKey,
    dice,
    distinctFaces: new Set(dice).size,
    ...metrics,
    ...patterns,
    kingOpens: kingOpensLine(dfen, lines, metrics.shortest),
    optimalShare: metrics.optimalStarts / metrics.firstMoves,
    tier: difficulty(metrics),
  }
}
