import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { puzzles } from '../src/puzzles.ts'
import { candidate } from './candidate.ts'

async function streamCandidates() {
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity })
  let id = 0
  for await (const raw of input) {
    const row = { id: ++id, ...candidate(raw) }
    if (!process.stdout.write(JSON.stringify(row) + '\n')) await once(process.stdout, 'drain')
  }
}

function catalogReport() {
  const report = puzzles.map((dfen, index) => {
    const row = candidate(dfen)
    if ('rejected' in row) throw new Error('Unsupported catalog position ' + (index + 1))
    return { ...row, id: index + 1, dfen }
  })
  if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2))
  else
    console.table(
      report.map((row) => ({
        id: row.id,
        pieces: row.pieces,
        shortest: row.shortest,
        wins: row.wins,
        firstMoves: row.firstMoves,
        winningStarts: row.winningStarts,
        optimalStarts: row.optimalStarts,
        optimal: (row.optimalShare * 100).toFixed(1) + '%',
        deadEnds: row.deadEnds,
        tier: row.tier,
        dice: row.dice,
        optimalLines: row.optimalLines,
        orders: row.pieceOrders.join('/'),
        captures: row.capturePieces.join('/'),
        kingOpens: row.kingOpens,
      })),
    )
}

if (process.argv.includes('--stdin')) await streamCandidates()
else catalogReport()
