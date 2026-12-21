import './example.css'
import { icon, piece } from './art.ts'
import { homeExample } from './puzzles.ts'
import { perfectPoints } from './score.ts'

const steps = {
  rook: ['Example · 1/2', 'Tap the white rook.'],
  king: ['Example · 2/2', 'Tap the black king.'],
  capture: ['Example · 2/2', 'Tap the black king.'],
  score: ['Example', 'Shortest capture!'],
  still: ['Example', 'Tap the white rook.'],
}
type Step = keyof typeof steps

// The example only changes presentation. It never creates a game or draws a puzzle.
export function setupExample(mirror: (step: Step, message: string) => void) {
  const get = (s: string) => document.querySelector<HTMLElement>(s)!
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const pause = get('#examplePause')
  const roll = get('#exampleDice')
  const [rook, ...others] = homeExample.split(' ')[6]
  roll.innerHTML =
    '<button class="die" aria-label="Select the example rook">' +
    piece(rook) +
    '</button>' +
    others.map((face) => '<span class="die">' + piece(face) + '</span>').join('')
  get('.examplePoints').textContent = '+' + perfectPoints

  let timer = 0
  let paused = false
  let active = false

  function show(step: Step) {
    clearTimeout(timer)
    const [label, message] = steps[step]
    document.body.dataset.example = step
    get('#exampleLabel').textContent = label
    get('#exampleHint').textContent = message
    mirror(step, message)
  }

  function reset() {
    clearTimeout(timer)
    if (!active) return
    if (paused || motion.matches) return show('still')
    show('rook')
    timer = window.setTimeout(() => select(false), 1600)
  }

  function select(manual: boolean) {
    if (!active) return
    show('king')
    // Give visitors time to finish a move they started themselves.
    timer = window.setTimeout(manual ? reset : capture, manual ? 8000 : 2000)
  }

  function capture() {
    if (document.body.dataset.example !== 'king') return
    show('capture')
    timer = window.setTimeout(() => {
      show('score')
      timer = window.setTimeout(reset, 1400)
    }, 380)
  }

  function setPaused(value: boolean) {
    paused = value
    pause.hidden = motion.matches
    pause.setAttribute('aria-label', paused ? 'Resume example' : 'Pause example')
    pause.innerHTML = icon(paused ? 'play' : 'pause')
    reset()
  }

  const king = get('#exampleKing')
  function chooseRook(event: MouseEvent) {
    select(true)
    if (event.detail === 0) king.focus({ preventScroll: true })
  }
  get('#exampleRook').onclick = chooseRook
  get('#exampleDice button').onclick = chooseRook
  king.onclick = capture
  pause.onclick = () => setPaused(!paused)
  motion.addEventListener('change', () => setPaused(false))
  return (home: boolean) => {
    active = home
    if (home) return setPaused(false)
    clearTimeout(timer)
    delete document.body.dataset.example
  }
}
