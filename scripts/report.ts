import { analyze } from './analyze.ts'
import { difficulty } from './difficulty.ts'
import { puzzles } from '../src/puzzles.ts'

const report = puzzles.map((dfen, index) => {
  const metrics = analyze(dfen)
  return {
    id: index + 1,
    dfen,
    ...metrics,
    optimalShare: metrics.optimalStarts / metrics.firstMoves,
    tier: difficulty(metrics),
  }
})
if (process.argv.includes('--json')) {
  console.log(JSON.stringify(report, null, 2))
} else {
  console.table(
    report.map(
      ({
        id,
        pieces,
        shortest,
        wins,
        firstMoves,
        winningStarts,
        optimalStarts,
        optimalShare,
        deadEnds,
        tier,
      }) => ({
        id,
        pieces,
        shortest,
        wins,
        firstMoves,
        winningStarts,
        optimalStarts,
        optimal: (optimalShare * 100).toFixed(1) + '%',
        deadEnds,
        tier,
      }),
    ),
  )
}
