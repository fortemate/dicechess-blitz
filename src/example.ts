import './example.css'
import { icon, piece, pieceNames } from './art.ts'
import { examples, type ExampleMove } from './examples.ts'
import { squares } from './rules.ts'
import { perfectPoints } from './score.ts'

type Phase = 'pick' | 'still' | 'aim' | 'move' | 'score'
const get = (s: string) => document.querySelector<HTMLElement>(s)!
const manualDelay = 8000
const travelTime = 380

function target(button: HTMLElement, square: string, label: string) {
  const index = squares.indexOf(square)
  const x = index % 8
  const y = Math.floor(index / 8)
  button.style.left = x * 12.5 + '%'
  button.style.top = y * 12.5 + '%'
  button.setAttribute('aria-label', 'Example: ' + label + ' ' + square)
  return { x, y }
}

// Buttons, the arrow and the moving piece share the same two board coordinates.
// The SVG uses 100 units per square. CSS travel is relative to the source square.
function point(move: ExampleMove, final: boolean) {
  const name = pieceNames[move.mover.toLowerCase()]
  const a = target(get('#exampleFrom'), move.from, 'tap the white ' + name + ' on')
  const b = target(get('#exampleTo'), move.to, final ? 'capture the black king on' : 'move to')
  const dx = b.x - a.x
  const dy = b.y - a.y
  const frame = get('.frame')
  frame.style.setProperty('--travel-x', dx * 100 + '%')
  frame.style.setProperty('--travel-y', dy * 100 + '%')
  frame.classList.toggle('capture', final)
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI
  const length = Math.hypot(dx, dy) * 100
  const tip = length - (final ? 54 : 26)
  const short = length < 180
  get('.route g').setAttribute(
    'transform',
    `translate(${a.x * 100 + 50} ${a.y * 100 + 50}) rotate(${angle})`,
  )
  get('.route .shaft').setAttribute('d', short ? '' : `M 54 0 H ${tip - 42}`)
  get('.route .arrow').setAttribute('transform', `translate(${tip} 0) scale(${short ? 0.65 : 1})`)
  const action = final ? 'captures the black king on' : 'moves to'
  get('#stage').setAttribute(
    'aria-label',
    `Example: white ${name} on ${move.from} ${action} ${move.to}`,
  )
}

function renderRoll(move: ExampleMove) {
  const dice = get('#exampleDice')
  const hadFocus = dice.contains(document.activeElement)
  dice.innerHTML = move.roll
    .map(({ face, active, used, blocked }) => {
      if (used) return `<span class="die used">${piece(face)}</span>`
      if (face !== move.mover) {
        return `<span class="die ${blocked ? 'blocked' : ''}">${piece(face)}</span>`
      }
      // Either unspent queen die can select the same queen.
      const name = pieceNames[face.toLowerCase()]
      return `<button class="die ${active ? 'current' : ''}" aria-label="Select the example ${name}">${piece(face)}</button>`
    })
    .join('')
  if (hadFocus) get('#exampleDice .current').focus({ preventScroll: true })
}

// Only the station schedules transitions. No game, draw, clock or saved score.
export function setupExample(
  draw: (move: ExampleMove, freed?: string) => void,
  mirror: (phase: Phase, message: string) => void,
) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const pause = get('#examplePause')
  const from = get('#exampleFrom')
  const to = get('#exampleTo')
  get('.examplePoints').textContent = '+' + perfectPoints

  let timer = 0
  let active = false
  let paused = false
  let scene = 0
  let index = 0
  let manual = false
  const moves = () => examples[scene].moves
  const aimTime = () => (scene === 0 ? 2000 : 1170)

  function show(phase: Phase, message: string) {
    clearTimeout(timer)
    document.body.dataset.example = phase
    get('#exampleHint').textContent = message
    to.tabIndex = phase === 'aim' ? 0 : -1
    const count = moves().length
    const length = count === 1 ? '1 move' : count + ' moves'
    get('#exampleLabel').textContent = 'Example · ' + length
    mirror(phase, length + ' · ' + message)
  }

  function begin() {
    const line = moves()
    const move = line[index]
    const previous = line[index - 1]
    draw(move, previous && previous.to !== move.from ? previous.from : undefined)
    point(move, index === line.length - 1)
    renderRoll(move)
    const still = paused || motion.matches
    const firstPick = scene === 0 ? 1600 : 1220
    const delay = index === 0 ? firstPick : 1000
    get('.frame').style.setProperty('--pick-delay', delay - 330 + 'ms')
    get('.frame').style.setProperty('--aim-delay', aimTime() - 380 + 'ms')
    show(still ? 'still' : 'pick', move.pick)
    if (document.activeElement === to) from.focus({ preventScroll: true })
    if (still) return
    timer = manual ? window.setTimeout(restart, manualDelay) : window.setTimeout(aim, delay)
  }

  function restart() {
    manual = false
    begin()
  }

  function aim() {
    show('aim', moves()[index].aim)
    // Let a visitor finish each move they started themselves.
    timer = manual ? window.setTimeout(restart, manualDelay) : window.setTimeout(play, aimTime())
  }

  function choose(event: MouseEvent) {
    if (
      !active ||
      document.body.dataset.example === 'move' ||
      document.body.dataset.example === 'score'
    )
      return
    manual = true
    aim()
    if (event.detail === 0) to.focus({ preventScroll: true })
  }

  function play() {
    if (document.body.dataset.example !== 'aim') return
    show('move', moves()[index].aim)
    timer = window.setTimeout(land, travelTime)
  }

  function land() {
    if (index + 1 < moves().length) {
      index++
      begin()
      return
    }
    show('score', 'Shortest capture!')
    timer = window.setTimeout(() => {
      scene = (scene + 1) % examples.length
      index = 0
      restart()
    }, 1400)
  }

  function setPaused(value: boolean) {
    paused = value
    pause.hidden = motion.matches
    pause.setAttribute('aria-label', paused ? 'Resume example' : 'Pause example')
    pause.innerHTML = icon(paused ? 'play' : 'pause')
    if (active) restart()
  }

  get('#exampleDice').onclick = (event) => {
    if ((event.target as Element).closest('button')) choose(event)
  }
  from.onclick = choose
  to.onclick = () => {
    if (document.body.dataset.example !== 'aim') return
    manual = true
    play()
  }
  pause.onclick = () => setPaused(!paused)
  motion.addEventListener('change', () => setPaused(false))
  return (home: boolean) => {
    active = home
    clearTimeout(timer)
    scene = 0
    index = 0
    if (home) {
      get('.frame').style.setProperty('--travel-time', travelTime + 'ms')
      return setPaused(false)
    }
    get('#exampleDice').replaceChildren()
    get('.frame').classList.remove('capture')
    delete document.body.dataset.example
  }
}
