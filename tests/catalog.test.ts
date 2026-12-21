import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { puzzles } from '../src/puzzles.ts'
import { cells, squares, winningLines } from '../src/rules.ts'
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

test('every board comes from a different public game', () => {
  assert.equal(replays.length, puzzles.length)
  const games = new Set<string>()
  for (const entry of replays) {
    assert.equal(entry.length, 2)
    const [id, ply] = entry
    assert.ok(typeof id === 'string')
    assert.match(id, /^[a-f0-9]{8}-[a-f0-9]{4}-1[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)
    assert.ok(typeof ply === 'number' && Number.isSafeInteger(ply) && ply > 0)
    games.add(id)
  }
  assert.equal(games.size, puzzles.length)
})

test('verified board, roll and replay pairings stay in sync', () => {
  // Recheck the source turns before updating this digest, even for a deck reorder.
  const pairs = puzzles.map((dfen, i) => [dfen, ...replays[i]])
  assert.equal(
    createHash('sha256').update(JSON.stringify(pairs)).digest('hex'),
    'a69d55fc55d80cd66abce410f0210dba2c3eab23db0d15d6d10bdbce41aa3aca',
  )
})

test('the catalog shortcut still shows a two-step capture by the same queen', () => {
  const opening = puzzles[queenIndex]
  assert.equal(cells(opening)[squares.indexOf('d3')], 'Q')
  assert.deepEqual(winningLines(opening), [['d3h7', 'h7g8']])
})

test('a roll for either side points to the original move in the public replay', () => {
  assert.deepEqual(gameHistory(queenIndex), {
    url: 'https://dicechess.com/game-history/61e88188-c26c-11f1-a770-150ad769038f',
    move: 15,
    color: 'Black',
  })
  assert.deepEqual(gameHistory(0), {
    url: 'https://dicechess.com/game-history/97d549aa-8b53-11f1-a0aa-77075d268bf1',
    move: 16,
    color: 'White',
  })
})
