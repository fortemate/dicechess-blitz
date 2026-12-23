import { campaignFor, funnel } from './campaign.ts'
import { post as sendMetric } from './online.ts'
import '@fontsource-variable/dm-sans'
import '@fontsource/anton/latin-400.css'
import './style.css'
import './booth.css'
import { setupDaily, checkDaily } from './daily-ui.ts'
import { dailyRound, type DailyRound } from './daily-run.ts'
import { setupExample } from './example.ts'
import { Booth } from './booth-ui.ts'
import { piece, pieceNames, icon, spark } from './art.ts'
import {
  Game,
  type Result,
  getRecords,
  previousRecords,
  record,
  duration,
  accuracy,
  efficiency,
  perfectPoints,
} from './game.ts'
import {
  configureVerification,
  tryOnlineRun,
  standalone,
  type OnlineRun,
  type Proof,
} from './online.ts'
import { addBoards, addDailyBoard, editName } from './leaderboard.ts'
import { topShare, type Standings, type Place } from './standings.ts'
import { addInstallGuide, setupInstall } from './install.ts'
import { offerShare } from './share.ts'
import { startDeck } from './deck.ts'
import type { ExampleMove } from './examples.ts'
import { position, squares, cells } from './rules.ts'

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!
const board = $('#board'),
  dialog = $<HTMLDialogElement>('dialog')
let game: Game | undefined
let daily: DailyRound | undefined
let online: OnlineRun | undefined
let entry: { proof: Proof; score: number; name: string; posted: boolean } | undefined
let selected = '',
  cursor = 0,
  muted = false,
  audio: AudioContext | undefined
let frame = 0,
  homeTimer = 0,
  hintTimer = 0,
  flashTimer = 0
let state: 'home' | 'run' | 'finish' = 'home'
const booth = new Booth(modal, home)
const example = setupExample(drawExample, (phase, message) => booth.screen.example(phase, message))
const verify = $<HTMLInputElement>('#verify')
if (!standalone) configureVerification(verify)
const campaign = campaignFor(location.search, document.referrer)
const track = funnel((event) => {
  if (!campaign || standalone || !verify.checked || !navigator.onLine || booth.active || daily)
    return
  void sendMetric('metrics', { campaign, event }).catch(() => {})
})
const best = () => getRecords()[0]?.score ?? 0
const now = () => performance.now()
const icons: Record<string, string> = {
  booth: 'monitor',
  dailyClose: 'close',
  start: 'play',
  again: 'retry',
  scores: 'trophy',
  help: 'help',
  exit: 'flag',
  close: 'close',
  closeShare: 'close',
  share: 'share',
  clockLabel: 'timer',
  scoreLabel: 'trophy',
  total: 'trophy',
}
for (const [id, name] of Object.entries(icons))
  $('#' + id).insertAdjacentHTML('afterbegin', icon(name))
$('h1').insertAdjacentHTML('beforeend', spark + spark)
$('#stage').insertAdjacentHTML('beforeend', spark + spark)
function soundButton() {
  const sound = $('#sound')
  sound.innerHTML = icon(muted ? 'mute' : 'sound')
  sound.title = muted ? 'Enable sound' : 'Mute sound'
  sound.setAttribute('aria-label', sound.title)
}
soundButton()
$('#kingLabel').insertAdjacentHTML('afterbegin', piece('k'))
function chime(...notes: number[]) {
  if (muted || !window.AudioContext) return
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
    notes.forEach((hz, i) => {
      const ctx = audio!,
        osc = ctx.createOscillator(),
        gain = ctx.createGain(),
        t = ctx.currentTime + i * 0.065
      osc.type = 'triangle'
      osc.frequency.value = hz
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.16, t + 0.008)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.19)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.2)
    })
  } catch {
    /* Play silently on browsers without audio. */
  }
}
$('#sound').onclick = () => {
  muted = !muted
  soundButton()
  chime(523, 659)
}
const tiles = squares.map((name, i) => {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'cell'
  b.classList.toggle('dark', ((i % 8) + Math.floor(i / 8)) % 2 === 1)
  b.dataset.square = name
  b.onclick = () => choose(i)
  board.append(b)
  return b
})
function pieceLabel(c: string) {
  if (c === ' ') return 'empty'
  const color = c === c.toLowerCase() ? 'black' : 'white'
  return color + ' ' + pieceNames[c.toLowerCase()]
}

