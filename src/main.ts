import '@fontsource-variable/dm-sans'
import '@fontsource/anton/latin-400.css'
import './style.css'
import { piece, pieceNames, icon, spark } from './art.ts'
import { Game, records, record, duration } from './game.ts'
import { puzzles } from './puzzles.ts'
import { position, squares, cells } from './rules.ts'

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!
const board = $('#board'),
  dialog = $<HTMLDialogElement>('dialog')
const demo = position(puzzles[0])
let game: Game | undefined
let selected = '',
  cursor = 45,
  muted = false,
  audio: AudioContext | undefined
let frame = 0,
  homeTimer = 0,
  hintTimer = 0,
  flashTimer = 0
let state: 'home' | 'run' | 'finish' = 'home'
const best = () => records[0]?.score ?? 0
const now = () => performance.now()
const icons: Record<string, string> = {
  start: 'play',
  again: 'retry',
  scores: 'trophy',
  help: 'help',
  retry: 'retry',
  skip: 'skip',
  exit: 'flag',
  close: 'close',
  clockLabel: 'timer',
  scoreLabel: 'trophy',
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
  b.dataset.square = name
  b.onclick = () => choose(i)
  board.append(b)
  return b
})
function render() {
  const p = game?.turn ?? demo,
    pieces = cells(p.dfen),
    moves = Object.keys(p.moves)
  const active = state === 'run',
    home = state === 'home'
  for (const [i, tile] of tiles.entries()) {
    const name = squares[i],
      c = pieces[i],
      target = selected && moves.includes(selected + name)
    const enabled = moves.some((m) => m.startsWith(name))
    const file = i % 8,
      rank = Math.floor(i / 8)
    const label =
      c === ' '
        ? 'empty'
        : (c === c.toLowerCase() ? 'black ' : 'white ') + pieceNames[c.toLowerCase()]
    tile.className =
      'cell ' +
      ((file + rank) % 2 ? 'dark ' : '') +
      (c === 'k' ? 'king ' : '') +
      (enabled ? 'playable ' : '') +
      (home && name === 'f3' ? 'origin ' : '') +
      (active && enabled ? 'enabled ' : '') +
      (selected === name ? 'selected ' : '') +
      (target ? 'dest ' : '') +
      (target && c !== ' ' ? 'take ' : '')
    tile.tabIndex = cursor === i ? 0 : -1
    tile.disabled = state === 'finish'
    tile.setAttribute(
      'aria-label',
      name +
        ', ' +
        label +
        (target ? ', move here' : enabled ? ', playable' : '') +
        (selected === name ? ', selected' : ''),
    )
    if (tile.dataset.piece !== c) {
      tile.innerHTML =
        (c === ' ' ? '' : piece(c)) +
        (file === 0 ? '<b>' + name[1] + '</b>' : '') +
        (rank === 7 ? '<em>' + name[0] + '</em>' : '')
      tile.dataset.piece = c
    }
  }
  if (!game || !active) return
  const dice = puzzles[game.index].split(' ')[6]
  let left = p.dfen.split(' ')[6] ?? ''
  $('#dice').innerHTML = [...dice]
    .map((c) => {
      const spent = !left.includes(c)
      left = left.replace(c, '')
      const valid = moves.some((m) => pieces[squares.indexOf(m.slice(0, 2))] === c)
      const name = pieceNames[c.toLowerCase()]
      return `<button ${spent || !valid ? 'disabled' : ''} data-face="${c}" class="die ${spent ? 'used' : valid ? '' : 'blocked'}" aria-label="${name}${spent ? ', used' : valid ? '' : ', blocked'}" title="${name}">${piece(c)}</button>`
    })
    .join('')
  $('#points').textContent = String(game.score)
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
  for (const id of ['run', 'home', 'finish']) $('#' + id).hidden = id !== next
  $('#scores').hidden = $('#help').hidden = next === 'run'
  $('#exit').hidden = next !== 'run'
  selected = ''
  clearTimeout(hintTimer)
  clearTimeout(homeTimer)
  cancelAnimationFrame(frame)
  $('#flash').className = ''
  render()
}
function home() {
  game = undefined
  cursor = 45
  $('#best').innerHTML = icon('trophy') + 'Personal best <strong>' + best() + '</strong>'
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
  if (clock.textContent !== label) clock.textContent = label
  clock.classList.toggle('urgent', secs <= 10)
  $('.track div').style.transform = 'scaleX(' + left / duration + ')'
  frame = requestAnimationFrame(tick)
}
function start() {
  dialog.close()
  game = new Game(now())
  cursor = 45
  show('run')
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
  el.className = ''
  void el.offsetWidth
  el.className = 'pop'
  flashTimer = window.setTimeout(() => {
    el.className = ''
  }, 570)
}
function choose(i: number) {
  const name = squares[i]
  if (state === 'home') {
    if (!Object.keys(demo.moves).some((m) => m.startsWith(name))) return
    start()
  }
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
    const outcome = game.play(uci, t)
    selected = ''
    if (game.result) {
      finish()
      return
    }
    if (outcome === 'capture') {
      chime(523, 659, 784)
      flash('+1')
      hint('King captured! Next puzzle.')
    } else if (outcome === 'miss') {
      chime(230, 185)
      hint('Out of dice. Try again!')
    } else {
      chime(415)
      hint()
    }
  } else if (name === selected) {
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
function action(skip: boolean) {
  if (!game || state !== 'run') return
  if (skip) game.skip(now())
  else game.retry(now())
  if (game.result) {
    finish()
    return
  }
  selected = ''
  render()
  hint(skip ? 'Skipped. Next puzzle.' : 'Position reset.')
  chime(295)
}
function finish() {
  if (!game?.result || state !== 'run') return
  dialog.close()
  const result = game.result,
    high = result.score > best()
  record(result)
  show('finish')
  $('#finish h2').textContent = result.reason === 'complete' ? 'Deck cleared!' : 'Time’s up!'
  $('#total').innerHTML = piece('k') + result.score
  $('#summary').textContent =
    (high ? 'New personal best! ' : '') +
    result.score +
    ' ' +
    (result.score === 1 ? 'king' : 'kings') +
    ' captured · ' +
    result.skipped +
    ' skipped'
  chime(784, 659, 523)
  $('#again').focus({ preventScroll: true })
  homeTimer = window.setTimeout(home, 10000)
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
dialog.onclose = () => {
  if (state === 'finish') {
    clearTimeout(homeTimer)
    homeTimer = window.setTimeout(home, 10000)
  }
}
$('#close').onclick = () => dialog.close()
$('#exit').onclick = () =>
  modal(
    'End this run?',
    '<p>The clock keeps running. Leaving now discards this score.</p>',
    'End run',
    home,
  )
$('#help').onclick = () =>
  modal(
    'How to play',
    `
 <p><b>1. Follow the dice.</b> Each die lets you move one matching white piece once. Use them in any order.</p>
 <p><b>2. Take the black king.</b> Tap a white piece, then a marked square. Capture the king in one turn to score and advance.</p>
 <p><b>3. Beat the clock.</b> Reset a puzzle or skip it for zero points. The same 60 seconds cover the whole run.</p>
 <small>Keyboard: arrows to move, Enter to select, Esc to deselect.</small>
 <small><a target="_blank" rel="noopener" href="https://github.com/fortemate/dicechess-blitz">Source code</a> · AGPL-3.0-only · <a target="_blank" rel="noopener" href="./notices.txt">Licenses</a></small>`,
  )
$('#best').onclick = $('#scores').onclick = () =>
  modal(
    'Leaderboard',
    records.length
      ? '<p>Top runs on this device</p>' +
          records
            .map(
              (r, i) =>
                `<div class="rank"><strong>#${i + 1}</strong><span>${new Date(r.date).toLocaleDateString('en', { month: 'short', day: 'numeric' })}</span><b>${r.score} ${r.score === 1 ? 'king' : 'kings'}</b></div>`,
            )
            .join('')
      : '<p>Capture your first king to earn a spot on this device’s leaderboard.</p>',
  )
$('#start').onclick = $('#again').onclick = start
$('#back').onclick = home
$('#skip').onclick = () => action(true)
$('#retry').onclick = () => action(false)
home()
