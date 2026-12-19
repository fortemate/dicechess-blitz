import './daily.css'
import {
  dailyPreview,
  dailyRound,
  practiceSet,
  startChallenge,
  type DailyRound,
  type Preview,
} from './daily-run.ts'
import { site, standalone } from './online.ts'
import { utcDayKey } from './daily.ts'

const dialog = document.querySelector<HTMLDialogElement>('#dailyDialog')!
const close = dialog.querySelector<HTMLButtonElement>('#dailyClose')!
const action = dialog.querySelector<HTMLButtonElement>('#dailyAction')!
const scores = dialog.querySelector<HTMLButtonElement>('#dailyBoard')!
const date = dialog.querySelector('#dailyDate')!
const info = dialog.querySelector('#dailyInfo')!
const note = dialog.querySelector('#dailyNote')!
const button = document.querySelector<HTMLButtonElement>('#challenge')!
const caption = button.querySelector('small')!
const pages = location.origin === 'https://fortemate.github.io'
const url = site + '/#daily'
type Start = (run: DailyRound) => void
let revision = 0
let completed: { day: string; score: number } | undefined

function displayDay(day: string) {
  return new Date(day).toLocaleDateString('en-GB', { dateStyle: 'medium', timeZone: 'UTC' })
}

let rollover = 0
function refresh() {
  clearTimeout(rollover)
  const now = Date.now()
  if (completed?.day === utcDayKey(now)) {
    caption.textContent = completed.score + (completed.score === 1 ? ' pt today' : ' pts today')
    rollover = window.setTimeout(refresh, Date.parse(completed.day) + 86_400_000 - now)
  } else caption.textContent = 'First try counts'
}

function show(message: string, detail = '', label = 'Got it', click = () => dialog.close()) {
  scores.hidden = true
  info.textContent = message
  note.textContent = detail
  action.textContent = label
  action.hidden = !label
  action.onclick = click
}

function unavailable(start: Start, message: string) {
  show(message, 'You can always play a regular round offline.', 'Check again', () =>
    openDaily(start),
  )
}

async function claim(start: Start, status: Preview) {
  // Once confirmed the request may consume the attempt, even if its response is lost.
  close.disabled = true
  dialog.oncancel = (e) => e.preventDefault()
  show('Starting your challenge…', '', '')
  try {
    const run = await startChallenge(status)
    dialog.close()
    start(run)
  } catch {
    unavailable(start, 'Could not confirm the start. Check your attempt before trying again.')
  } finally {
    close.disabled = false
    dialog.oncancel = null
  }
}

function tally(points: number, kings: number) {
  return (
    points + (points === 1 ? ' pt' : ' pts') + ' · ' + kings + (kings === 1 ? ' king' : ' kings')
  )
}

function describe(start: Start, status: Preview) {
  date.textContent = displayDay(status.day) + ' · UTC'
  if (status.state === 'ready') {
    show(
      'Same puzzles for everyone. Capture as many kings as you can in 60 seconds.',
      'Only your first try counts. Leaving uses your attempt. Moves are verified online. Your score stays private until you post it.',
      'Start challenge',
      () => claim(start, status),
    )
    return
  }
  if (status.state === 'started')
    return show(
      'Today’s attempt has already started.',
      'Finish it in the original tab. The clock keeps running.',
    )
  if (status.state === 'unavailable')
    return show(
      'This challenge needs a different game version.',
      'Refresh the page or try again after midnight UTC.',
    )
  const set = practiceSet(status)
  const message =
    status.state === 'finished'
      ? 'Your score today · ' +
        tally(status.score, status.kings) +
        ' · ' +
        status.missed +
        ' missed.'
      : 'Today’s attempt has ended without a verified score.'
  if (status.state === 'finished') {
    completed = { day: status.day, score: status.score }
    refresh()
  }
  const reset = 'New puzzles at midnight UTC.'
  if (!set) return show(message, reset)
  show(
    message,
    'Practice the same puzzles without changing your result. ' + reset,
    'Practice',
    () => {
      dialog.close()
      start(dailyRound(set))
    },
  )
}

async function openDaily(start: Start) {
  const request = ++revision
  date.textContent = ''
  if (!dialog.open) dialog.showModal()
  if (!navigator.onLine) return unavailable(start, 'Daily Challenge needs an internet connection.')
  show('Checking today’s challenge…', '', '')
  const controller = new AbortController()
  const cancel = () => {
    if (!dialog.open) controller.abort()
  }
  dialog.addEventListener('close', cancel)
  try {
    const status = await dailyPreview(controller.signal)
    if (dialog.open && revision === request) {
      describe(start, status)
      scores.hidden = status.state !== 'finished'
    }
  } catch {
    if (dialog.open && revision === request) unavailable(start, 'Could not load today’s challenge.')
  } finally {
    dialog.removeEventListener('close', cancel)
  }
}

export function setupDaily(start: Start, verify: HTMLInputElement, board: (day: string) => void) {
  scores.onclick = () => {
    if (!completed) return
    dialog.close()
    board(completed.day)
  }
  close.onclick = () => dialog.close()
  button.onclick = () => {
    revision++
    if (pages) return location.assign(url)
    if (verify.checked) return openDaily(start)
    date.textContent = ''
    show(
      'Daily Challenge uses online verification.',
      'Regular Play will stay local. Check today’s challenge online?',
      'Check challenge',
      () => openDaily(start),
    )
    dialog.showModal()
  }
  if (standalone) return
  window.addEventListener('focus', refresh)
  if (location.hash === '#daily' && !pages) {
    history.replaceState(null, '', location.pathname + location.search)
    button.click()
  }
}

export function dailyHome(booth: boolean) {
  button.hidden = booth || standalone
  refresh()
}

export async function checkDaily(run: DailyRound, current: () => boolean) {
  const summary = document.querySelector('#summary')!
  const share = document.querySelector<HTMLButtonElement>('#share')!
  share.hidden = true
  if (run.practice) {
    summary.textContent = 'Practice only · Score unchanged'
    return
  }
  summary.textContent = 'Checking moves…'
  const verified = await run.finish(run.game)
  if (verified) {
    completed = { day: run.set.day, score: run.game.score }
    refresh()
  }
  if (!current()) return
  if (!verified) {
    summary.textContent = 'Could not confirm score. Check Daily from home.'
    return
  }
  summary.textContent = 'Verified · ' + displayDay(run.set.day)
  document.querySelector<HTMLButtonElement>('#rankScore')!.hidden = false
  share.hidden = false
  share.onclick = () => {
    const request = ++revision
    const squares = run.points.map((n) => ['⬜', '🟧', '🟨', '🟩'][n]).join('')
    const text = [
      'Dice Chess Blitz · ' + run.set.day,
      tally(run.game.score, run.game.kings),
      squares,
      url,
    ]
      .filter(Boolean)
      .join('\n')
    date.textContent = 'Share your score'
    show(text, 'No moves, names or puzzle details.', 'Copy result', async () => {
      try {
        await navigator.clipboard.writeText(text)
        if (request === revision) note.textContent = 'Copied!'
      } catch {
        if (request === revision) note.textContent = 'Select the text above and copy it manually.'
      }
    })
    dialog.showModal()
  }
}
