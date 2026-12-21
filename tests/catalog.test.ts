import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { puzzles } from '../src/puzzles.ts'
import { examples } from '../src/examples.ts'
import { boardIndex, gameHistory, groups, queenIndex } from '../src/catalog/boards.ts'
import replays from '../src/catalog/replays.json' with { type: 'json' }

test('the three mosaics cover every board exactly once', () => {
  let first = 0
  for (const { start, end, columns } of groups) {
    assert.equal(start, first)
    assert.equal((end - start) / columns, 40)
    first = end
  }
  assert.equal(first, puzzles.length)
  assert.deepEqual(
    groups.map((g) => g.end - g.start),
    [1200, 1200, 1600],
  )
})

test('only canonical board numbers in the deck can open a card', () => {
  assert.equal(boardIndex('#1'), 0)
  assert.equal(boardIndex('#4000'), 3999)
  for (const hash of ['', '#', '#0', '#-1', '#01', '#1e2', '#12.5', '#4001', '#5/a', '1']) {
    assert.equal(boardIndex(hash), undefined)
  }
})

test('every board has a distinct public game and turn pair', () => {
  assert.equal(replays.length, puzzles.length)
  const turns = new Set<string>()
  for (const entry of replays) {
    assert.equal(entry.length, 2)
    const [id, ply] = entry
    assert.match(
      String(id),
      /^[a-f0-9]{8}-[a-f0-9]{4}-1[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
    )
    assert.ok(typeof ply === 'number' && Number.isSafeInteger(ply) && ply > 0)
    turns.add(id + ':' + ply)
  }
  assert.equal(turns.size, puzzles.length)
  assert.equal(new Set(replays.map(([id]) => id)).size, 3454)
  assert.equal(replays.filter(([, turn]) => Number(turn) % 2 === 0).length, 1970)
})

test('verified board, roll and replay pairings stay in sync', () => {
  // Recheck the source turns before updating this digest, even for a deck reorder.
  const pairs = puzzles.map((dfen, i) => [dfen, ...replays[i]])
  assert.equal(
    createHash('sha256').update(JSON.stringify(pairs)).digest('hex'),
    'b29ecb0de3e82bfc89638752d30cdcbeb812536b74db5c294a8230449a47e076',
  )
})

test('a roll for either side points to the original move in the public replay', () => {
  assert.equal(puzzles[queenIndex], examples[1].opening)
  assert.deepEqual(gameHistory(queenIndex), {
    url: 'https://dicechess.com/game-history/81d481b1-6c05-11f1-8122-c7c3f5bbaf94',
    move: 13,
    color: 'Black',
  })
  assert.deepEqual(gameHistory(0), {
    url: 'https://dicechess.com/game-history/598eba0e-a390-11f1-8692-61faa660d299',
    move: 25,
    color: 'White',
  })
})
