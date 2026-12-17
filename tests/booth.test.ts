import test from 'node:test'
import assert from 'node:assert/strict'
import { DailyBoard, nickname } from '../src/booth.ts'
import type { Result } from '../src/game.ts'

function run(kings: number): Result {
  return { score: 3 * kings, kings, perfect: kings, skipped: 0, elapsed: 60000, reason: 'time' }
}

test('booth standings keep one best run per nickname and use game tie-breakers', () => {
  const board = new DailyBoard()
  assert.equal(board.submit('Zero', run(0)), undefined)
  assert.equal(board.submit('Ada', run(1)), 1)
  assert.equal(board.submit('ada', run(2)), 1)
  assert.equal(board.submit('ADA', run(1)), undefined)
  assert.equal(board.submit('Other', { ...run(2), kings: 3, perfect: 1 }), 1)
  for (const name of ['One', 'Two', 'Three', 'Four']) board.submit(name, run(1))
  assert.deepEqual(
    board.today().map((r) => r.name),
    ['Other', 'ada', 'One', 'Two', 'Three'],
  )
})

test('reset at local midnight and count a run on its finish date', () => {
  const board = new DailyBoard()
  const midnight = new Date(2027, 0, 4).getTime()
  board.submit('Yesterday', run(8), midnight - 1)
  assert.equal(board.today(midnight - 1).length, 1)
  assert.equal(board.submit('Today', run(1), midnight), 1)
  assert.deepEqual(
    board.today(midnight).map((row) => row.name),
    ['Today'],
  )
})

test('short, plain-text nicknames and distinct guests even when the board is full', () => {
  assert.equal(nickname('  Анна   42  '), 'Анна 42')
  assert.equal(nickname('  <>🦊  '), '')
  assert.equal(nickname('Ａbcdefghijklmn'), 'Abcdefghijkl')
  const board = new DailyBoard()
  for (let i = 1; i <= 5; i++) board.submit(board.guest(), run(i))
  assert.equal(board.guest(), 'Guest #6')
  board.submit(board.guest(), run(6))
  assert.equal(board.guest(), 'Guest #1')
})

test('a filtered nickname survives validation and shares a place with its composed spelling', () => {
  const board = new DailyBoard()
  const date = new Date(2027, 0, 3, 12).getTime()
  const name = nickname('A<\u030A')
  assert.equal(name, 'Å')
  assert.equal(board.submit(name, run(2), date), 1)
  board.submit('å', run(1), date)
  assert.deepEqual(
    board.today(date).map((row) => [row.name, row.score]),
    [['Å', 6]],
  )
})
