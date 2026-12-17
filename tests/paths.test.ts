import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { winningLines } from '../src/rules.ts'

test('king on a8 with knight a4 and rook a1 yields four paths', () => {
  const result = winningLines('k7/8/8/8/N7/8/8/R1K5 w - - 0 1 RNP')
  const expected = [
    ['a4b2', 'a1a8'],
    ['a4b6', 'a1a8'],
    ['a4c3', 'a1a8'],
    ['a4c5', 'a1a8'],
  ]
  const normalize = (lines: string[][]) => lines.map((p) => p.join(',')).sort()
  assert.deepEqual(normalize(result), normalize(expected))
})

test('king on e8 with knight a4 and rook a1 has no winning paths', () => {
  const result = winningLines('4k3/8/8/8/N7/8/8/R1K5 w - - 0 1 RNP')
  assert.deepEqual(result, [])
})

test('king on e8 with roll RNR yields four three-move paths', () => {
  const result = winningLines('4k3/8/8/8/N7/8/8/R1K5 w - - 0 1 RNR')
  const expected = [
    ['a4b2', 'a1a8', 'a8e8'],
    ['a4b6', 'a1a8', 'a8e8'],
    ['a4c3', 'a1a8', 'a8e8'],
    ['a4c5', 'a1a8', 'a8e8'],
  ]
  const normalize = (lines: string[][]) => lines.map((p) => p.join(',')).sort()
  assert.deepEqual(normalize(result), normalize(expected))
})
