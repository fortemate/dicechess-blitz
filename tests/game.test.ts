import test from 'node:test'
import assert from 'node:assert/strict'
import { Game, accuracy, efficiency, record, getRecords } from '../src/game.ts'
import { catalog, puzzles, homeExample } from '../src/puzzles.ts'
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
test('one continuous clock, immediate capture and advance', () => {
  const draw = createDraw([], () => 0)
  const game = new Game(20, position(draw(0)), draw)
  assert.equal(game.turn.dfen, catalog.direct[0])
  assert.equal(game.play('a4b5', 650), 'capture')
  assert.equal(game.turn.dfen, catalog.direct[1])
  assert.equal(game.skipped, 0)
  assert.equal(game.remaining(1000), 59020)
  game.closed(60020)
  assert.deepEqual(game.result, {
    score: 3,
    kings: 1,
    perfect: 1,
    skipped: 0,
    missed: 0,
    reason: 'time',
    elapsed: 60000,
  })
})
test('late input cannot score even when the last timer tick was delayed', () => {
  for (const time of [59999, 60000, 60200]) {
    const game = new Game(0, position(homeExample), () => puzzles[0])
    game.play('f3f7', time)
    game.play('f3f7', time + 1)
    assert.equal(game.score, time < 60000 ? 3 : 0)
    assert.equal(game.result?.reason, 'time')
  }
})
test('a spent die cannot be reused, and no legal continuation ends the attempt even with dice left', () => {
  assert.throws(() => step(step(position(homeExample), 'f3f4'), 'f4f7'))
  const p = 'k7/8/8/8/8/8/8/R1K5 w - - 0 1 RBP'
  const game = new Game(0, position(p), () => puzzles[0])
  assert.equal(game.play('a1a2', 1), 'miss')
  assert.equal(game.turn.dfen, puzzles[0])
  assert.equal(game.missed, 1)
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

test('missing the sixth puzzle advances the wave once with no penalty or early hint', () => {
  const draw = createDraw([], () => 0)
  const game = new Game(0, position(draw(0)), draw)
  for (let i = 0; i < 5; i++) solve(game, 1000 + i)
  assert.equal(game.turn.dfen, catalog.triple[0])
  assert.equal(game.play('d1a1', 2000), 'move')
  assert.equal(game.play('a1a2', 3000), 'move')
  assert.equal(game.missed, 0)
  assert.equal(game.play('a2a3', 4000), 'miss')
  assert.equal(game.missed, 1)
  assert.equal(game.score, 15)
  assert.equal(game.kings, 5)
  assert.equal(game.perfect, 5)
  assert.equal(game.remaining(4000), 56000)
  assert.ok(catalog.direct.includes(game.turn.dfen))
  solve(game, 59999)
  assert.equal(game.score, 18)
  assert.ok(catalog.double.includes(game.turn.dfen))
})

test('the buzzer does not count an unfinished attempt as a miss', () => {
  const game = new Game(0, position(homeExample), () => puzzles[1])
  game.play('f3f4', 500)
  game.play('b3b4', 59000)
  assert.equal(game.play('c2a1', 60000), 'closed')
  assert.equal(game.result?.missed, 0)
  assert.equal(accuracy(0, 0), 0)
})

test('all six combinations of minimum and actual moves score by excess only', () => {
  const twoMoves = '8/4k3/8/4N3/8/8/2P1R3/2K5 w - - 0 1 NRP'
  const threeMoves = '4k3/8/8/8/N7/8/8/R1K5 w - - 0 1 RNR'
  for (const [opening, moves, points] of [
    [homeExample, 'f3f7', 3],
    [homeExample, 'b3b4 f3f7', 2],
    [homeExample, 'b3b4 c2a1 f3f7', 1],
    [twoMoves, 'e5c4 e2e7', 3],
    [twoMoves, 'c2c3 e5c4 e2e7', 2],
    [threeMoves, 'a4b2 a1a8 a8e8', 3],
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
        missed: 0,
        elapsed: 60000,
        reason: 'time',
      },
      moves,
    )
  }
})
test('accuracy counts solved puzzles while efficiency measures capture points', () => {
  const game = new Game(
    0,
    position(homeExample),
    createDraw([], () => 0),
  )
  for (const move of ['f3f4', 'b3b4', 'c2a1']) game.play(move, 100)
  assert.equal(accuracy(game.kings, game.missed), 0)
  solve(game, 200)
  solve(game, 300)
  game.closed(60000)
  assert.deepEqual(game.result, {
    score: 6,
    kings: 2,
    perfect: 2,
    missed: 1,
    skipped: 0,
    elapsed: 60000,
    reason: 'time',
  })
  assert.equal(accuracy(game.kings, game.missed), 67)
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