function renderSquare(i: number, c: string, moves: string[]) {
  const tile = tiles[i]
  const name = squares[i]
  const target = selected !== '' && moves.includes(selected + name)
  const enabled = moves.some((move) => move.startsWith(name))
  tile.classList.toggle('king', c === 'k')
  tile.classList.remove('origin', 'freed')
  tile.classList.toggle('enabled', state === 'run' && enabled)
  tile.classList.toggle('selected', selected === name)
  tile.classList.toggle('dest', target)
  tile.classList.toggle('take', target && c !== ' ')
  tile.tabIndex = cursor === i ? 0 : -1
  tile.disabled = state === 'finish'

  const label = [name, pieceLabel(c)]
  if (target) label.push('move here')
  else if (enabled) label.push('playable')
  if (selected === name) label.push('selected')
  tile.setAttribute('aria-label', label.join(', '))

  if (tile.dataset.piece === c) return
  tile.innerHTML =
    (c === ' ' ? '' : piece(c)) +
    (name.startsWith('a') ? '<b>' + name[1] + '</b>' : '') +
    (name.endsWith('1') ? '<em>' + name[0] + '</em>' : '')
  tile.dataset.piece = c
}

function renderDice(dice: string, remaining: string, pieces: string[], moves: string[]) {
  let left = remaining
  $('#dice').innerHTML = [...dice]
    .map((c) => {
      const name = pieceNames[c.toLowerCase()]
      let status = ''
      if (!left.includes(c)) status = 'used'
      else if (!moves.some((move) => pieces[squares.indexOf(move.slice(0, 2))] === c))
        status = 'blocked'
      left = left.replace(c, '')
      const label = status ? name + ', ' + status : name
      return `<button ${status ? 'disabled' : ''} data-face="${c}" class="die ${status}" aria-label="${label}" title="${name}">${piece(c)}</button>`
    })
    .join('')
}

function drawExample(move: ExampleMove, freed?: string) {
  move.pieces.forEach((c, i) => renderSquare(i, c, []))
  tiles[squares.indexOf(move.from)].classList.add('origin')
  if (freed) tiles[squares.indexOf(freed)].classList.add('freed')
}

