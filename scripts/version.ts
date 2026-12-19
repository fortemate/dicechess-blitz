import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

// The browser and the Worker must agree on draw order, move rules and scoring.
// A CSS-only deployment should not invalidate a run in progress.
const hash = createHash('sha256')
for (const path of [
  'src/puzzles.ts',
  'src/positions.json',
  'src/draw.ts',
  'src/daily.ts',
  'src/rules.ts',
  'src/score.ts',
  'src/game.ts',
  'src/recorded.ts',
  'worker/replay.ts',
  'worker/verify.ts',
  'scripts/compile-tree.ts',
  'scripts/build-trees.ts',
  'node_modules/@fortemate/dicechess-engine/package.json',
]) {
  hash.update(path).update(readFileSync(path))
}
export const replayVersion = hash.digest('hex')
