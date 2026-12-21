import test from 'node:test'
import assert from 'node:assert/strict'
import { packReplay } from '../scripts/pack-replay.ts'
import { readReplayGraph } from '../worker/replay-graph.ts'
import { replay, type PuzzleTree } from '../worker/replay.ts'
import { seededDraw } from '../src/draw.ts'

function pools(...direct: PuzzleTree[]) {
  return { direct, double: [], narrow: [], triple: [] }
}

const first: PuzzleTree = { moves: { a1a8: 1, h8h1: { b2b3: 0, c3d4: 1 } }, shortest: 1 }
const reordered: PuzzleTree = { moves: { h8h1: { c3d4: 1, b2b3: 0 }, a1a8: 1 }, shortest: 1 }

test('identical branches and roots share storage without merging draw slots', () => {
  const one = packReplay(pools(first))
  const two = packReplay(pools(first, reordered))
  assert.deepEqual(one, packReplay(pools(reordered)))
  assert.equal(two.byteLength, one.byteLength + 4)
  const catalog = readReplayGraph(two)
  assert.equal(catalog.direct.length, 2)
  assert.notEqual(catalog.direct[0], catalog.direct[1])
  const draw = seededDraw(catalog, 0)
  assert.notEqual(draw(0), draw(1))
})

test('continuations with the same moves but different outcomes stay distinct', () => {
  const other: PuzzleTree = { moves: { a1a8: 1, h8h1: { b2b3: 1, c3d4: 0 } }, shortest: 1 }
  const { direct } = readReplayGraph(packReplay(pools(first, other)))
  const next = (attempt: number) => direct[attempt % 2]
  assert.deepEqual(replay(next, ['h8h1', 'b2b3', 'h8h1', 'b2b3', 'a1a8']), {
    score: 5,
    kings: 2,
    perfect: 1,
    missed: 1,
    skipped: 0,
  })
  assert.equal(replay(next, ['h8h1']).missed, 0)
  for (const uci of ['a1a8q', 'a1a8\n', 'A1A8', 'h8h2', 'constructor', '__proto__']) {
    assert.throws(() => replay(next, [uci]), /Invalid move/)
  }
})

test('packing rejects unrepresentable moves, branches and solution lengths', () => {
  for (const move of ['a7a8q', 'a2a3x', 'a9a8', 'h1', 'A1b1']) {
    assert.throws(
      () => packReplay(pools({ moves: { [move]: 1 }, shortest: 1 })),
      /Unsupported replay move/,
    )
  }
  for (const shortest of [0, 4, 1.5]) {
    assert.throws(() => packReplay(pools({ ...first, shortest })), /Invalid shortest/)
  }
  assert.throws(() => packReplay(pools({ moves: { a1a8: {} }, shortest: 1 })), /Empty replay/)
})

test('incompatible and truncated modules fail at load time', () => {
  const data = packReplay(pools(first))
  assert.equal(new TextDecoder().decode(data.slice(0, 4)), 'DCB1')
  for (const end of [0, 8, data.byteLength - 4, data.byteLength - 1]) {
    assert.throws(() => readReplayGraph(data.slice(0, end)), /Invalid replay/)
  }
  new DataView(data).setUint8(3, '2'.charCodeAt(0))
  assert.throws(() => readReplayGraph(data), /Invalid replay format/)
})

test('a continuation is read only when played and cannot point to itself', () => {
  const data = packReplay(pools(first))
  const view = new DataView(data)
  // The first two edges belong to the child (ID 2), followed by the two root edges.
  // Corrupt the child only. The direct win must never visit that branch.
  const childEdge = data.byteLength - 4 * 4
  view.setUint32(childEdge, (2 << 12) | (view.getUint32(childEdge, true) & 4095), true)
  const [slot] = readReplayGraph(data).direct
  assert.equal(replay(() => slot, ['a1a8']).score, 3)
  assert.throws(() => replay(() => slot, ['h8h1']), /Invalid replay continuation/)
})
