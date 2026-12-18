import { mkdir, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { catalog } from '../src/puzzles.ts'
import type { Pools } from '../src/draw.ts'
import type { PuzzleTree } from '../worker/replay.ts'
import { compileTree } from './compile-tree.ts'

// Preserve each pool's order. Each draw must select the same index as in the browser.
const trees: Pools<PuzzleTree> = {
  direct: catalog.direct.map(compileTree),
  double: catalog.double.map(compileTree),
  narrow: catalog.narrow.map(compileTree),
  triple: catalog.triple.map(compileTree),
}
const json = JSON.stringify(trees)
await mkdir('.cloudflare/replay', { recursive: true })
await writeFile('.cloudflare/replay/trees.json', json)
console.log('Replay trees:', json.length, 'bytes,', gzipSync(json).length, 'gzipped')
