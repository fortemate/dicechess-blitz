import test from 'node:test'
import assert from 'node:assert/strict'
import { replay } from '../worker/replay.ts'
import { compileTree } from '../scripts/compile-tree.ts'
import { catalog, homeExample } from '../src/puzzles.ts'

const tree = compileTree(homeExample)

test('replay scores a 1-move solution perfectly', () => {
  const score = replay(() => tree, ['f3f7'])
  assert.deepEqual(score, { score: 3, kings: 1, perfect: 1, skipped: 0 })
})

test('replay scores a 2-move solution with one penalty', () => {
  const score = replay(() => tree, ['b3b4', 'f3f7'])
  assert.deepEqual(score, { score: 2, kings: 1, perfect: 0, skipped: 0 })
})

test('replay scores a 3-move solution with two penalties', () => {
  const score = replay(() => tree, ['b3b4', 'c2a1', 'f3f7'])
  assert.deepEqual(score, { score: 1, kings: 1, perfect: 0, skipped: 0 })
})

test('skip draws at the same difficulty and each capture advances exactly once', () => {
  const calls: number[] = []
  const second = compileTree(catalog.direct[1])
  const score = replay(
    (kings) => {
      calls.push(kings)
      return calls.length === 2 ? second : tree
    },
    ['skip', 'g3c7', 'f3f7'],
  )
  assert.deepEqual(score, { score: 6, kings: 2, perfect: 2, skipped: 1 })
  assert.deepEqual(calls, [0, 0, 1, 2])
})

test('replay handles reset by returning to the puzzle root', () => {
  const score = replay(() => tree, ['b3b4', 'reset', 'f3f7'])
  assert.deepEqual(score, { score: 3, kings: 1, perfect: 1, skipped: 0 })
})

test('replay auto-resets on a dead end', () => {
  const score = replay(() => tree, ['f3f4', 'b3b4', 'c2a1', 'f3f7'])
  assert.deepEqual(score, { score: 3, kings: 1, perfect: 1, skipped: 0 })
})

test('replay rejects illegal moves, spent dice and inherited keys', () => {
  for (const actions of [['e2e4'], ['f3f4', 'f4f7'], ['constructor'], ['__proto__']]) {
    assert.throws(() => replay(() => tree, actions), /Invalid move/)
  }
})

test('replay does not mutate the tree', () => {
  const before = JSON.stringify(tree)
  replay(() => tree, ['b3b4', 'reset', 'f3f7'])
  assert.equal(JSON.stringify(tree), before)
})