function render() {
  if (game) {
    const pieces = cells(game.turn.dfen)
    const moves = Object.keys(game.turn.moves)
    pieces.forEach((c, i) => renderSquare(i, c, moves))
    if (state === 'run') {
      renderDice(game.dice, game.turn.dfen.split(' ')[6] ?? '', pieces, moves)
      $('#points').textContent = String(game.score)
      $('#kings').textContent = String(game.kings)
    }
  }
  booth.render(game)
}
$('#dice').onclick = (e) => {
  const face = (e.target as Element).closest<HTMLButtonElement>('[data-face]')?.dataset.face
  if (!game || state !== 'run' || !face) return
  const pieces = cells(game.turn.dfen)
  const choices = squares.filter(
    (s, i) => pieces[i] === face && Object.keys(game!.turn.moves).some((m) => m.startsWith(s)),
  )
  if (!choices.length) return
  const next = choices[(choices.indexOf(selected) + 1) % choices.length]
  choose(squares.indexOf(next))
  if (state === 'run') tiles[cursor].focus({ preventScroll: true })
}
function show(next: typeof state) {
  state = next
  document.body.dataset.state = next
  board.inert = next === 'home'
  board.setAttribute('aria-hidden', String(board.inert))
  if (next !== 'home') $('#stage').setAttribute('aria-label', 'Chessboard')
  for (const id of ['run', 'home', 'finish']) $('#' + id).hidden = id !== next
  $('#booth').hidden = next !== 'home'
  $('#scores').hidden = $('#help').hidden = next === 'run'
  $('#exit').hidden = next !== 'run'
  selected = ''
  clearTimeout(hintTimer)
  clearTimeout(homeTimer)
  cancelAnimationFrame(frame)
  $('#flash').className = ''
  if (next !== 'home') example(false)
  render()
  if (next === 'home') example(true)
}
function home() {
  game = undefined
  daily = undefined
  online = undefined
  entry = undefined
  $('#start span').textContent = booth.active ? 'Start game' : 'Play'
  $('#verification').hidden = booth.active || standalone
  if (!booth.active) $('#again').innerHTML = icon('retry') + 'Play again'
  if (booth.active) booth.welcome()
  else $('#best').innerHTML = icon('trophy') + 'Personal best <strong>' + best() + ' pts</strong>'
  show('home')
}
function tick() {
  if (!game || state !== 'run') return
  const t = now()
  if (game.closed(t)) {
    finish()
    return
  }
  const left = game.remaining(t),
    secs = Math.ceil(left / 1000)
  const clock = $('#clock'),
    label = secs === 60 ? '1:00' : '0:' + String(secs).padStart(2, '0')
  if (clock.textContent !== label) {
    clock.textContent = label
    booth.screen.clock(label)
  }
  clock.classList.toggle('urgent', secs <= 10)
  $('.track div').style.transform = 'scaleX(' + left / duration + ')'
  frame = requestAnimationFrame(tick)
}
function localGame() {
  const draw = startDeck()
  const opening = position(draw(0))
  return new Game(now(), opening, draw)
}
function startDaily(run: DailyRound) {
  daily = run
  start()
}
function start(run?: OnlineRun) {
  dialog.close()
  online = run
  entry = undefined
  game = daily?.game ?? run?.game ?? localGame()
  $('#run h2').textContent = daily ? dailyTitle(daily) : 'Capture the king!'
  cursor = squares.indexOf(Object.keys(game.turn.moves)[0].slice(0, 2))
  show('run')
  if (!daily && !booth.active) track('start')
  hint()
  tick()
  chime(440, 660)
  if (!matchMedia('(pointer:coarse)').matches) tiles[cursor].focus({ preventScroll: true })
}
function hint(message = '') {
  clearTimeout(hintTimer)
  $('#hint').textContent =
    message ||
    (selected ? 'Choose a highlighted square.' : 'Select a white piece that matches a die.')
  if (message) hintTimer = window.setTimeout(() => hint(), 1350)
}
function flash(message: string) {
  const el = $('#flash')
  clearTimeout(flashTimer)
  el.textContent = message
  el.className = 'pop'
  // Restart the score pop even when two captures land within one animation.
  for (const animation of el.getAnimations()) {
    animation.cancel()
    animation.play()
  }
  flashTimer = window.setTimeout(() => {
    el.className = ''
  }, 570)
}
function playMove(round: Game, uci: string, t: number) {
  const before = round.score
  const outcome = round.play(uci, t)
  selected = ''
  if (round.result) {
    finish()
    return
  }
  if (outcome === 'capture' || outcome === 'miss') daily?.points.push(round.score - before)
  if (outcome === 'capture') {
    chime(523, 659, 784)
    const points = round.score - before
    flash('+' + points)
    const extra = perfectPoints - points
    const unit = extra === 1 ? 'move' : 'moves'
    hint(extra === 0 ? 'Perfect! +3 points' : `+${points} · ${extra} extra ${unit}`)
  } else if (outcome === 'miss') {
    chime(230, 185)
    flash('+0')
    hint('Miss! +0 points')
  } else {
    chime(415)
    hint()
  }
  render()
}

function choose(i: number) {
  const name = squares[i]
  if (!game || state !== 'run' || dialog.open) return
  const t = now()
  if (game.closed(t)) {
    finish()
    return
  }
  cursor = i
  const moves = Object.keys(game.turn.moves)
  const uci = selected + name
  if (selected && moves.includes(uci)) {
    playMove(game, uci, t)
    return
  }
  if (name === selected) {
    selected = ''
    hint()
  } else if (moves.some((m) => m.startsWith(name))) {
    selected = name
    chime(330)
    hint()
  } else hint(selected ? 'Choose a marked square.' : 'Pick a highlighted white piece.')
  render()
}
board.onkeydown = (e) => {
  let next = cursor
  switch (e.key) {
    case 'ArrowLeft':
      if (cursor % 8 !== 0) next--
      break
    case 'ArrowRight':
      if (cursor % 8 !== 7) next++
      break
    case 'ArrowUp':
      if (cursor >= 8) next -= 8
      break
    case 'ArrowDown':
      if (cursor < 56) next += 8
      break
    case 'Escape':
      selected = ''
      hint()
      render()
      return
    default:
      return
  }
  e.preventDefault()
  tiles[cursor].tabIndex = -1
  cursor = next
  tiles[cursor].tabIndex = 0
  tiles[cursor].focus()
}
function personalResult(result: Result) {
  const high = result.score > best()
  record(result)
  return high ? 'New personal best!' : 'Personal best ' + best() + ' pts'
}
function enableSharing(result: Result, proof?: Proof) {
  offerShare(result, booth.active, () => clearTimeout(homeTimer), resumeHomeTimer, proof)
}

