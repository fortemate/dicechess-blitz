import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { candidate } from '../scripts/candidate.ts'
import { motifs } from '../scripts/motifs.ts'
import { puzzles } from '../src/puzzles.ts'
import { cells, position, squares, step, winningLines } from '../src/rules.ts'
import { compileTree } from '../scripts/compile-tree.ts'

const adjacent = '8/8/8/8/3k4/3K4/8/8 w - - 0 1 KNP'
const rook = '8/8/8/8/R2k4/3K4/8/8 w - - 0 1 RNP'
const twoSteps = '8/8/8/8/3k4/8/3K4/8 w - - 0 1 KKN'
const clearance = '4k3/8/8/4N3/8/4K3/8/4R3 w - - 0 1 KNR'

function accepted(raw: string) {
  const row = candidate(raw)
  if ('rejected' in row) assert.fail(row.rejected)
  return row
}

test('exclude any immediate king-on-king capture, even if another piece also wins', () => {
  for (const raw of [
    adjacent,
    adjacent.replace('w - - 0 1 KNP', 'b - - 0 1 knp'),
    rook.replace('RNP', 'KRN'),
  ]) {
    assert.deepEqual(candidate(raw), { rejected: 'immediate-king-capture' })
  }
  // The roll matters. Adjacent kings alone do not rule out a puzzle.
  assert.deepEqual(accepted(rook).capturePieces, ['R'])
})

test('the king can take two steps or clear the rook file on a three-piece roll', () => {
  const march = accepted(twoSteps)
  assert.equal(march.shortest, 2)
  assert.deepEqual(march.pieceOrders, ['KK'])
  assert.equal(march.kingOpens, false)
  const triple = accepted(clearance)
  assert.equal(triple.shortest, 3)
  assert.equal(triple.distinctFaces, 3)
  assert.equal(triple.kingOpens, true)
  assert.deepEqual(triple.pieceOrders, ['KNR', 'NKR'])
  assert.deepEqual(triple.capturePieces, ['R'])
  for (const row of [march, triple]) {
    assert.equal(compileTree(row.dfen).shortest, row.shortest)
  }
})

test('orientation and mirror keys preserve actual dice and ignore counters', () => {
  assert.deepEqual(accepted('4r3/8/4k3/8/4n3/8/8/4K3 b - - 7 11 rkn'), accepted(clearance))
  const mirror = accepted('3k4/8/8/3N4/8/3K4/8/3R4 w - - 0 1 RNK')
  assert.equal(mirror.boardKey, accepted(clearance).boardKey)
  assert.equal(mirror.kingOpens, true)
  assert.equal(accepted(twoSteps.replace('KKN', 'KKK')).boardKey, accepted(twoSteps).boardKey)
})

test('a roll with a king need not use the king on a shortest line', () => {
  const row = accepted('k7/8/8/8/8/8/8/R1K5 w - - 0 1 KRK')
  assert.deepEqual(row.pieceOrders, ['R'])
  assert.equal(row.kingOpens, false)
  assert.equal(row.optimalLines, 1)
  assert.ok(row.wins > row.optimalLines)
})

function streamRows(input: string[]) {
  const p = spawnSync(process.execPath, ['scripts/report.ts', '--stdin'], {
    input: input.join('\n'),
    encoding: 'utf8',
  })
  assert.equal(p.status, 0, p.stderr)
  return p.stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
}

test('streamed rows keep source order and reject invalid and unsupported candidates', () => {
  const input = [
    rook,
    'bad',
    clearance.replace(' - - ', ' K - '),
    clearance.replace(' - - ', ' - e3 '),
    '7k/P7/8/8/8/8/8/K7 w - - 0 1 PNN',
    '4k3/8/8/8/N7/8/8/R1K5 w - - 0 1 RNP',
    clearance,
  ]
  const rows = streamRows(input)
  assert.deepEqual(
    rows.map((row) => row.id),
    [1, 2, 3, 4, 5, 6, 7],
  )
  assert.deepEqual(
    rows.map((row) => row.rejected ?? row.tier),
    ['direct', 'invalid-dfen', 'special-rights', 'special-rights', 'promotion', 'no-win', 'triple'],
  )
})

test('a roll with 167,939 winning paths yields a result and leaves the stream open', () => {
  // Synthetic stress case with 31 knights and eight immediate captures.
  const manyKnights =
    '1N1N1N1N/N1N1N1N1/1N1N1N1N/N1NkN1N1/1N1N1N1N/N1N1N1N1/1N1N1N1N/N1N1N2K w - - 0 1 NNN'
  const rows = streamRows([rook, manyKnights, rook])
  assert.deepEqual(
    rows.map(({ id, wins, shortest, optimalLines }) => [id, wins, shortest, optimalLines]),
    [
      [1, 1, 1, 1],
      [2, 167_939, 1, 8],
      [3, 1, 1, 1],
    ],
  )
  assert.deepEqual(rows[1].pieceOrders, ['N'])
  assert.deepEqual(rows[1].capturePieces, ['N'])
})

test('all shortest mover orders match independent engine replay, including repeated pieces', () => {
  for (const dfen of [...puzzles, rook, twoSteps, clearance]) {
    const lines = winningLines(dfen)
    const min = Math.min(...lines.map((line) => line.length))
    const optimal = lines.filter((line) => line.length === min)
    const orders = optimal.map((line) => {
      let p = position(dfen)
      return line
        .map((move) => {
          const piece = cells(p.dfen)[squares.indexOf(move.slice(0, 2))]
          p = step(p, move)
          return piece
        })
        .join('')
    })
    const row = accepted(dfen)
    assert.equal(row.optimalLines, optimal.length)
    assert.deepEqual(row.pieceOrders, [...new Set(orders)].sort())
    assert.deepEqual(row.capturePieces, [...new Set(orders.map((order) => order.slice(-1)))].sort())
  }
  assert.deepEqual(motifs(adjacent, [], 0), { optimalLines: 0, pieceOrders: [], capturePieces: [] })
})

test('diagonal clearances and repeated king moves are different motifs', () => {
  for (const slider of ['B', 'Q']) {
    const row = accepted(`7k/8/8/8/3K4/8/8/${slider}7 w - - 0 1 ${slider}KP`)
    assert.equal(row.kingOpens, true)
    assert.deepEqual(row.pieceOrders, ['K' + slider])
  }
  const march = accepted('8/8/8/8/3k4/8/8/3K4 w - - 0 1 KKK')
  assert.equal(march.kingOpens, false)
  assert.deepEqual(march.pieceOrders, ['KKK'])
  assert.deepEqual(march.capturePieces, ['K'])
})
