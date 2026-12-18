import test from 'node:test'
import assert from 'node:assert/strict'
import { Game, efficiency, record, getRecords } from '../src/game.ts'
import { catalog, puzzles } from '../src/puzzles.ts'
import { analyze } from '../scripts/analyze.ts'
import { createDraw } from '../src/deck.ts'
import { shortestCapture, winningLines, position, step, cells } from '../src/rules.ts'

test('all puzzles have a valid target, three dice, no promotions and a winning path', () => {
  assert.equal(new Set(puzzles).size, puzzles.length)
  for (const p of puzzles) {
    const board = cells(p)
    assert.equal(board.length, 64)
    for (const k of ['k', 'K']) assert.equal(board.filter((c) => c === k).length, 1)
    assert.match(p, / [PNBRQK]{3}$/)
    const wins = winningLines(p)
    assert.ok(wins.length, p)
    const report = analyze(p)
    const min = Math.min(...wins.map((line) => line.length))
    assert.equal(shortestCapture(position(p)), min, p)
    assert.equal(report.shortest, min, p)
    assert.equal(report.wins, wins.length, p)
    assert.equal(report.winningStarts, new Set(wins.map((line) => line[0])).size, p)
    const optimal = wins.filter((line) => line.length === min)
    assert.equal(report.optimalStarts, new Set(optimal.map((line) => line[0])).size, p)
    assert.ok(wins.every((line) => line.length <= 3 && line.every((m) => m.length === 4)))
  }
})
test('one continuous clock, immediate capture, retry and skip', () => {
  const draw = createDraw([], () => 0)
  const game = new Game(20, position(draw(0)), draw)
  assert.equal(game.play('f3f4', 500), 'move')
  game.retry(600)
  assert.equal(game.turn.dfen, puzzles[0])
  assert.equal(game.play('f3f7', 650), 'capture')
  game.skip(900)
  assert.equal(game.turn.dfen, catalog.direct[2])
  assert.equal(game.skipped, 1)
  assert.equal(game.remaining(1000), 59020)
  game.closed(60020)
  assert.deepEqual(game.result, {
    score: 3,
    kings: 1,
    perfect: 1,
    skipped: 1,
    reason: 'time',
    elapsed: 60000,
  })
})
test('late input cannot score even when the last timer tick was delayed', () => {
  for (const time of [59999, 60000, 60200]) {
    const game = new Game(0, position(puzzles[0]), () => puzzles[0])
    game.play('f3f7', time)
    game.play('f3f7', time + 1)
    game.skip(time + 1)
    assert.equal(game.score, time < 60000 ? 3 : 0)
    assert.equal(game.result?.reason, 'time')
  }
})
test('a spent die cannot be reused, and a failed turn resets the position', () => {
  assert.throws(() => step(step(position(puzzles[0]), 'f3f4'), 'f4f7'))
  const p = 'k7/8/8/8/8/8/8/R1K5 w - - 0 1 RBP'
  const game = new Game(0, position(p), () => p)
  assert.equal(game.play('a1a2', 1), 'miss')
  assert.equal(game.turn.dfen, p)
  assert.equal(game.score, 0)
})
function solve(game: Game, time: number) {
  const best = winningLines(game.turn.dfen).sort((a, b) => a.length - b.length)[0]
  for (const move of best) game.play(move, time)
}

test('the clock alone ends a sprint, even beyond 90 points', () => {
  const draw = createDraw([], () => 0)
  const game = new Game(0, position(draw(0)), draw)
  for (let i = 1; i <= 50; i++) {
    solve(game, i * 1000)
    assert.equal(game.kings, i)
    assert.equal(game.score, i * 3)
    assert.equal(game.closed(i * 1000), false)
  }
  assert.equal(game.closed(59999), false)
  assert.equal(game.closed(60000), true)
  assert.equal(game.result?.perfect, 50)
  assert.equal(game.result?.score, 150)
  assert.equal(game.result?.reason, 'time')
  assert.equal(efficiency(game), 100)
})

test('skipping cannot bypass the first narrow puzzle or buy time', () => {
  const draw = createDraw([], () => 0)
  const game = new Game(0, position(draw(0)), draw)
  for (let i = 0; i < 12; i++) solve(game, 1000 + i)
  for (let i = 0; i < 40; i++) {
    const before = game.turn.dfen
    game.skip(2000 + i)
    assert.notEqual(game.turn.dfen, before)
    assert.ok(catalog.narrow.includes(game.turn.dfen))
    assert.equal(game.score, 36)
    assert.equal(game.kings, 12)
  }
  solve(game, 59999)
  assert.equal(game.score, 39)
  assert.ok(catalog.direct.includes(game.turn.dfen))
  game.skip(60000)
  assert.equal(game.result?.skipped, 40)
})

test('all six combinations of minimum and actual moves score by excess only', () => {
  for (const [opening, moves, points] of [
    [catalog.direct[0], 'f3f7', 3],
    [catalog.direct[0], 'b3b4 f3f7', 2],
    [catalog.direct[0], 'b3b4 c2a1 f3f7', 1],
    [catalog.double[0], 'e5c4 e2e7', 3],
    [catalog.double[0], 'c2c3 e5c4 e2e7', 2],
    [catalog.triple[0], 'a4b2 a1a8 a8e8', 3],
  ] as const) {
    const game = new Game(0, position(opening), () => opening)
    for (const move of moves.split(' ')) game.play(move, 1)
    game.closed(60000)
    assert.deepEqual(
      game.result,
      {
        score: points,
        kings: 1,
        perfect: points === 3 ? 1 : 0,
        skipped: 0,
        elapsed: 60000,
        reason: 'time',
      },
      moves,
    )
  }
})
test('retry, exhausted dice and skip clear the attempt without reducing the next award', () => {
  const opening = 'k7/8/8/8/8/8/8/R1K5 w - - 0 1 RBP'
  const game = new Game(0, position(puzzles[0]), (kings) => (kings === 0 ? opening : puzzles[0]))
  assert.equal(efficiency(game), 0)
  game.play('b3b4', 100)
  game.skip(200)
  assert.equal(game.play('a1a2', 300), 'miss')
  game.play('a1a8', 400)
  game.play('b3b4', 500)
  game.retry(600)
  game.play('f3f7', 700)
  game.closed(60000)
  assert.deepEqual(game.result, {
    score: 6,
    kings: 2,
    perfect: 2,
    skipped: 1,
    elapsed: 60000,
    reason: 'time',
  })
  assert.equal(efficiency(game), 100)
  assert.equal(efficiency({ score: 38, kings: 15 }), 84)
})
test('rank by points, then kings, keeping only the best five nonzero runs', () => {
  const submit = (score: number, kings: number, perfect: number) =>
    record({ score, kings, perfect, skipped: 0, elapsed: 60000, reason: 'time' })
  submit(0, 0, 0)
  assert.equal(getRecords().length, 0)
  submit(6, 2, 2)
  submit(6, 3, 1)
  submit(5, 4, 0)
  submit(1, 1, 0)
  submit(90, 30, 30)
  submit(2, 1, 0)
  assert.deepEqual(
    getRecords().map((r) => [r.score, r.kings]),
    [
      [90, 30],
      [6, 3],
      [6, 2],
      [5, 4],
      [2, 1],
    ],
  )
})