async function verifyScore(run: OnlineRun, result: Result) {
  $('#share').hidden = true
  $('#summary').textContent = 'Checking moves…'
  const proof = await run.finish(result)
  if (state !== 'finish' || online !== run) return
  const label = proof ? 'Verified · ' + run.alias : 'Unverified · Local score'
  $('#summary').textContent = label
  enableSharing(result, proof)
  if (proof && result.score > 0) {
    entry = { proof, score: result.score, name: run.alias, posted: false }
    $('#rankScore').hidden = false
    $('#rankScore').innerHTML = icon('trophy') + 'Post to leaderboard'
  }
}

function updatePlaces(data: Standings) {
  if (!entry || state !== 'finish') return
  if (data.name) entry.name = data.name
  else entry.posted = false
  if (!entry.posted) {
    $('#rankScore').innerHTML = icon('trophy') + 'Post to leaderboard'
    $('#summary').textContent = 'Verified · ' + entry.name
    return
  }
  const today = data.today.find((row) => row.mine)
  const all = data.all.find((row) => row.mine)
  const line = (label: string, row: Place) =>
    [label + ' #' + row.rank.toLocaleString('en-US'), topShare(row)].filter(Boolean).join(' · ')
  const ranks = []
  if (today) ranks.push(line('Today', today))
  if (all) ranks.push(line('All time', all))
  $('#summary').textContent = ranks.join('\n')
  $('#rankScore').innerHTML = icon('trophy') + 'View leaderboard'
}

$('#rankScore').onclick = () => {
  if (daily) return showDailyScores(daily.set.day)
  const current = entry
  if (!current) return
  if (current.posted) return showScores(true)
  editName(
    current.name,
    (data) => {
      current.posted = true
      updatePlaces(data)
      showScores(true, data)
    },
    current,
  )
}

function dailyTitle(run: DailyRound) {
  return run.practice ? 'Daily practice' : 'Daily Challenge'
}
function resultActions(result: Result) {
  if (daily) {
    const run = daily
    $('#again').innerHTML = icon('retry') + 'Practice'
    $('#rankScore').innerHTML = icon('trophy') + 'Daily leaderboard'
    void checkDaily(run, () => state === 'finish' && daily === run)
  } else if (online) void verifyScore(online, result)
  else {
    enableSharing(result)
    resumeHomeTimer()
  }
}
function finish() {
  if (!game?.result || state !== 'run') return
  dialog.close()
  const result = game.result
  $('#finish h2').textContent = daily ? dailyTitle(daily) : 'Time’s up!'
  if (!daily)
    $('#summary').textContent = booth.active
      ? booth.result(result)
      : 'Local · ' + personalResult(result)
  show('finish')
  if (!daily && !booth.active) track('finish')
  $('#rankScore').hidden = true
  $('#finalScore').textContent = String(result.score)
  $('#unit').textContent = result.score === 1 ? 'point' : 'points'
  $('#captured').textContent = String(result.kings)
  $('#perfect').textContent = String(result.perfect)
  $('#missed').textContent = String(result.missed)
  $('#accuracy').textContent = accuracy(result.kings, result.missed) + '%'
  $('#efficiency').textContent = efficiency(result) + '%'
  resultActions(result)
  chime(784, 659, 523)
  $('#again').focus({ preventScroll: true })
}
function modal(title: string, html: string, accept = 'Got it', ok = () => {}) {
  clearTimeout(homeTimer)
  $('#modalTitle').textContent = title
  $('#content').innerHTML = html
  $('#accept').textContent = accept
  $('#accept').onclick = () => {
    dialog.close()
    ok()
  }
  dialog.showModal()
}
dialog.onclose = resumeHomeTimer
function resumeHomeTimer() {
  if (state === 'finish' && !daily && !online && !document.querySelector('dialog[open]')) {
    clearTimeout(homeTimer)
    homeTimer = window.setTimeout(home, 10000)
  }
}
$('#close').onclick = () => dialog.close()
$('#exit').onclick = () =>
  modal(
    'End this run?',
    daily && !daily.practice
      ? '<p>The clock keeps running. Leaving now uses today’s only attempt and discards your score.</p>'
      : '<p>The clock keeps running. Leaving now discards this score.</p>',
    'End run',
    home,
  )
$('#help').onclick = () => {
  modal(
    'How to play',
    `
 <p><b>1. Follow the dice.</b> Each die lets you move one matching white piece once. Use them in any order. Two matching dice let you move the same piece twice.</p>
 <p><b>2. Take the black king.</b> Tap a white piece, then a marked square. The shortest capture earns <b>3 points</b>, even if it takes all three dice. Each extra move costs one point, down to 1.</p>
 <p><b>3. Beat the clock.</b> You have 60 seconds. One attempt per puzzle. Run out of moves without taking the king and you score zero. The next puzzle starts immediately.</p>
 <small>Perfect counts shortest captures. Accuracy is the share of completed puzzles you solved. Efficiency compares your points with 3 per captured king.</small>
 <small>Keyboard: arrows to move, Enter to select, Esc to deselect.</small>
 <small><a target="_blank" rel="noopener" href="https://github.com/fortemate/dicechess-blitz">Source code</a> · AGPL-3.0-only · <a target="_blank" rel="noopener" href="./notices.txt">Licenses</a></small>`,
  )
  if (booth.active) booth.returnOnIdle(60000)
  else addInstallGuide($('#content'))
}
function shortDate(date: number) {
  return new Date(date).toLocaleDateString('en', { month: 'short', day: 'numeric' })
}
$('#best').onclick = $('#scores').onclick = () => showScores()
function showScores(global = false, data?: Standings) {
  if (booth.active) return booth.scores()
  const records = getRecords()
  const current = records.length
    ? `<table>
        <caption>Top runs on this device</caption>
        <thead><tr><th scope="col">Run</th><th scope="col">Points</th><th scope="col">Kings</th><th scope="col">Perfect</th><th scope="col" aria-label="Efficiency">Eff.</th></tr></thead>
        <tbody>${records
          .map(
            (r, i) =>
              `<tr class="rank"><th scope="row">#${i + 1} <span>${shortDate(r.date)}</span></th><td><b>${r.score}</b></td><td>${r.kings}</td><td>${r.perfect}</td><td>${efficiency(r)}%</td></tr>`,
          )
          .join('')}</tbody>
      </table>
      <small>Perfect counts shortest captures. Efficiency is your share of possible points for the kings you took.</small>`
    : '<p>Capture your first king to earn a spot on this device’s leaderboard.</p>'
  const previous = previousRecords.length
    ? `<details><summary>Earlier records · kings only</summary><ol>${previousRecords
        .map(
          (r) => `<li>${shortDate(r.date)} · ${r.score} ${r.score === 1 ? 'king' : 'kings'}</li>`,
        )
        .join('')}</ol></details>`
    : ''
  modal('Leaderboard', '<div id="personal">' + current + previous + '</div>')
  addBoards($('#personal'), updatePlaces, global, data)
}
function showDailyScores(day: string) {
  modal('Daily leaderboard', '<div id="world" aria-live="polite"></div>')
  addDailyBoard($('#world'), day)
}
async function play() {
  const main = $('main')
  if (main.inert || state === 'run') return
  if (booth.active) return booth.enter(start)
  if (standalone || !verify.checked || !navigator.onLine) return start()

  clearTimeout(homeTimer)
  const button = $(state === 'home' ? '#start' : '#again')
  button.setAttribute('aria-busy', 'true')
  const nav = $('nav')
  main.inert = true
  nav.inert = true
  let run: OnlineRun | undefined
  try {
    run = await tryOnlineRun()
  } finally {
    main.inert = false
    nav.inert = false
    button.removeAttribute('aria-busy')
  }
  start(run)
}
$('#start').onclick = play
$('#again').onclick = () => (daily ? startDaily(dailyRound(daily.set)) : play())
$('#back').onclick = home
home()
setupInstall()
setupDaily(
  startDaily,
  verify,
  showDailyScores,
  () =>
    state === 'home' &&
    !booth.active &&
    !$('main').inert &&
    !document.querySelector('dialog[open]'),
)

if (campaign && !standalone && verify.checked && navigator.onLine && location.hash !== '#daily') {
  function visibleVisit() {
    if (document.hidden) return
    document.removeEventListener('visibilitychange', visibleVisit)
    track('visit')
  }
  document.addEventListener('visibilitychange', visibleVisit)
  visibleVisit()
}
